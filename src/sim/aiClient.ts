import { isLocalModelReady, runLocalJsonCompletion } from "./localWebGpu";
import { generateOfflineConversation, generateOfflineDeliberation } from "./offlineBanter";
import type {
  Agent,
  AiEngineMode,
  AiUsageStats,
  ChatSource,
  DistributionPolicy,
  LocalModelId,
  SocialStructureType,
  WorldState,
} from "./types";

export interface AiChatResponseItem {
  agentId: string;
  channel: "trade" | "social" | "civic" | "event";
  text: string;
}

export interface AiDeliberationResponse {
  policy: DistributionPolicy;
  recommendedStructure: SocialStructureType;
  recommendedProjectId?: string;
  summary: string;
  quotes: Array<{ agentId: string; text: string }>;
}

export interface AiConfig {
  mode: AiEngineMode;
  localModelId: LocalModelId;
}

export interface UsageDelta {
  localCalls?: number;
  localPromptTokens?: number;
  localCompletionTokens?: number;
  cloudCalls?: number;
  cloudPromptTokens?: number;
  cloudCompletionTokens?: number;
  offlineBanterCount?: number;
  lastCallDurationMs?: number;
}

const AI_CONFIG_KEY = "meridian_tower_ai_config_v1";
const AI_USAGE_KEY = "meridian_tower_ai_usage_v1";

export const DEFAULT_AI_CONFIG: AiConfig = {
  mode: "local_webgpu",
  localModelId: "SmolLM2-360M-Instruct-q4f16_1-MLC",
};

export const DEFAULT_AI_USAGE: AiUsageStats = {
  localCalls: 0,
  localPromptTokens: 0,
  localCompletionTokens: 0,
  cloudCalls: 0,
  cloudPromptTokens: 0,
  cloudCompletionTokens: 0,
  offlineBanterCount: 0,
  lastCallDurationMs: 0,
};

const VALID_CHANNELS = new Set(["trade", "social", "civic", "event"]);
const VALID_POLICIES = new Set<DistributionPolicy>([
  "equal_ration",
  "need_based",
  "market_auction",
  "guild_priority",
  "elite_claim",
]);
const VALID_STRUCTURES = new Set<SocialStructureType>([
  "Open Market Commons",
  "Mutual Aid Cooperative",
  "Merchant Syndicate",
  "Penthouse Oligarchy",
  "Civic Assembly",
]);

export function loadAiConfig(): AiConfig {
  try {
    const raw = localStorage.getItem(AI_CONFIG_KEY);
    if (!raw) return DEFAULT_AI_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AiConfig>;
    const mode: AiEngineMode =
      parsed.mode === "local_webgpu" || parsed.mode === "offline" || parsed.mode === "cloud_lite"
        ? parsed.mode
        : DEFAULT_AI_CONFIG.mode;
    const localModelId: LocalModelId =
      parsed.localModelId === "SmolLM2-360M-Instruct-q4f16_1-MLC" ||
      parsed.localModelId === "Qwen2.5-0.5B-Instruct-q4f16_1-MLC" ||
      parsed.localModelId === "Llama-3.2-1B-Instruct-q4f16_1-MLC"
        ? parsed.localModelId
        : DEFAULT_AI_CONFIG.localModelId;
    return { mode, localModelId };
  } catch {
    return DEFAULT_AI_CONFIG;
  }
}

