import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  Beaker,
  Check,
  ChevronRight,
  Cpu,
  FlaskConical,
  Lock,
  Sparkles,
  Wrench,
  Zap,
} from "lucide-react";
import { formatFloorShort } from "../sim/buildingLayout";
import { getAllocationMultipliers, hasTech } from "../sim/engine";
import {
  TECH_BRANCH_META,
  TECH_TREE,
  getRoomUpgradeSpec,
  type TechNodeDefinition,
} from "../sim/techTree";
import type { ResourceAllocations, TechBranch, TechId, WorldState } from "../sim/types";

interface ResearchViewProps {
  world: WorldState;
  onSelectResearch: (techId: TechId) => { ok: boolean; reason?: string };
  onFundResearch: (
    techId: TechId,
    credits?: number,
    materials?: number
  ) => { ok: boolean; rpAdded?: number; reason?: string };
  onUpgradeRoom: (roomId: string) => { ok: boolean; reason?: string };
  onUpdateAllocations: (next: ResourceAllocations) => void;
  onSelectAgent?: (agentId: string) => void;
}

const BRANCH_ORDER: TechBranch[] = ["energy", "compute", "architecture", "society"];

export const ResearchView: React.FC<ResearchViewProps> = ({
  world,
  onSelectResearch,
  onFundResearch,
  onUpgradeRoom,
  onUpdateAllocations,
  onSelectAgent,
}) => {
  const [inspectedTechId, setInspectedTechId] = useState<TechId>(
    world.research.activeTechId ?? "high_efficiency_pv"
  );
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [logScope, setLogScope] = useState<"all" | "selected">("all");

  const completedSet = useMemo(
    () => new Set<TechId>(world.research.completedTechIds),
    [world.research.completedTechIds]
  );

  const inspectedNode: TechNodeDefinition =
    TECH_TREE.find((t) => t.id === inspectedTechId) ?? TECH_TREE[0];

  const activeNode = world.research.activeTechId
    ? TECH_TREE.find((t) => t.id === world.research.activeTechId) ?? null
    : null;

  const allocMults = getAllocationMultipliers(world.allocations);

  const getNodeStatus = (node: TechNodeDefinition) => {
    if (completedSet.has(node.id)) return "completed" as const;
    if (world.research.activeTechId === node.id) return "active" as const;
    const prereqsMet = node.prerequisites.every((p) => completedSet.has(p));
    return prereqsMet ? ("available" as const) : ("locked" as const);
  };

  const inspectedStatus = getNodeStatus(inspectedNode);
  const inspectedRp = completedSet.has(inspectedNode.id)
    ? inspectedNode.rpRequired
    : world.research.progressByTech[inspectedNode.id] ?? 0;
  const inspectedPct = Math.min(100, Math.round((inspectedRp / inspectedNode.rpRequired) * 100));
  const activeStageIdx = Math.min(3, Math.floor((inspectedRp / inspectedNode.rpRequired) * 4));
  const remainingRp = Math.max(0, inspectedNode.rpRequired - inspectedRp);
  const etaDays =
    world.research.rpRatePerDay > 0.1
      ? (remainingRp / world.research.rpRatePerDay).toFixed(1)
      : "—";

  const activeResearchers = useMemo(
    () =>
      world.agents.filter((a) => {
        const room = world.rooms.find((r) => r.id === a.currentRoomId);
        return (
          a.lifeStage === "adult" &&
          (a.role === "Researcher" ||
            room?.kind === "research_lab" ||
            room?.kind === "data_center" ||
            a.luminary?.archetypeId === "grid_prodigy" ||
            a.luminary?.archetypeId === "reckless_overclocker")
        );
      }),
    [world.agents, world.rooms]
  );

  const operationalLabs = world.rooms.filter(
    (r) => r.kind === "research_lab" && r.developmentState === "operational"
  );
  const operationalDcs = world.rooms.filter(
    (r) => r.kind === "data_center" && r.developmentState === "operational"
  );

  const upgradeCandidates = useMemo(() => {
    return world.rooms
      .filter((r) => r.developmentState === "operational")
      .map((room) => {
        const spec = getRoomUpgradeSpec(room.kind, room.upgradeLevel ?? 1);
        if (!spec) return null;
        const techUnlocked = hasTech(world, spec.requiredTech);
        const reqTech = TECH_TREE.find((t) => t.id === spec.requiredTech);
        const totalCells =
          (world.treasury.energyCells ?? 0) + (world.powerGrid.storedEnergyCells ?? 0);
        const canAfford =
          world.treasuryCredits >= spec.creditsCost &&
          world.treasury.materials >= spec.materialsCost &&
          totalCells >= spec.energyCellsCost;
        return { room, spec, techUnlocked, reqTech, canAfford };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => Number(b.techUnlocked) - Number(a.techUnlocked) || a.room.floor - b.room.floor);
  }, [world]);

  const visibleLogs =
    logScope === "selected"
      ? world.research.labLog.filter((l) => l.techId === inspectedNode.id)
      : world.research.labLog;

  const handleSelectProject = (id: TechId) => {
    const res = onSelectResearch(id);
    if (res.ok) {
      setFeedback({
        kind: "ok",
        text: `Research teams redirected to ${TECH_TREE.find((t) => t.id === id)?.name}.`,
      });
    } else if (res.reason) {
      setFeedback({ kind: "err", text: res.reason });
    }
  };

  const handleFundGrant = (id: TechId) => {
    const res = onFundResearch(id, 60, 2);
    if (res.ok) {
      setFeedback({
        kind: "ok",
        text: `Prototype grant injected +${res.rpAdded ?? 22} RP into ${TECH_TREE.find((t) => t.id === id)?.name}.`,
      });
    } else if (res.reason) {
      setFeedback({ kind: "err", text: res.reason });
    }
  };

  const handleUpgrade = (roomId: string, label: string) => {
    const res = onUpgradeRoom(roomId);
    if (res.ok) {
      setFeedback({ kind: "ok", text: `Upgraded system to ${label}.` });
    } else if (res.reason) {
      setFeedback({ kind: "err", text: res.reason });
    }
  };

  const adjustResearchAllocation = (delta: number) => {
    const nextResearch = Math.max(5, Math.min(65, world.allocations.research + delta));
    onUpdateAllocations({
      ...world.allocations,
      research: nextResearch,
    });
  };

  const activeProgressPct = activeNode
    ? Math.min(
        100,
        Math.round(
          ((world.research.progressByTech[activeNode.id] ?? 0) / activeNode.rpRequired) * 100
        )
      )
    : 100;

  return (
    <div className="h-full overflow-y-auto px-5 py-4 space-y-5 bg-[#0A0A0D]">
      {/* Top R&D Telemetry Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-lg p-3.5">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-zinc-400">
            <span>Active Research</span>
            <span className="font-mono tabular-nums text-teal-400">
              {activeNode ? `${activeProgressPct}%` : "All Complete"}
            </span>
          </div>
          <div className="mt-1 text-sm font-semibold text-zinc-100 truncate">
            {activeNode ? activeNode.name : "All 12 Technologies Unlocked"}
          </div>
          {activeNode && (
            <>
              <div className="mt-2 h-1.5 w-full bg-zinc-800 rounded overflow-hidden">
                <div
                  className="h-full bg-teal-400 transition-all"
                  style={{ width: `${activeProgressPct}%` }}
                />
              </div>
              <div className="mt-1.5 text-[11px] text-zinc-400 truncate">
                Stage {Math.min(4, Math.floor((activeProgressPct / 100) * 4) + 1)}/4:{" "}
                {activeNode.stages[Math.min(3, Math.floor((activeProgressPct / 100) * 4))]}
              </div>
            </>
          )}
        </div>

        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-lg p-3.5">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-zinc-400">
            <span>Research Velocity</span>
            <span className="font-mono tabular-nums text-sky-400">
              {world.research.rpRatePerDay.toFixed(1)} RP/day
            </span>
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-zinc-300">
            <span>Labs: +{world.research.rpSources.labs.toFixed(1)}</span>
            <span>Compute: +{world.research.rpSources.dataCenter.toFixed(1)}</span>
            <span>
              Alloc ({world.allocations.research}%):{" "}
              {world.research.rpSources.allocation >= 0 ? "+" : ""}
              {world.research.rpSources.allocation.toFixed(1)}
            </span>
            <span>Luminary: +{world.research.rpSources.luminary.toFixed(1)}</span>
          </div>
        </div>

        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-lg p-3.5">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-zinc-400">
            <span>Tech Tree Progress</span>
            <span className="font-mono tabular-nums text-amber-400">
              {completedSet.size} / {TECH_TREE.length}
            </span>
          </div>
          <div className="mt-1 text-sm font-semibold text-zinc-100 font-mono tabular-nums">
            {operationalLabs.length} Lab{operationalLabs.length === 1 ? "" : "s"} ·{" "}
            {operationalDcs.length} Data Center{operationalDcs.length === 1 ? "" : "s"}
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">
            {activeResearchers.length} specialists contributing ·{" "}
            {Math.round(world.researchPoints)} lifetime RP
          </div>
        </div>

        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-lg p-3.5">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-zinc-400">
            <span>Treasury R&D Reserves</span>
            <span className="font-mono tabular-nums text-emerald-400">
              ₡{Math.round(world.treasuryCredits)}
            </span>
          </div>
          <div className="mt-1.5 flex items-center gap-3 text-xs font-mono tabular-nums text-zinc-200">
            <span>{Math.floor(world.treasury.materials)} Mat</span>
            <span className="text-zinc-600">·</span>
            <span>
              {Math.floor((world.treasury.energyCells ?? 0) + (world.powerGrid.storedEnergyCells ?? 0))}{" "}
              Cells
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-zinc-400">
            <span>R&D Budget: {world.allocations.research}% ({allocMults.research}x)</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => adjustResearchAllocation(-5)}
                className="px-1.5 py-0.5 rounded border border-zinc-700 hover:border-zinc-500 text-zinc-200 font-mono"
              >
                -5%
              </button>
              <button
                type="button"
                onClick={() => adjustResearchAllocation(5)}
                className="px-1.5 py-0.5 rounded border border-zinc-700 hover:border-zinc-500 text-zinc-200 font-mono"
              >
                +5%
              </button>
            </div>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between px-3.5 py-2 rounded-lg border text-xs ${
            feedback.kind === "ok"
              ? "bg-emerald-950/35 border-emerald-700/50 text-emerald-200"
              : "bg-rose-950/35 border-rose-700/50 text-rose-200"
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-zinc-400 hover:text-zinc-200 ml-3"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Split: Interactive Tech Tree + Deep Project Technical Dossier */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Interactive 4-Branch x 3-Tier Technology Tree */}
        <div className="xl:col-span-7 bg-zinc-900/50 border border-zinc-800/80 rounded-lg p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-zinc-800/80">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-teal-400" />
                Dynamic Technology Tree
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Click any project to inspect milestones, redirect labs, or fund prototype grants.
              </p>
            </div>
            <div className="hidden sm:grid grid-cols-3 gap-6 text-[11px] uppercase tracking-wider text-zinc-500 pr-2">
              <span>Tier I · Core</span>
              <span>Tier II · Systems</span>
              <span>Tier III · Frontier</span>
            </div>
          </div>

          <div className="space-y-4">
            {BRANCH_ORDER.map((branch) => {
              const meta = TECH_BRANCH_META[branch];
              const nodes = TECH_TREE.filter((t) => t.branch === branch).sort(
                (a, b) => a.tier - b.tier
              );

              return (
                <div key={branch} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: meta.accent }}
                      />
                      <span className="text-xs font-semibold text-zinc-200">{meta.label}</span>
                      <span className="text-[11px] text-zinc-500 hidden sm:inline">
                        · {meta.description}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 items-stretch">
                    {nodes.map((node, idx) => {
                      const status = getNodeStatus(node);
                      const isSelected = inspectedNode.id === node.id;
                      const rp = completedSet.has(node.id)
                        ? node.rpRequired
                        : world.research.progressByTech[node.id] ?? 0;
                      const pct = Math.min(100, Math.round((rp / node.rpRequired) * 100));

                      return (
                        <div key={node.id} className="relative flex items-stretch gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectedTechId(node.id)}
                            className={`flex-1 text-left rounded-lg border p-3 transition-colors flex flex-col justify-between ${
                              isSelected
                                ? "bg-zinc-800/80 border-amber-400/70"
                                : status === "completed"
                                  ? "bg-emerald-950/20 border-emerald-800/50 hover:border-emerald-600/70"
                                  : status === "active"
                                    ? "bg-teal-950/25 border-teal-500/60 hover:border-teal-400"
                                    : status === "available"
                                      ? "bg-zinc-900/70 border-zinc-700/80 hover:border-zinc-500"
                                      : "bg-zinc-950/60 border-zinc-800/60 opacity-75 hover:opacity-100"
                            }`}
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span
                                  className={`font-medium ${
                                    status === "completed"
                                      ? "text-emerald-400"
                                      : status === "active"
                                        ? "text-teal-300"
                                        : status === "available"
                                          ? "text-amber-300"
                                          : "text-zinc-500"
                                  }`}
                                >
                                  {status === "completed"
                                    ? "Completed"
                                    : status === "active"
                                      ? `Researching · ${pct}%`
                                      : status === "available"
                                        ? "Available"
                                        : "Locked"}
                                </span>
                                <span className="font-mono tabular-nums text-zinc-400">
                                  {Math.round(rp)}/{node.rpRequired} RP
                                </span>
                              </div>
                              <div className="mt-1 text-xs font-semibold text-zinc-100 leading-snug">
                                {node.name}
                              </div>
                              <p className="mt-1 text-[11px] text-zinc-400 line-clamp-2 leading-relaxed">
                                {node.effectBullets[0]}
                              </p>
                            </div>

                            <div className="mt-2.5">
                              <div className="h-1 w-full bg-zinc-800 rounded overflow-hidden">
                                <div
                                  className="h-full transition-all"
                                  style={{
                                    width: `${pct}%`,
                                    backgroundColor:
                                      status === "completed" ? "#10B981" : meta.accent,
                                  }}
                                />
                              </div>
                            </div>
                          </button>

                          {idx < nodes.length - 1 && (
                            <div className="hidden md:flex items-center text-zinc-600 shrink-0">
                              <ChevronRight className="w-3.5 h-3.5" />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Deep Active/Selected Research Project Dossier */}
        <div className="xl:col-span-5 bg-zinc-900/60 border border-zinc-800/80 rounded-lg p-4 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            {/* Project Header */}
            <div className="border-b border-zinc-800/80 pb-3">
              <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-wider">
                <span style={{ color: TECH_BRANCH_META[inspectedNode.branch].accent }}>
                  {TECH_BRANCH_META[inspectedNode.branch].label} · Tier {inspectedNode.tier}
                </span>
                <span className="font-mono tabular-nums text-zinc-400">
                  {inspectedStatus === "completed"
                    ? "Operational"
                    : inspectedStatus === "active"
                      ? `ETA ~${etaDays}d`
                      : inspectedStatus === "available"
                        ? "Ready to Queue"
                        : "Prerequisite Locked"}
                </span>
              </div>
              <h3 className="mt-1 text-base font-semibold text-zinc-100">{inspectedNode.name}</h3>
              <p className="mt-1 text-xs text-zinc-400 leading-relaxed">{inspectedNode.summary}</p>

              {inspectedNode.prerequisites.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                  <span>Requires:</span>
                  {inspectedNode.prerequisites.map((pid) => {
                    const pNode = TECH_TREE.find((t) => t.id === pid);
                    const met = completedSet.has(pid);
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => setInspectedTechId(pid)}
                        className={`underline underline-offset-2 ${
                          met ? "text-emerald-400" : "text-amber-300"
                        }`}
                      >
                        {pNode?.name ?? pid} {met ? "(Done)" : "(Pending)"}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Live RP Progress Meter */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-zinc-300 font-medium">Project Completion</span>
                <span className="font-mono tabular-nums text-zinc-100">
                  {inspectedRp.toFixed(1)} / {inspectedNode.rpRequired} RP ({inspectedPct}%)
                </span>
              </div>
              <div className="h-2 w-full bg-zinc-800 rounded overflow-hidden">
                <div
                  className="h-full transition-all"
                  style={{
                    width: `${inspectedPct}%`,
                    backgroundColor:
                      inspectedStatus === "completed"
                        ? "#10B981"
                        : TECH_BRANCH_META[inspectedNode.branch].accent,
                  }}
                />
              </div>
            </div>

            {/* Action Buttons: Redirect Labs & Allocate Prototype Grant */}
            <div className="flex flex-wrap gap-2">
              {inspectedStatus === "available" && (
                <button
                  type="button"
                  onClick={() => handleSelectProject(inspectedNode.id)}
                  className="flex-1 min-w-[140px] px-3 py-2 rounded-md bg-teal-600 hover:bg-teal-500 text-zinc-950 font-semibold text-xs transition-colors whitespace-nowrap"
                >
                  Set as Active Project
                </button>
              )}
              {inspectedStatus === "active" && (
                <div className="flex-1 min-w-[140px] px-3 py-2 rounded-md bg-teal-950/50 border border-teal-700/60 text-teal-200 text-xs font-medium text-center whitespace-nowrap">
                  Currently Active in Labs
                </div>
              )}
              {inspectedStatus !== "completed" && (
                <button
                  type="button"
                  disabled={
                    inspectedStatus === "locked" ||
                    world.treasuryCredits < 60 ||
                    world.treasury.materials < 2
                  }
                  onClick={() => handleFundGrant(inspectedNode.id)}
                  className="flex-1 min-w-[175px] px-3 py-2 rounded-md bg-amber-500 hover:bg-amber-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 font-semibold text-xs transition-colors whitespace-nowrap"
                >
                  Fund Grant (-₡60, -2 Mat → +22 RP)
                </button>
              )}
              {inspectedStatus === "completed" && (
                <div className="w-full px-3 py-2 rounded-md bg-emerald-950/40 border border-emerald-700/50 text-emerald-300 text-xs font-medium flex items-center gap-2">
                  <Check className="w-4 h-4 shrink-0" />
                  Researched & active across Meridian Tower
                </div>
              )}
            </div>

            {/* 4 Milestone Engineering Stages */}
            <div>
              <div className="text-[11px] uppercase tracking-wider text-zinc-400 mb-2">
                Engineering Milestones
              </div>
              <div className="space-y-1.5">
                {inspectedNode.stages.map((stage, i) => {
                  const stageDone =
                    inspectedStatus === "completed" || inspectedPct >= (i + 1) * 25;
                  const stageCurrent =
                    inspectedStatus !== "completed" &&
                    inspectedStatus !== "locked" &&
                    i === activeStageIdx &&
                    !stageDone;
                  return (
                    <div
                      key={stage}
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded border text-xs ${
                        stageDone
                          ? "bg-emerald-950/20 border-emerald-800/40 text-emerald-200"
                          : stageCurrent
                            ? "bg-zinc-800/80 border-teal-600/50 text-zinc-100"
                            : "bg-zinc-950/40 border-zinc-800/60 text-zinc-500"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-zinc-400">0{i + 1}</span>
                        <span>{stage}</span>
                      </span>
                      <span className="text-[11px] font-mono">
                        {stageDone ? "Done" : stageCurrent ? "In Progress" : "Queued"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Projected Tower Impact */}
            <div>
              <div className="text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                System Unlocks & Modifiers
              </div>
              <ul className="space-y-1 text-xs text-zinc-300">
                {inspectedNode.effectBullets.map((b) => (
                  <li key={b} className="flex items-start gap-2">
                    <ArrowRight className="w-3.5 h-3.5 text-teal-400 shrink-0 mt-0.5" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Active R&D Contributors */}
            <div>
              <div className="text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                Active Specialists ({activeResearchers.length})
              </div>
              {activeResearchers.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  Founding engineers running baseline bench study. Build a B1 Research Lab & Data
                  Center to multiply RP velocity.
                </p>
              ) : (
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                  {activeResearchers.slice(0, 8).map((ag) => (
                    <button
                      key={ag.id}
                      type="button"
                      onClick={() => onSelectAgent?.(ag.id)}
                      className="text-zinc-300 hover:text-amber-300 underline decoration-zinc-700 underline-offset-2 transition-colors"
                    >
                      {ag.name}
                      {ag.luminary ? " ★" : ""}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Live Lab Experiment Log */}
          <div className="border-t border-zinc-800/80 pt-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                <Beaker className="w-3.5 h-3.5 text-teal-400" />
                Lab Notebook
              </span>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setLogScope("all")}
                  className={logScope === "all" ? "text-zinc-100 font-medium" : "text-zinc-500"}
                >
                  All Logs
                </button>
                <span className="text-zinc-700">·</span>
                <button
                  type="button"
                  onClick={() => setLogScope("selected")}
                  className={logScope === "selected" ? "text-zinc-100 font-medium" : "text-zinc-500"}
                >
                  This Project
                </button>
              </div>
            </div>
            <div className="max-h-44 overflow-y-auto space-y-2 pr-1">
              {visibleLogs.length === 0 ? (
                <div className="text-xs text-zinc-500">
                  No bench entries logged for this project yet.
                </div>
              ) : (
                visibleLogs.slice(0, 12).map((entry) => (
                  <div
                    key={entry.id}
                    className="bg-zinc-950/60 border border-zinc-800/70 rounded p-2 text-xs"
                  >
                    <div className="flex items-center justify-between text-[11px] text-zinc-400">
                      <span className="font-medium text-zinc-200">{entry.title}</span>
                      <span className="font-mono tabular-nums">
                        D{entry.day} {entry.timeLabel}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-zinc-400 leading-relaxed">
                      {entry.detail}
                    </p>
                    <div className="mt-0.5 text-[10px] text-zinc-500">— {entry.author}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* System Upgrades Table (Mk I -> Mk II -> Mk III) */}
      <div className="bg-zinc-900/50 border border-zinc-800/80 rounded-lg p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-800/80">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
              <Wrench className="w-4 h-4 text-amber-400" />
              Building System Upgrades (Mk II & Mk III)
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Retrofit operational power units, solar arrays, data centers, labs, and suites using
              unlocked technology and Treasury resources.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-zinc-300">
            Treasury: ₡{Math.round(world.treasuryCredits)} · {Math.floor(world.treasury.materials)}{" "}
            Mat ·{" "}
            {Math.floor((world.treasury.energyCells ?? 0) + (world.powerGrid.storedEnergyCells ?? 0))}{" "}
            Cells
          </div>
        </div>

        {upgradeCandidates.length === 0 ? (
          <div className="py-6 text-center text-xs text-zinc-500">
            Build operational rooms (Micro-Power, Rooftop Solar, Labs, Data Center, Flats, Shops) to
            unlock Mk II and Mk III retrofits.
          </div>
        ) : (
          <div className="overflow-x-auto mt-2">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="text-[11px] uppercase tracking-wider text-zinc-500 border-b border-zinc-800">
                  <th className="py-2 pr-3 font-medium">Facility</th>
                  <th className="py-2 pr-3 font-medium">Upgrade & Effect</th>
                  <th className="py-2 pr-3 font-medium">Required Tech</th>
                  <th className="py-2 pr-3 font-medium">Resource Cost</th>
                  <th className="py-2 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {upgradeCandidates.map(({ room, spec, techUnlocked, reqTech, canAfford }) => (
                  <tr key={room.id} className="hover:bg-zinc-800/30">
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-zinc-100">{room.name}</div>
                      <div className="text-[11px] text-zinc-500 font-mono">
                        {room.isRooftop ? "ROOF" : formatFloorShort(room.floor)} · Current Mk{" "}
                        {room.upgradeLevel === 1 ? "I" : "II"}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="text-zinc-200 font-medium flex items-center gap-1.5">
                        {spec.powerGenDeltaKw > 0 ? (
                          <Zap className="w-3.5 h-3.5 text-amber-400" />
                        ) : room.kind === "data_center" ? (
                          <Cpu className="w-3.5 h-3.5 text-sky-400" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                        )}
                        {spec.label}
                      </div>
                      <div className="text-[11px] text-zinc-400">{spec.description}</div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <button
                        type="button"
                        onClick={() => setInspectedTechId(spec.requiredTech)}
                        className={`inline-flex items-center gap-1 text-[11px] underline underline-offset-2 ${
                          techUnlocked ? "text-emerald-400" : "text-amber-300"
                        }`}
                      >
                        {!techUnlocked && <Lock className="w-3 h-3" />}
                        {reqTech?.name ?? spec.requiredTech}
                      </button>
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-zinc-300 whitespace-nowrap">
                      ₡{spec.creditsCost} · {spec.materialsCost} Mat · {spec.energyCellsCost} Cells
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={!techUnlocked || !canAfford}
                        onClick={() => handleUpgrade(room.id, spec.label)}
                        className="px-3 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 font-semibold text-xs transition-colors"
                      >
                        {!techUnlocked
                          ? "Tech Locked"
                          : !canAfford
                            ? "Low Reserves"
                            : `Upgrade Mk ${spec.targetLevel === 2 ? "II" : "III"}`}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
