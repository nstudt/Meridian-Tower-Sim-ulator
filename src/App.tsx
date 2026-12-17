import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  RotateCcw,
  Package,
  X,
} from "lucide-react";
import { BuildingCanvas } from "./components/BuildingCanvas";
import { LiveChatPanel } from "./components/LiveChatPanel";
import { InspectorPanel } from "./components/InspectorPanel";
import { ResidentsDirectory } from "./components/ResidentsDirectory";
import { GiftsAndEventsView } from "./components/GiftsAndEventsView";
import { AnalyticsDashboard } from "./components/AnalyticsDashboard";
import { ResearchView } from "./components/ResearchView";
import {
  applyUsageDelta,
  formatTimeOfDay,
  loadAiConfig,
  loadAiUsage,
  requestAgentConversation,
  requestCouncilDeliberation,
  resetAiUsage,
  saveAiConfig,
} from "./sim/aiClient";
import {
  checkWebGpuSupport,
  loadLocalModel,
  unloadLocalModel,
  type WebGpuRuntimeState,
} from "./sim/localWebGpu";
import { generateOfflineConversation } from "./sim/offlineBanter";
import {
  cancelEnergyContract,
  clearSavedWorld,
  createInitialWorld,
  deliverDropPointGift,
  deliverTreasuryGift,
  evaluateSocialEvolution,
  feedEnergyCellsToGrid,
  fundResearchProject,
  giftAgentDirectly,
  loadWorld,
  pushChat,
  resolveDropPointCrate,
  runCouncilElection,
  runCouncilPlanning,
  saveWorld,
  selectActiveResearch,
  setCellBankMode,
  setResourceAllocations,
  setTaxPolicy,
  signEnergyContract,
  spawnCustomAgents,
  spawnLuminary,
  sponsorRoomProject,
  startRoomProject,
  stepWorld,
  triggerGlobalEvent,
  updateAgentProfile,
  upgradeRoomSystem,
} from "./sim/engine";
import { GLOBAL_EVENT_TEMPLATES, RESOURCE_LABELS, SUB_BASEMENT_BLUEPRINTS } from "./sim/presets";
import { TECH_TREE } from "./sim/techTree";
import { soundFX } from "./sim/sound";
import type {
  AgentRole,
  AiEngineMode,
  EnergyCellBankMode,
  Gender,
  GlobalEvent,
  LocalModelId,
  PersonalityTraits,
  ResourceAllocations,
  ResourceType,
  SubBasementFacilityType,
  TechId,
  WorldState,
} from "./sim/types";
import { MAX_POPULATION } from "./sim/types";

type NavView = "building" | "research" | "analytics" | "residents" | "events";