export function saveAiConfig(config: AiConfig): void {
  try {
    localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadAiUsage(): AiUsageStats {
  try {
    const raw = localStorage.getItem(AI_USAGE_KEY);
    if (!raw) return { ...DEFAULT_AI_USAGE };
    const parsed = JSON.parse(raw) as Partial<AiUsageStats>;
    return {
      localCalls: Number(parsed.localCalls) || 0,
      localPromptTokens: Number(parsed.localPromptTokens) || 0,
      localCompletionTokens: Number(parsed.localCompletionTokens) || 0,
      cloudCalls: Number(parsed.cloudCalls) || 0,
      cloudPromptTokens: Number(parsed.cloudPromptTokens) || 0,
      cloudCompletionTokens: Number(parsed.cloudCompletionTokens) || 0,
      offlineBanterCount: Number(parsed.offlineBanterCount) || 0,
      lastCallDurationMs: Number(parsed.lastCallDurationMs) || 0,
    };
  } catch {
    return { ...DEFAULT_AI_USAGE };
  }
}

export function saveAiUsage(usage: AiUsageStats): void {
  try {
    localStorage.setItem(AI_USAGE_KEY, JSON.stringify(usage));
  } catch {
    // Ignore storage quota errors
  }
}

export function applyUsageDelta(prev: AiUsageStats, delta: UsageDelta): AiUsageStats {
  const next: AiUsageStats = {
    localCalls: prev.localCalls + (delta.localCalls ?? 0),
    localPromptTokens: prev.localPromptTokens + (delta.localPromptTokens ?? 0),
    localCompletionTokens: prev.localCompletionTokens + (delta.localCompletionTokens ?? 0),
    cloudCalls: prev.cloudCalls + (delta.cloudCalls ?? 0),
    cloudPromptTokens: prev.cloudPromptTokens + (delta.cloudPromptTokens ?? 0),
    cloudCompletionTokens: prev.cloudCompletionTokens + (delta.cloudCompletionTokens ?? 0),
    offlineBanterCount: prev.offlineBanterCount + (delta.offlineBanterCount ?? 0),
    lastCallDurationMs:
      delta.lastCallDurationMs !== undefined ? delta.lastCallDurationMs : prev.lastCallDurationMs,
  };
  saveAiUsage(next);
  return next;
}

export function resetAiUsage(): AiUsageStats {
  const fresh = { ...DEFAULT_AI_USAGE };
  saveAiUsage(fresh);
  return fresh;
}

export function formatTimeOfDay(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = Math.floor(minutes % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function computeGini(agents: Agent[]): number {
  if (agents.length <= 1) return 0;
  const wealths = agents.map((a) => Math.max(0, a.netWorth)).sort((a, b) => a - b);
  const n = wealths.length;
  const sum = wealths.reduce((acc, w) => acc + w, 0);
  if (sum <= 0) return 0;
  let weighted = 0;
  for (let i = 0; i < n; i++) {
    weighted += (2 * (i + 1) - n - 1) * wealths[i];
  }
  return Math.max(0, Math.min(1, weighted / (n * sum)));
}

function topTraitLabel(agent: Agent): string {
  const list: Array<[string, number]> = [
    ["ambitious", agent.traits.ambition],
    ["altruistic", agent.traits.altruism],
    ["sociable", agent.traits.sociability],
    ["bold", agent.traits.riskAppetite],
    ["diligent", agent.traits.conscientiousness],
  ];
  list.sort((a, b) => b[1] - a[1]);
  return `${list[0][0]}(${Math.round(list[0][1])})`;
}

export function encodeCompactWorld(world: WorldState): string {
  const avgMorale =
    world.agents.length > 0
      ? Math.round(world.agents.reduce((s, a) => s + a.morale, 0) / world.agents.length)
      : 70;
  const p = world.marketPrices;
  const g = world.powerGrid;
  const builtCount = world.rooms.filter((r) => r.developmentState === "operational").length;
  const ev = world.activeEvents[0] ? `|Ev:${world.activeEvents[0].title}` : "";
  const tech = world.research?.activeTechId ? `|Tech:${world.research.activeTechId}` : "";

  return `D${world.day} ${formatTimeOfDay(world.minutesOfDay)}|Pop:${world.agents.length}/${world.housingCapacity}|Phase:${world.occupancyPhase}|Power:${g.totalDemandKw}/${g.totalCapacityKw}kW(${g.gridStatus},Cells:${Math.round(g.storedEnergyCells ?? 0)})|Treasury:₡${Math.round(world.treasuryCredits)}|Rooms:${builtCount}/${world.rooms.length}|${world.socialStructure}|Morale:${avgMorale}|P:${Math.round(p.provisions)} M:${Math.round(p.materials)} E:${Math.round(p.energy)}${tech}${ev}`;
}

function encodeCompactAgent(agent: Agent, world: WorldState) {
  const partner = agent.partnerId
    ? world.agents.find((a) => a.id === agent.partnerId)?.name ?? null
    : null;
  const noteParts: string[] = [];
  if (agent.councilRole) noteParts.push(agent.councilRole);
  if (partner) noteParts.push(`partner:${partner.split(" ")[0]}`);
  if (agent.childrenIds.length > 0) noteParts.push(`kids:${agent.childrenIds.length}`);
  if (agent.lifeStage !== "adult") noteParts.push(agent.lifeStage);

  return {
    id: agent.id,
    name: agent.name,
    gender: agent.gender,
    stage: agent.lifeStage,
    role: agent.role,
    cr: Math.round(agent.credits),
    fl: agent.floor,
    topTrait: topTraitLabel(agent),
    note: noteParts.join(","),
  };
}

function sanitizeMessages(raw: unknown, participants: Agent[]): AiChatResponseItem[] {
  if (!Array.isArray(raw)) return [];
  const out: AiChatResponseItem[] = [];
  for (let i = 0; i < Math.min(2, raw.length); i++) {
    const item = raw[i] as Record<string, unknown> | null;
    if (!item || typeof item.text !== "string") continue;
    const text = item.text.trim().replace(/^["']|["']$/g, "").slice(0, 160);
    if (!text) continue;
    const matchedAgent =
      participants.find((p) => p.id === item.agentId || p.name === item.agentId) ??
      participants[i % participants.length];
    const ch =
      typeof item.channel === "string" && VALID_CHANNELS.has(item.channel)
        ? (item.channel as AiChatResponseItem["channel"])
        : "social";
    if (matchedAgent) {
      out.push({ agentId: matchedAgent.id, channel: ch, text });
    }
  }
  return out;
}

export async function requestAgentConversation(
  world: WorldState,
  participants: Agent[],
  triggerContext: string,
  mode: AiEngineMode
): Promise<{
  messages: AiChatResponseItem[];
  source: ChatSource;
  usageDelta: UsageDelta;
  error?: string;
}> {
  const speakers = participants.slice(0, 3);

  if (mode === "offline" || (mode === "local_webgpu" && !isLocalModelReady())) {
    const msgs = generateOfflineConversation(world, speakers, triggerContext);
    return {
      messages: msgs,
      source: "offline",
      usageDelta: { offlineBanterCount: msgs.length, lastCallDurationMs: 1 },
    };
  }

  const compactWorld = encodeCompactWorld(world);
  const compactAgents = speakers.map((a) => encodeCompactAgent(a, world));

  if (mode === "local_webgpu") {
    try {
      const roster = compactAgents
        .map(
          (p) =>
            `${p.id}|${p.name}|${p.role}|${p.fl === 0 ? "B1" : `F${p.fl}`}|₡${p.cr}|${p.topTrait}${p.note ? `|${p.note}` : ""}`
        )
        .join("\n");

      const systemPrompt =
        'Reply ONLY with valid JSON: {"messages":[{"agentId":"id","channel":"trade|social|civic|event","text":"short in-character line under 110 chars"}]}.';
      const userPrompt = `World:${compactWorld}\nEvent:${triggerContext.slice(0, 140)}\nSpeakers:\n${roster}\nOutput 2 lines as JSON.`;

      const res = await runLocalJsonCompletion<{ messages?: unknown }>({
        systemPrompt,
        userPrompt,
        maxTokens: 180,
      });

      const valid = sanitizeMessages(res.parsed?.messages, speakers);
      if (valid.length > 0) {
        return {
          messages: valid,
          source: "local_ai",
          usageDelta: {
            localCalls: 1,
            localPromptTokens: res.promptTokens,
            localCompletionTokens: res.completionTokens,
            lastCallDurationMs: res.durationMs,
          },
        };
      }

      const fallback = generateOfflineConversation(world, speakers, triggerContext);
      return {
        messages: fallback,
        source: "offline",
        usageDelta: {
          localCalls: 1,
          localPromptTokens: res.promptTokens,
          localCompletionTokens: res.completionTokens,
          offlineBanterCount: fallback.length,
          lastCallDurationMs: res.durationMs,
        },
      };
    } catch (err) {
      const fallback = generateOfflineConversation(world, speakers, triggerContext);
      return {
        messages: fallback,
        source: "offline",
        usageDelta: { offlineBanterCount: fallback.length },
        error:
          err instanceof Error
            ? `Local WebGPU error: ${err.message}`
            : "Local WebGPU inference failed.",
      };
    }
  }

  const startedAt = performance.now();
  try {
    const res = await fetch("/api/agents/converse", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        compactWorld,
        trigger: triggerContext.slice(0, 160),
        participants: compactAgents,
      }),
    });

    const data = (await res.json()) as {
      messages?: AiChatResponseItem[];
      usage?: { promptTokens: number; completionTokens: number };
      error?: string;
    };
    const durationMs = Math.max(1, Math.round(performance.now() - startedAt));

    if (!res.ok) {
      return {
        messages: [],
        source: "cloud_ai",
        usageDelta: { lastCallDurationMs: durationMs },
        error: data.error || `Server error (${res.status})`,
      };
    }

    const valid = sanitizeMessages(data.messages, speakers);
    return {
      messages: valid,
      source: "cloud_ai",
      usageDelta: {
        cloudCalls: 1,
        cloudPromptTokens: data.usage?.promptTokens ?? 0,
        cloudCompletionTokens: data.usage?.completionTokens ?? 0,
        lastCallDurationMs: durationMs,
      },
    };
  } catch (err) {
    return {
      messages: [],
      source: "cloud_ai",
      usageDelta: {},
      error: err instanceof Error ? err.message : "Network error contacting Cloud Lite backend.",
    };
  }
}

function sanitizeDeliberation(
  raw: Record<string, unknown> | null,
  fallback: AiDeliberationResponse,
  participants: Agent[]
): AiDeliberationResponse {
  if (!raw) return fallback;
  const policy =
    typeof raw.policy === "string" && VALID_POLICIES.has(raw.policy as DistributionPolicy)
      ? (raw.policy as DistributionPolicy)
      : fallback.policy;
  const recommendedStructure =
    typeof raw.recommendedStructure === "string" &&
    VALID_STRUCTURES.has(raw.recommendedStructure as SocialStructureType)
      ? (raw.recommendedStructure as SocialStructureType)
      : fallback.recommendedStructure;
  const summary =
    typeof raw.summary === "string" && raw.summary.trim().length > 4
      ? raw.summary.trim().slice(0, 200)
      : fallback.summary;

  const quotes: Array<{ agentId: string; text: string }> = [];
  if (Array.isArray(raw.quotes)) {
    for (let i = 0; i < Math.min(2, raw.quotes.length); i++) {
      const q = raw.quotes[i] as Record<string, unknown> | null;
      if (!q || typeof q.text !== "string") continue;
      const text = q.text.trim().replace(/^["']|["']$/g, "").slice(0, 150);
      if (!text) continue;
      const speaker =
        participants.find((p) => p.id === q.agentId || p.name === q.agentId) ??
        participants[i % participants.length];
      if (speaker) quotes.push({ agentId: speaker.id, text });
    }
  }

  return {
    policy,
    recommendedStructure,
    recommendedProjectId: fallback.recommendedProjectId,
    summary,
    quotes: quotes.length > 0 ? quotes : fallback.quotes,
  };
}

export async function requestCouncilDeliberation(
  world: WorldState,
  participants: Agent[],
  purpose: "drop_point" | "governance" | "planning" | "election",
  mode: AiEngineMode,
  dropPointInventory?: Record<string, number>,
  extraNote?: string
): Promise<{
  result?: AiDeliberationResponse;
  source: ChatSource;
  usageDelta: UsageDelta;
  error?: string;
}> {
  const delegates = participants.slice(0, 4);
  const offlineBaseline = generateOfflineDeliberation(
    world,
    delegates,
    purpose,
    dropPointInventory
  );

  if (mode === "offline" || (mode === "local_webgpu" && !isLocalModelReady())) {
    return {
      result: offlineBaseline,
      source: "offline",
      usageDelta: { offlineBanterCount: offlineBaseline.quotes.length, lastCallDurationMs: 1 },
    };
  }

  const compactWorld = encodeCompactWorld(world);
  const compactDelegates = delegates.map((a) => encodeCompactAgent(a, world));
  const queueHint = world.council.projectQueue
    .slice(0, 4)
    .map(
      (q) =>
        `${q.roomName}(${q.blockedByPower ? `BLOCKED:${q.requiredKw}kW` : q.generationKw > 0 ? `+${q.generationKw}kW` : `${q.requiredKw}kW`})`
    )
    .join(", ");
  const dropItems =
    extraNote ||
    (dropPointInventory
      ? Object.entries(dropPointInventory)
          .map(([k, v]) => `${v} ${k}`)
          .join(", ")
      : purpose === "planning"
        ? queueHint
        : undefined);

  if (mode === "local_webgpu") {
    try {
      const roster = compactDelegates
        .map((p) => `${p.id}|${p.name}|${p.role}|₡${p.cr}|${p.topTrait}`)
        .join("\n");

      const systemPrompt =
        'Reply ONLY with valid JSON: {"policy":"equal_ration|need_based|market_auction|guild_priority|elite_claim","recommendedStructure":"Open Market Commons|Mutual Aid Cooperative|Merchant Syndicate|Penthouse Oligarchy|Civic Assembly","summary":"1 concise sentence","quotes":[{"agentId":"id","text":"short quote under 100 chars"}]}.';
      const userPrompt =
        purpose === "drop_point"
          ? `World:${compactWorld}\nDrop:${dropItems ?? "supplies"}\nDelegates:\n${roster}\nReturn JSON ruling + 2 quotes.`
          : purpose === "planning"
            ? `World:${compactWorld}\nQueue:${queueHint}\nCouncil:\n${roster}\nPrioritize next build respecting power kW limits + 2 short council quotes as JSON.`
            : purpose === "election"
              ? `World:${compactWorld}\nElection:${dropItems ?? "new council elected"}\nWinners:\n${roster}\nWrite 1-sentence election recap + 2 brief acceptance quotes as JSON.`
              : `World:${compactWorld}\nCouncil:\n${roster}\nDecide socialStructure + 2 quotes as JSON.`;

      const res = await runLocalJsonCompletion<Record<string, unknown>>({
        systemPrompt,
        userPrompt,
        maxTokens: 230,
      });

      const merged = sanitizeDeliberation(res.parsed, offlineBaseline, delegates);
      return {
        result: merged,
        source: res.parsed ? "local_ai" : "offline",
        usageDelta: {
          localCalls: 1,
          localPromptTokens: res.promptTokens,
          localCompletionTokens: res.completionTokens,
          lastCallDurationMs: res.durationMs,
        },
      };
    } catch (err) {
      return {
        result: offlineBaseline,
        source: "offline",
        usageDelta: { offlineBanterCount: offlineBaseline.quotes.length },
        error:
          err instanceof Error
            ? `Local WebGPU error: ${err.message}`
            : "Local deliberation failed.",
      };
    }
  }

  const startedAt = performance.now();
  try {
    const res = await fetch("/api/agents/deliberate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        compactWorld,
        purpose,
        dropItems,
        participants: compactDelegates,
      }),
    });

    const data = (await res.json()) as Record<string, unknown> & {
      usage?: { promptTokens: number; completionTokens: number };
      error?: string;
    };
    const durationMs = Math.max(1, Math.round(performance.now() - startedAt));

    if (!res.ok) {
      return {
        source: "cloud_ai",
        usageDelta: { lastCallDurationMs: durationMs },
        error: data.error || `Server error (${res.status})`,
      };
    }

    const merged = sanitizeDeliberation(data, offlineBaseline, delegates);
    return {
      result: merged,
      source: "cloud_ai",
      usageDelta: {
        cloudCalls: 1,
        cloudPromptTokens: data.usage?.promptTokens ?? 0,
        cloudCompletionTokens: data.usage?.completionTokens ?? 0,
        lastCallDurationMs: durationMs,
      },
    };
  } catch (err) {
    return {
      source: "cloud_ai",
      usageDelta: {},
      error: err instanceof Error ? err.message : "Network error contacting Cloud Lite backend.",
    };
  }
}
