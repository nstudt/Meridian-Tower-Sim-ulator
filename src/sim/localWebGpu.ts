import {
  CreateWebWorkerMLCEngine,
  type InitProgressReport,
  type MLCEngineInterface,
} from "@mlc-ai/web-llm";
import type { LocalModelId } from "./types";

export interface LocalModelOption {
  id: LocalModelId;
  label: string;
  sizeLabel: string;
  summary: string;
}

export const LOCAL_MODEL_OPTIONS: LocalModelOption[] = [
  {
    id: "SmolLM2-360M-Instruct-q4f16_1-MLC",
    label: "SmolLM2 360M",
    sizeLabel: "~380 MB",
    summary: "Fastest download & inference",
  },
  {
    id: "Qwen2.5-0.5B-Instruct-q4f16_1-MLC",
    label: "Qwen 2.5 0.5B",
    sizeLabel: "~945 MB",
    summary: "Strong JSON & roleplay quality",
  },
  {
    id: "Llama-3.2-1B-Instruct-q4f16_1-MLC",
    label: "Llama 3.2 1B",
    sizeLabel: "~880 MB",
    summary: "Richest dialogue & deliberation",
  },
];

export interface WebGpuRuntimeState {
  status: "idle" | "loading" | "ready" | "unsupported" | "error";
  supported: boolean | null;
  loadedModelId: LocalModelId | null;
  progress: number; // 0..1
  progressText: string;
  error: string | null;
}

let activeWorker: Worker | null = null;
let activeEngine: MLCEngineInterface | null = null;
let activeModelId: LocalModelId | null = null;
let loadPromise: Promise<void> | null = null;

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export async function checkWebGpuSupport(): Promise<{ supported: boolean; reason?: string }> {
  if (typeof navigator === "undefined") {
    return { supported: false, reason: "Browser environment unavailable." };
  }
  const nav = navigator as Navigator & {
    gpu?: { requestAdapter: () => Promise<unknown | null> };
  };
  if (!nav.gpu || typeof nav.gpu.requestAdapter !== "function") {
    return {
      supported: false,
      reason: "WebGPU is not enabled in this browser. Offline Banter works locally with zero API cost.",
    };
  }
  try {
    const adapter = await nav.gpu.requestAdapter();
    if (!adapter) {
      return {
        supported: false,
        reason: "No compatible WebGPU adapter was detected on this device.",
      };
    }
    return { supported: true };
  } catch (err) {
    return {
      supported: false,
      reason: err instanceof Error ? err.message : "Unable to access WebGPU adapter.",
    };
  }
}

export function isLocalModelReady(): boolean {
  return Boolean(activeEngine && activeModelId);
}

export function getLoadedLocalModelId(): LocalModelId | null {
  return activeModelId;
}

export async function unloadLocalModel(): Promise<void> {
  loadPromise = null;
  if (activeEngine) {
    try {
      await activeEngine.unload();
    } catch {
      // Ignore cleanup errors if worker is already terminating
    }
    activeEngine = null;
  }
  if (activeWorker) {
    activeWorker.terminate();
    activeWorker = null;
  }
  activeModelId = null;
}

export async function loadLocalModel(
  modelId: LocalModelId,
  onProgress: (report: InitProgressReport) => void
): Promise<void> {
  if (activeEngine && activeModelId === modelId) {
    onProgress({
      progress: 1,
      timeElapsed: 0,
      text: "Model loaded in GPU memory",
    });
    return;
  }

  if (loadPromise) {
    await loadPromise;
    if (activeEngine && activeModelId === modelId) return;
  }

  const support = await checkWebGpuSupport();
  if (!support.supported) {
    throw new Error(support.reason || "WebGPU is not supported in this browser.");
  }

  await unloadLocalModel();

  const task = (async () => {
    const worker = new Worker(new URL("./webllm.worker.ts", import.meta.url), {
      type: "module",
    });
    activeWorker = worker;

    try {
      const engine = await CreateWebWorkerMLCEngine(worker, modelId, {
        initProgressCallback: (report) => {
          onProgress(report);
        },
      });
      activeEngine = engine;
      activeModelId = modelId;
    } catch (err) {
      worker.terminate();
      if (activeWorker === worker) activeWorker = null;
      activeEngine = null;
      activeModelId = null;
      throw err;
    }
  })();

  loadPromise = task;
  try {
    await task;
  } finally {
    if (loadPromise === task) {
      loadPromise = null;
    }
  }
}

/**
 * Extracts the first balanced JSON object from raw model text, stripping
 * markdown code fences or stray conversational prose from compact SLMs.
 */
export function extractJsonObject<T>(raw: string): T | null {
  const cleaned = raw
    .replace(/```json\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Attempt balanced brace extraction
  }

  const start = cleaned.indexOf("{");
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) {
        const slice = cleaned.slice(start, i + 1);
        try {
          return JSON.parse(slice) as T;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

export interface LocalJsonCompletionResult<T> {
  parsed: T | null;
  rawText: string;
  promptTokens: number;
  completionTokens: number;
  durationMs: number;
}

export async function runLocalJsonCompletion<T>(params: {
  systemPrompt: string;
  userPrompt: string;
  maxTokens?: number;
}): Promise<LocalJsonCompletionResult<T>> {
  if (!activeEngine) {
    throw new Error("Local WebGPU model is not loaded.");
  }

  const startedAt = performance.now();
  const completion = await activeEngine.chat.completions.create({
    messages: [
      { role: "system", content: params.systemPrompt },
      { role: "user", content: params.userPrompt },
    ],
    temperature: 0.65,
    max_tokens: params.maxTokens ?? 220,
  });

  const durationMs = Math.max(1, Math.round(performance.now() - startedAt));
  const rawText = completion.choices?.[0]?.message?.content?.trim() ?? "";
  const promptTokens =
    completion.usage?.prompt_tokens ?? estimateTokens(params.systemPrompt + params.userPrompt);
  const completionTokens = completion.usage?.completion_tokens ?? estimateTokens(rawText);

  const parsed = extractJsonObject<T>(rawText);

  return {
    parsed,
    rawText,
    promptTokens,
    completionTokens,
    durationMs,
  };
}