export default function App() {
  const worldRef = useRef<WorldState>(loadWorld() ?? createInitialWorld());
  const [, setRenderTick] = useState(0);

  const [activeView, setActiveView] = useState<NavView>("building");
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<1 | 2 | 5>(1);
  const [muted, setMuted] = useState(false);

  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [followSelected, setFollowSelected] = useState(false);
  const [rightTab, setRightTab] = useState<"chat" | "inspector">("chat");

  const [quickDropOpen, setQuickDropOpen] = useState(false);
  const [quickDropRes, setQuickDropRes] = useState<ResourceType>("provisions");
  const [quickDropQty, setQuickDropQty] = useState(40);
  const [confirmReset, setConfirmReset] = useState(false);

  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiConfig, setAiConfig] = useState(() => loadAiConfig());
  const [aiUsage, setAiUsage] = useState(() => loadAiUsage());
  const [webGpuState, setWebGpuState] = useState<WebGpuRuntimeState>({
    status: "idle",
    supported: null,
    loadedModelId: null,
    progress: 0,
    progressText: "",
    error: null,
  });
  const offlineBanterCooldownRef = useRef(0);

  const forceUiSync = useCallback(() => {
    setRenderTick((t) => (t + 1) % 100000);
  }, []);

  // Probe browser WebGPU capability once on mount (does not download weights)
  useEffect(() => {
    let cancelled = false;
    void checkWebGpuSupport().then((res) => {
      if (cancelled) return;
      setWebGpuState((prev) => ({
        ...prev,
        supported: res.supported,
        status: res.supported ? prev.status : "unsupported",
        error: res.supported ? prev.error : res.reason ?? null,
      }));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleChangeAiMode = useCallback((mode: AiEngineMode) => {
    setAiError(null);
    setAiConfig((prev) => {
      const next = { ...prev, mode };
      saveAiConfig(next);
      return next;
    });
  }, []);

  const handleChangeLocalModel = useCallback((localModelId: LocalModelId) => {
    setAiConfig((prev) => {
      const next = { ...prev, localModelId };
      saveAiConfig(next);
      return next;
    });
  }, []);

  const handleLoadLocalModel = useCallback(async () => {
    setAiError(null);
    setWebGpuState((prev) => ({
      ...prev,
      status: "loading",
      progress: 0,
      progressText: "Preparing WebGPU runtime...",
      error: null,
    }));
    try {
      await loadLocalModel(aiConfig.localModelId, (report) => {
        setWebGpuState((prev) => ({
          ...prev,
          status: "loading",
          progress: report.progress,
          progressText: report.text,
        }));
      });
      setWebGpuState((prev) => ({
        ...prev,
        status: "ready",
        supported: true,
        loadedModelId: aiConfig.localModelId,
        progress: 1,
        progressText: "Model loaded in GPU memory",
        error: null,
      }));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to initialize local WebGPU model.";
      setWebGpuState((prev) => ({
        ...prev,
        status: "error",
        loadedModelId: null,
        progress: 0,
        progressText: "",
        error: message,
      }));
    }
  }, [aiConfig.localModelId]);

  const handleUnloadLocalModel = useCallback(async () => {
    await unloadLocalModel();
    setWebGpuState((prev) => ({
      ...prev,
      status: prev.supported === false ? "unsupported" : "idle",
      loadedModelId: null,
      progress: 0,
      progressText: "",
      error: null,
    }));
  }, []);

  const handleResetAiUsage = useCallback(() => {
    setAiUsage(resetAiUsage());
  }, []);

  // Zero-token ambient offline chatter for routine daily tower life
  const emitRoutineOfflineBanter = useCallback(() => {
    const world = worldRef.current;
    if (world.agents.length === 0) return;
    const awake = world.agents.filter((a) => a.state !== "sleeping");
    const pool = awake.length > 0 ? awake : world.agents;
    const speaker = pool[Math.floor(Math.random() * pool.length)];
    if (!speaker) return;

    const lines = generateOfflineConversation(world, [speaker]);
    if (lines.length === 0) return;

    const line = lines[0];
    pushChat(world, {
      channel: line.channel,
      senderId: speaker.id,
      senderName: speaker.name,
      senderRole: speaker.role,
      floor: speaker.floor,
      text: line.text,
      isAiGenerated: false,
      source: "offline",
    });
    speaker.speechText = line.text;
    speaker.speechTimer = 6.5;
    setAiUsage((prev) => applyUsageDelta(prev, { offlineBanterCount: 1 }));
    forceUiSync();
  }, [forceUiSync]);

  // Major-event & manual dialogue routed through the active engine (Local WebGPU / Offline / Cloud Lite)
  const triggerAiDialogue = useCallback(
    async (triggerContext?: string, preferredAgentIds?: string[]) => {
      if (aiBusy) return;
      const world = worldRef.current;
      if (world.agents.length === 0) return;

      setAiBusy(true);
      try {
        const pool = [...world.agents];
        const selected = [];
        if (preferredAgentIds) {
          for (const pid of preferredAgentIds) {
            const found = pool.find((a) => a.id === pid);
            if (found) selected.push(found);
          }
        }
        while (selected.length < Math.min(3, pool.length)) {
          const candidate = pool[Math.floor(Math.random() * pool.length)];
          if (!selected.some((s) => s.id === candidate.id)) {
            selected.push(candidate);
          }
        }

        const context =
          triggerContext ||
          (world.activeEvents.length > 0
            ? `Residents discuss the ongoing ${world.activeEvents[0].title} and current shop prices.`
            : "Daily conversation across Meridian Tower about work, rent, market prices, and neighbors.");

        const response = await requestAgentConversation(
          world,
          selected,
          context,
          aiConfig.mode
        );

        setAiUsage((prev) => applyUsageDelta(prev, response.usageDelta));

        if (response.error) {
          setAiError(response.error);
        } else {
          setAiError(null);
        }

        if (response.messages.length > 0) {
          const isModelSource =
            response.source === "local_ai" || response.source === "cloud_ai";
          for (const m of response.messages) {
            const speaker =
              world.agents.find((a) => a.id === m.agentId) ?? selected[0];
            if (!speaker) continue;
            pushChat(world, {
              channel: m.channel,
              senderId: speaker.id,
              senderName: speaker.name,
              senderRole: speaker.role,
              floor: speaker.floor,
              text: m.text,
              isAiGenerated: isModelSource,
              source: response.source,
            });
            speaker.speechText = m.text;
            speaker.speechTimer = 7;
          }
          forceUiSync();
        }
      } finally {
        setAiBusy(false);
      }
    },
    [aiBusy, aiConfig.mode, forceUiSync]
  );

  const handleDeliberateDropPoint = useCallback(
    async (crateId: string) => {
      const world = worldRef.current;
      const crate = world.dropPointCrates.find((c) => c.id === crateId);
      if (!crate || aiBusy) return;
      crate.deliberating = true;
      setAiBusy(true);

      try {
        const delegates = [...world.agents]
          .sort((a, b) => a.floor - b.floor || b.traits.sociability - a.traits.sociability)
          .slice(0, 4);

        const res = await requestCouncilDeliberation(
          world,
          delegates,
          "drop_point",
          aiConfig.mode,
          { [RESOURCE_LABELS[crate.resource]]: crate.quantity }
        );

        setAiUsage((prev) => applyUsageDelta(prev, res.usageDelta));

        if (res.error) {
          setAiError(res.error);
        } else {
          setAiError(null);
        }

        if (!res.result) {
          crate.deliberating = false;
          return;
        }

        const isModelSource = res.source === "local_ai" || res.source === "cloud_ai";
        for (const q of res.result.quotes) {
          const speaker = world.agents.find((a) => a.id === q.agentId) ?? delegates[0];
          if (!speaker) continue;
          pushChat(world, {
            channel: "civic",
            senderId: speaker.id,
            senderName: speaker.name,
            senderRole: speaker.role,
            floor: 1,
            text: q.text,
            isAiGenerated: isModelSource,
            source: res.source,
          });
          speaker.speechText = q.text;
          speaker.speechTimer = 7;
        }
        resolveDropPointCrate(world, crateId, res.result.policy, res.result.summary);
        soundFX.playCouncilShift();
        saveWorld(world);
        forceUiSync();
      } finally {
        setAiBusy(false);
      }
    },
    [aiBusy, aiConfig.mode, forceUiSync]
  );

  const handleConveneCouncil = useCallback(async () => {
    const world = worldRef.current;
    if (aiBusy || world.agents.length === 0) return;
    setAiBusy(true);

    try {
      const reps = [...world.agents]
        .sort(
          (a, b) =>
            b.traits.sociability +
            b.traits.ambition -
            (a.traits.sociability + a.traits.ambition)
        )
        .slice(0, 4);

      const res = await requestCouncilDeliberation(world, reps, "governance", aiConfig.mode);

      setAiUsage((prev) => applyUsageDelta(prev, res.usageDelta));

      if (res.error) {
        setAiError(res.error);
      } else {
        setAiError(null);
      }

      if (!res.result) return;

      const isModelSource = res.source === "local_ai" || res.source === "cloud_ai";
      for (const q of res.result.quotes) {
        const speaker = world.agents.find((a) => a.id === q.agentId) ?? reps[0];
        if (!speaker) continue;
        pushChat(world, {
          channel: "civic",
          senderId: speaker.id,
          senderName: speaker.name,
          senderRole: speaker.role,
          floor: 8,
          text: q.text,
          isAiGenerated: isModelSource,
          source: res.source,
        });
        speaker.speechText = q.text;
        speaker.speechTimer = 7;
      }

      const outcome = evaluateSocialEvolution(
        world,
        res.result.recommendedStructure,
        res.result.summary
      );
      if (!outcome.changed) {
        pushChat(world, {
          channel: "civic",
          senderId: null,
          senderName: "Council Assembly",
          senderRole: world.socialStructure,
          floor: 8,
          text: `Council upheld ${world.socialStructure}: ${res.result.summary}`,
          isAiGenerated: isModelSource,
          source: res.source,
        });
      } else {
        soundFX.playCouncilShift();
      }
      saveWorld(world);
      forceUiSync();
    } finally {
      setAiBusy(false);
    }
  }, [aiBusy, aiConfig.mode, forceUiSync]);

  const handleConvenePlanning = useCallback(async () => {
    const world = worldRef.current;
    if (aiBusy || world.agents.length === 0) return;
    setAiBusy(true);

    try {
      const seated = world.council.memberIds
        .map((id) => world.agents.find((a) => a.id === id))
        .filter((a): a is NonNullable<typeof a> => Boolean(a));
      const reps = seated.length > 0 ? seated.slice(0, 4) : world.agents.slice(0, 4);

      const res = await requestCouncilDeliberation(world, reps, "planning", aiConfig.mode);
      setAiUsage((prev) => applyUsageDelta(prev, res.usageDelta));

      if (res.error) setAiError(res.error);
      else setAiError(null);

      const isModelSource = res.source === "local_ai" || res.source === "cloud_ai";
      if (res.result) {
        for (const q of res.result.quotes) {
          const speaker = world.agents.find((a) => a.id === q.agentId) ?? reps[0];
          if (!speaker) continue;
          pushChat(world, {
            channel: "civic",
            senderId: speaker.id,
            senderName: speaker.name,
            senderRole: speaker.councilRole ?? speaker.role,
            floor: speaker.floor,
            text: q.text,
            isAiGenerated: isModelSource,
            source: res.source,
          });
          speaker.speechText = q.text;
          speaker.speechTimer = 7;
        }
      }

      runCouncilPlanning(world, res.result?.summary);
      soundFX.playCouncilShift();
      saveWorld(world);
      forceUiSync();
    } finally {
      setAiBusy(false);
    }
  }, [aiBusy, aiConfig.mode, forceUiSync]);

  const handleCallElection = useCallback(async () => {
    const world = worldRef.current;
    if (aiBusy) return;
    const record = runCouncilElection(world);
    if (!record) return;

    soundFX.playCouncilShift();
    saveWorld(world);
    forceUiSync();

    setAiBusy(true);
    try {
      const winners = record.winners
        .map((w) => world.agents.find((a) => a.id === w.agentId))
        .filter((a): a is NonNullable<typeof a> => Boolean(a))
        .slice(0, 4);
      if (winners.length === 0) return;

      const res = await requestCouncilDeliberation(world, winners, "election", aiConfig.mode);
      setAiUsage((prev) => applyUsageDelta(prev, res.usageDelta));
      if (res.error) setAiError(res.error);
      else setAiError(null);

      const isModelSource = res.source === "local_ai" || res.source === "cloud_ai";
      if (res.result) {
        for (const q of res.result.quotes) {
          const speaker = world.agents.find((a) => a.id === q.agentId) ?? winners[0];
          if (!speaker) continue;
          pushChat(world, {
            channel: "civic",
            senderId: speaker.id,
            senderName: speaker.name,
            senderRole: speaker.councilRole ?? speaker.role,
            floor: speaker.floor,
            text: q.text,
            isAiGenerated: isModelSource,
            source: res.source,
          });
          speaker.speechText = q.text;
          speaker.speechTimer = 7;
        }
        saveWorld(world);
        forceUiSync();
      }
    } finally {
      setAiBusy(false);
    }
  }, [aiBusy, aiConfig.mode, forceUiSync]);

  // Main real-time simulation loop (60fps physics + 4Hz React HUD sync + periodic persistence & zero-token offline banter)
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let uiAccum = 0;
    let saveAccum = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      if (isPlaying) {
        stepWorld(worldRef.current, dt, speed);
        uiAccum += dt;
        saveAccum += dt;
        offlineBanterCooldownRef.current += dt;

        if (uiAccum >= 0.25) {
          uiAccum = 0;
          forceUiSync();
        }
        if (saveAccum >= 5) {
          saveAccum = 0;
          saveWorld(worldRef.current);
        }
        if (offlineBanterCooldownRef.current >= 28) {
          offlineBanterCooldownRef.current = 0;
          emitRoutineOfflineBanter();
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, speed, forceUiSync, emitRoutineOfflineBanter]);

  const handleSelectAgent = (agentId: string, jumpToBuilding = false) => {
    setSelectedAgentId(agentId);
    setSelectedRoomId(null);
    setRightTab("inspector");
    if (jumpToBuilding) {
      setActiveView("building");
      setFollowSelected(true);
    }
  };

  const handleSelectRoom = (roomId: string) => {
    setSelectedRoomId(roomId);
    setSelectedAgentId(null);
    setFollowSelected(false);
    setRightTab("inspector");
  };

  const handleDropResource = (resource: ResourceType, quantity: number) => {
    const crate = deliverDropPointGift(worldRef.current, resource, quantity);
    soundFX.playDropCrate();
    saveWorld(worldRef.current);
    forceUiSync();
    void triggerAiDialogue(
      `A new supply crate of ${crate.quantity} ${RESOURCE_LABELS[resource]} just landed at the Floor 1 Drop Point. Residents debate how it should be distributed under ${worldRef.current.socialStructure}.`
    );
  };

  const handleDeliverTreasuryGift = (resource: ResourceType, quantity: number) => {
    deliverTreasuryGift(worldRef.current, resource, quantity);
    soundFX.playDirectGift();
    saveWorld(worldRef.current);
    forceUiSync();
  };

  const handleSetTaxPolicy = (individualRate: number, businessRate: number) => {
    setTaxPolicy(worldRef.current, individualRate, businessRate);
    saveWorld(worldRef.current);
    forceUiSync();
  };

  const handleUpdateAllocations = (next: ResourceAllocations) => {
    setResourceAllocations(worldRef.current, next);
    saveWorld(worldRef.current);
    forceUiSync();
  };

  const handleSetCellBankMode = (mode: EnergyCellBankMode) => {
    setCellBankMode(worldRef.current, mode);
    saveWorld(worldRef.current);
    forceUiSync();
  };

  const handleFeedCellsToGrid = (count: number) => {
    feedEnergyCellsToGrid(worldRef.current, count);
    soundFX.playDirectGift();
    saveWorld(worldRef.current);
    forceUiSync();
  };

  const handleSignEnergyContract = (offerId: string) => {
    const res = signEnergyContract(worldRef.current, offerId);
    if (res.ok) {
      soundFX.playCouncilShift();
      saveWorld(worldRef.current);
      forceUiSync();
    }
    return res;
  };

  const handleCancelEnergyContract = (contractId: string) => {
    cancelEnergyContract(worldRef.current, contractId);
    saveWorld(worldRef.current);
    forceUiSync();
  };

  const handleSelectResearch = (techId: TechId) => {
    const res = selectActiveResearch(worldRef.current, techId);
    if (res.ok) {
      saveWorld(worldRef.current);
      forceUiSync();
    }
    return res;
  };

  const handleFundResearch = (techId: TechId, credits = 60, materials = 2) => {
    const res = fundResearchProject(worldRef.current, techId, credits, materials);
    if (res.ok) {
      soundFX.playDirectGift();
      saveWorld(worldRef.current);
      forceUiSync();
    }
    return res;
  };

  const handleUpgradeRoom = (roomId: string) => {
    const res = upgradeRoomSystem(worldRef.current, roomId);
    if (res.ok) {
      soundFX.playCouncilShift();
      saveWorld(worldRef.current);
      forceUiSync();
    }
    return res;
  };

  const handleAttractLuminary = () => {
    const lum = spawnLuminary(worldRef.current);
    if (!lum) return;
    soundFX.playGlobalEvent();
    saveWorld(worldRef.current);
    forceUiSync();
    void triggerAiDialogue(
      `A once-in-a-generation Luminary, ${lum.name} (${lum.luminary?.title}), just arrived at Meridian Tower. Residents react to their influence.`,
      [lum.id]
    );
  };

  const handleGiftAgent = (agentId: string, resource: ResourceType, quantity: number) => {
    const recipient = giftAgentDirectly(worldRef.current, agentId, resource, quantity);
    if (!recipient) return;
    soundFX.playDirectGift();
    saveWorld(worldRef.current);
    forceUiSync();
    void triggerAiDialogue(
      `${recipient.name} just received a direct personal gift of ${quantity} ${RESOURCE_LABELS[resource]}. ${recipient.name} and nearby neighbors react.`,
      [recipient.id]
    );
  };

  const handleUpdatePersonality = (
    agentId: string,
    updates: {
      name?: string;
      gender?: Gender;
      role?: AgentRole;
      bio?: string;
      traits?: PersonalityTraits;
    }
  ) => {
    updateAgentProfile(worldRef.current, agentId, updates);
    saveWorld(worldRef.current);
    forceUiSync();
  };

  const handleStartRoomBuild = (roomId: string, facility?: SubBasementFacilityType) => {
    const res = startRoomProject(worldRef.current, roomId, "Tower Commission", facility);
    if (!res.ok || !res.room) {
      if (res.reason) {
        setAiError(res.reason);
      }
      return;
    }
    setAiError(null);
    soundFX.playCouncilShift();
    saveWorld(worldRef.current);
    forceUiSync();
    const label = facility ? SUB_BASEMENT_BLUEPRINTS[facility].label : res.room.name;
    void triggerAiDialogue(
      `Construction just began on ${label}. Founding crew and residents discuss grid load and priorities.`
    );
  };

  const handleSponsorRoomBuild = (roomId: string) => {
    const updated = sponsorRoomProject(worldRef.current, roomId);
    if (!updated) return;
    soundFX.playDirectGift();
    saveWorld(worldRef.current);
    forceUiSync();
  };

  const handleSelectRoomFromDashboard = (roomId: string) => {
    handleSelectRoom(roomId);
    setActiveView("building");
  };

  const handleSpawnAgents = (
    count: number,
    options?: {
      name?: string;
      gender?: Gender;
      role?: AgentRole;
      bio?: string;
      traits?: PersonalityTraits;
    }
  ) => {
    const added = spawnCustomAgents(worldRef.current, count, options);
    if (added.length > 0) {
      pushChat(worldRef.current, {
        channel: "social",
        senderId: added.length === 1 ? added[0].id : null,
        senderName: added.length === 1 ? added[0].name : "Tower Registry",
        senderRole: added.length === 1 ? added[0].role : "Arrivals",
        floor: added[0].floor,
        text:
          added.length === 1
            ? `Moved into Meridian Tower as a ${added[0].role} (${added[0].gender}).`
            : `${added.length} new residents moved into Meridian Tower (${worldRef.current.agents.length}/${MAX_POPULATION}).`,
        isAiGenerated: false,
      });
      saveWorld(worldRef.current);
      forceUiSync();
    }
  };

  const handleTriggerPresetEvent = (templateKey: string) => {
    const tpl = GLOBAL_EVENT_TEMPLATES.find((t) => t.key === templateKey);
    if (!tpl) return;
    const ev = triggerGlobalEvent(worldRef.current, {
      title: tpl.title,
      description: tpl.description,
      durationDays: tpl.durationDays,
      priceMultiplier: tpl.priceMultiplier,
      productionMultiplier: tpl.productionMultiplier,
      rentMultiplier: tpl.rentMultiplier,
      moraleDeltaPerDay: tpl.moraleDeltaPerDay,
      tradeActivityMultiplier: tpl.tradeActivityMultiplier,
      severity: tpl.severity,
    });
    soundFX.playGlobalEvent();
    saveWorld(worldRef.current);
    forceUiSync();
    void triggerAiDialogue(`Global economic event just began: ${ev.title} — ${ev.description}`);
  };

  const handleTriggerCustomEvent = (
    evInput: Omit<GlobalEvent, "id" | "startedDay" | "daysRemaining">
  ) => {
    const ev = triggerGlobalEvent(worldRef.current, evInput);
    soundFX.playGlobalEvent();
    saveWorld(worldRef.current);
    forceUiSync();
    void triggerAiDialogue(`Global economic event just began: ${ev.title} — ${ev.description}`);
  };

  const handleResetWorld = () => {
    clearSavedWorld();
    worldRef.current = createInitialWorld();
    setSelectedAgentId(null);
    setSelectedRoomId(null);
    setFollowSelected(false);
    setConfirmReset(false);
    setRightTab("chat");
    setAiError(null);
    forceUiSync();
  };

  const world = worldRef.current;
  const selectedAgent = selectedAgentId
    ? world.agents.find((a) => a.id === selectedAgentId) ?? null
    : null;
  const selectedRoom = selectedRoomId
    ? world.rooms.find((r) => r.id === selectedRoomId) ?? null
    : null;

  return (
    <div className="min-h-screen h-screen flex flex-col bg-[#0D1117] text-slate-100 overflow-hidden">
      {/* Strictly 3-Zone Top Bar Contract */}
      <header className="h-14 shrink-0 flex items-center justify-between gap-8 px-6 border-b border-slate-800/90 bg-[#0D1117]">
        {/* Zone 1: Single text element Brand wordmark */}
        <button
          type="button"
          onClick={() => setActiveView("building")}
          className="text-lg font-display font-semibold tracking-tight text-slate-100 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0"
        >
          Meridian Tower
        </button>

        {/* Zone 2: 5 concise single-line text nav links */}
        <nav className="flex items-center gap-6 text-sm font-medium">
          {(
            [
              ["building", "Building"],
              ["research", "Research"],
              ["analytics", "Economy"],
              ["residents", "Residents"],
              ["events", "Events"],
            ] as Array<[NavView, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveView(id)}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                activeView === id
                  ? "text-slate-100 border-amber-500"
                  : "text-slate-400 border-transparent hover:text-slate-200"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* Zone 3: 1 Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isPlaying ? "Pause" : "Play"}
          </button>
        </div>
      </header>

      {/* Compact Workspace Simulation Toolbar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-4 px-6 py-2 border-b border-slate-800/80 bg-[#11161F] text-xs">
        <div className="flex flex-wrap items-center gap-3 text-slate-300 font-mono tabular-nums">
          <span className="text-slate-100 font-semibold whitespace-nowrap">
            Day {world.day} · {formatTimeOfDay(world.minutesOfDay)}
          </span>
          <span className="text-slate-600" aria-hidden="true">
            /
          </span>
          <span className="whitespace-nowrap">
            Pop {world.agents.length}/{world.housingCapacity}
          </span>
          <span className="text-slate-600" aria-hidden="true">
            /
          </span>
          <span
            className={`whitespace-nowrap ${
              world.powerGrid.gridStatus === "brownout"
                ? "text-rose-400 font-semibold"
                : world.powerGrid.gridStatus === "tight"
                  ? "text-amber-300"
                  : "text-emerald-400"
            }`}
          >
            Grid {world.powerGrid.totalDemandKw}/{world.powerGrid.totalCapacityKw} kW
          </span>
          <span className="text-slate-600" aria-hidden="true">
            /
          </span>
          <button
            type="button"
            onClick={() => setActiveView("analytics")}
            className="text-amber-300 hover:text-amber-200 transition-colors whitespace-nowrap"
            title="Open Treasury & Economy"
          >
            Treasury ₡{Math.round(world.treasuryCredits)}
          </button>
          <span className="text-slate-600" aria-hidden="true">
            /
          </span>
          <button
            type="button"
            onClick={() => setActiveView("research")}
            className="font-sans text-teal-300 hover:text-teal-200 transition-colors whitespace-nowrap"
            title="Inspect Active Research Project"
          >
            {(() => {
              const activeNode = world.research.activeTechId
                ? TECH_TREE.find((t) => t.id === world.research.activeTechId)
                : null;
              if (!activeNode) {
                return `Tech ${world.research.completedTechIds.length}/${TECH_TREE.length}`;
              }
              const pct = Math.min(
                100,
                Math.round(
                  ((world.research.progressByTech[activeNode.id] ?? 0) / activeNode.rpRequired) * 100
                )
              );
              return `R&D: ${activeNode.name} (${pct}%)`;
            })()}
          </button>
          {world.dropPointCrates.length > 0 && (
            <>
              <span className="text-slate-600" aria-hidden="true">
                /
              </span>
              <span className="font-sans text-amber-300 whitespace-nowrap">
                Drop Point: {world.dropPointCrates.length} waiting
              </span>
            </>
          )}
          {world.activeEvents.length > 0 && (
            <>
              <span className="text-slate-600" aria-hidden="true">
                /
              </span>
              <span className="font-sans text-amber-300 truncate max-w-[220px]">
                Event: {world.activeEvents[0].title} ({world.activeEvents[0].daysRemaining}d)
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Speed Selector */}
          <div className="flex items-center gap-0.5 p-0.5 bg-[#0D1117] border border-slate-800 rounded-md">
            {([1, 2, 5] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSpeed(s)}
                className={`px-2 py-0.5 text-[11px] font-mono tabular-nums rounded transition-colors whitespace-nowrap shrink-0 ${
                  speed === s
                    ? "bg-slate-800 text-amber-300 font-semibold"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {s}x
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              const next = !muted;
              setMuted(next);
              soundFX.muted = next;
            }}
            title={muted ? "Unmute sound" : "Mute sound"}
            className="p-1.5 text-slate-400 hover:text-slate-100 rounded-md hover:bg-slate-800 transition-colors"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          {confirmReset ? (
            <div className="flex items-center gap-1.5 pl-1">
              <span className="text-[11px] text-rose-300">Reset world?</span>
              <button
                type="button"
                onClick={handleResetWorld}
                className="px-2 py-0.5 text-[11px] font-medium text-white bg-rose-600 hover:bg-rose-500 rounded whitespace-nowrap shrink-0"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2 py-0.5 text-[11px] text-slate-400 hover:text-white rounded whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              title="Reset world"
              className="flex items-center gap-1 px-2 py-1 text-[11px] text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <main className="flex-1 min-h-0 overflow-hidden">
        {activeView === "building" && (
          <div className="h-full flex flex-col lg:flex-row">
            {/* Dominant Architectural Cutaway Viewport */}
            <div className="flex-1 min-h-[380px] lg:min-h-0 relative">
              <BuildingCanvas
                worldRef={worldRef}
                selectedAgentId={selectedAgentId}
                selectedRoomId={selectedRoomId}
                followSelected={followSelected}
                onSelectAgent={(id) => handleSelectAgent(id, false)}
                onSelectRoom={handleSelectRoom}
                onOpenQuickDrop={() => setQuickDropOpen(true)}
                onToggleFollow={() => setFollowSelected((f) => !f)}
              />

              {/* Quick Drop Point Modal Overlay */}
              {quickDropOpen && (
                <div className="absolute inset-0 z-30 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4">
                  <div className="w-full max-w-md bg-[#151B23] border border-slate-700 rounded-lg p-5 shadow-2xl space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-display font-semibold text-slate-100">
                          Drop Resources at Floor 1
                        </h3>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Citizens will gather in the Lobby Plaza and decide how to split your
                          delivery.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setQuickDropOpen(false)}
                        aria-label="Close drop dialog"
                        className="p-1 text-slate-400 hover:text-white rounded"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1">
                          Resource
                        </label>
                        <select
                          value={quickDropRes}
                          onChange={(e) => {
                            const val = e.target.value as ResourceType;
                            setQuickDropRes(val);
                            setQuickDropQty(val === "credits" ? 400 : 40);
                          }}
                          className="w-full px-3 py-2 text-xs bg-[#0D1117] border border-slate-700 rounded-md text-slate-100"
                        >
                          <option value="provisions">Provisions</option>
                          <option value="materials">Materials</option>
                          <option value="energy">Energy Cells</option>
                          <option value="luxuries">Luxury Goods</option>
                          <option value="credits">Credits (₡)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1">
                          Quantity
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={quickDropRes === "credits" ? 5000 : 300}
                          value={quickDropQty}
                          onChange={(e) => setQuickDropQty(Math.max(1, Number(e.target.value)))}
                          className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#0D1117] border border-slate-700 rounded-md text-slate-100"
                        />
                      </div>
                    </div>

                    {quickDropRes === "energy" && (
                      <p className="text-[11px] text-amber-300/90 leading-relaxed">
                        Energy Cells charge the Tower Power Grid Cell Bank (+2.5 kW/cell peak
                        shaving). Deliver Direct to Grid for instant power boost.
                      </p>
                    )}

                    <div className="flex flex-wrap justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setQuickDropOpen(false)}
                        className="px-3 py-2 text-xs font-medium text-slate-300 hover:text-white rounded-md"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleDeliverTreasuryGift(quickDropRes, quickDropQty);
                          setQuickDropOpen(false);
                        }}
                        className="px-3.5 py-2 text-xs font-medium text-sky-300 bg-[#0D1117] border border-sky-700/60 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        Direct to Treasury / Grid
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleDropResource(quickDropRes, quickDropQty);
                          setQuickDropOpen(false);
                        }}
                        className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        <Package className="w-3.5 h-3.5" />
                        Send to Drop Point
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right Docked Sidebar: Live Chat Feed & Resident/Room Inspector */}
            <aside className="w-full lg:w-[376px] xl:w-[404px] shrink-0 h-[42vh] lg:h-full border-t lg:border-t-0 lg:border-l border-slate-800/90 flex flex-col bg-[#11161F]">
              {(selectedAgent || selectedRoom) && (
                <div className="px-4 py-2 border-b border-slate-800/80 bg-[#0D1117]">
                  <div className="flex items-center gap-1 p-1 bg-[#151B23] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setRightTab("chat")}
                      className={`flex-1 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        rightTab === "chat"
                          ? "bg-slate-800 text-slate-100"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      Live Feed
                    </button>
                    <button
                      type="button"
                      onClick={() => setRightTab("inspector")}
                      className={`flex-1 py-1 text-xs font-medium rounded-md transition-colors truncate ${
                        rightTab === "inspector"
                          ? "bg-slate-800 text-amber-300"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {selectedAgent ? selectedAgent.name : selectedRoom?.name}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex-1 min-h-0 overflow-hidden">
                {rightTab === "inspector" && (selectedAgent || selectedRoom) ? (
                  <InspectorPanel
                    agent={selectedAgent}
                    room={selectedRoom}
                    allAgents={world.agents}
                    allRooms={world.rooms}
                    powerGrid={world.powerGrid}
                    completedTechIds={world.research.completedTechIds}
                    treasuryCredits={world.treasuryCredits}
                    treasury={world.treasury}
                    followSelected={followSelected}
                    onClose={() => {
                      setSelectedAgentId(null);
                      setSelectedRoomId(null);
                      setFollowSelected(false);
                      setRightTab("chat");
                    }}
                    onToggleFollow={() => setFollowSelected((f) => !f)}
                    onSelectAgent={(id) => handleSelectAgent(id, false)}
                    onGiftAgent={handleGiftAgent}
                    onUpdatePersonality={handleUpdatePersonality}
                    onStartRoomBuild={handleStartRoomBuild}
                    onSponsorRoomBuild={handleSponsorRoomBuild}
                    onUpgradeRoom={handleUpgradeRoom}
                  />
                ) : (
                  <LiveChatPanel
                    messages={world.chatLog}
                    aiBusy={aiBusy}
                    aiError={aiError}
                    aiMode={aiConfig.mode}
                    localModelId={aiConfig.localModelId}
                    webGpuState={webGpuState}
                    aiUsage={aiUsage}
                    onSelectAgent={(id) => handleSelectAgent(id, false)}
                    onTriggerAiDialogue={() => void triggerAiDialogue()}
                    onDismissAiError={() => setAiError(null)}
                    onChangeAiMode={handleChangeAiMode}
                    onChangeLocalModel={handleChangeLocalModel}
                    onLoadLocalModel={() => void handleLoadLocalModel()}
                    onUnloadLocalModel={() => void handleUnloadLocalModel()}
                    onResetAiUsage={handleResetAiUsage}
                  />
                )}
              </div>
            </aside>
          </div>
        )}

        {activeView === "research" && (
          <div className="h-full overflow-y-auto">
            <ResearchView
              world={world}
              onSelectResearch={handleSelectResearch}
              onFundResearch={handleFundResearch}
              onUpgradeRoom={handleUpgradeRoom}
              onUpdateAllocations={handleUpdateAllocations}
              onSelectAgent={(id) => handleSelectAgent(id, true)}
            />
          </div>
        )}

        {activeView === "analytics" && (
          <div className="h-full overflow-y-auto">
            <AnalyticsDashboard
              world={world}
              aiBusy={aiBusy}
              onConveneCouncil={() => void handleConveneCouncil()}
              onConvenePlanning={() => void handleConvenePlanning()}
              onCallElection={() => void handleCallElection()}
              onStartProject={handleStartRoomBuild}
              onSelectAgent={(id) => handleSelectAgent(id, true)}
              onSelectRoom={handleSelectRoomFromDashboard}
              onSetTaxPolicy={handleSetTaxPolicy}
              onUpdateAllocations={handleUpdateAllocations}
              onSetCellBankMode={handleSetCellBankMode}
              onFeedCellsToGrid={handleFeedCellsToGrid}
              onSignEnergyContract={handleSignEnergyContract}
              onCancelEnergyContract={handleCancelEnergyContract}
            />
          </div>
        )}

        {activeView === "residents" && (
          <div className="h-full overflow-y-auto">
            <ResidentsDirectory
              agents={world.agents}
              housingCapacity={world.housingCapacity}
              autoGrow={world.autoGrowPopulation}
              onToggleAutoGrow={() => {
                worldRef.current.autoGrowPopulation = !worldRef.current.autoGrowPopulation;
                saveWorld(worldRef.current);
                forceUiSync();
              }}
              onSelectAgent={handleSelectAgent}
              onSpawnAgents={handleSpawnAgents}
            />
          </div>
        )}

        {activeView === "events" && (
          <div className="h-full overflow-y-auto">
            <GiftsAndEventsView
              agents={world.agents}
              dropPointCrates={world.dropPointCrates}
              activeEvents={world.activeEvents}
              socialStructure={world.socialStructure}
              treasuryCredits={world.treasuryCredits}
              storedEnergyCells={world.powerGrid.storedEnergyCells}
              aiBusy={aiBusy}
              onDropResource={handleDropResource}
              onDeliverTreasuryGift={handleDeliverTreasuryGift}
              onGiftAgent={handleGiftAgent}
              onTriggerPresetEvent={handleTriggerPresetEvent}
              onTriggerCustomEvent={handleTriggerCustomEvent}
              onDeliberateDropPoint={(crateId) => void handleDeliberateDropPoint(crateId)}
              onAttractLuminary={handleAttractLuminary}
              onSelectAgent={(id) => handleSelectAgent(id, true)}
            />
          </div>
        )}
      </main>
    </div>
  );
}
