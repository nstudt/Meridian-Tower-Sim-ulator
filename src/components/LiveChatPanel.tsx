import React, { useState } from "react";
import {
  MessageSquare,
  RefreshCw,
  AlertCircle,
  Cpu,
  Download,
  Trash2,
  RotateCcw,
} from "lucide-react";
import { formatFloorShort } from "../sim/buildingLayout";
import { LOCAL_MODEL_OPTIONS, type WebGpuRuntimeState } from "../sim/localWebGpu";
import type {
  AiEngineMode,
  AiUsageStats,
  ChatMessage,
  LocalModelId,
} from "../sim/types";

interface LiveChatPanelProps {
  messages: ChatMessage[];
  aiBusy: boolean;
  aiError: string | null;
  aiMode: AiEngineMode;
  localModelId: LocalModelId;
  webGpuState: WebGpuRuntimeState;
  aiUsage: AiUsageStats;
  onSelectAgent: (agentId: string) => void;
  onTriggerAiDialogue: () => void;
  onDismissAiError: () => void;
  onChangeAiMode: (mode: AiEngineMode) => void;
  onChangeLocalModel: (modelId: LocalModelId) => void;
  onLoadLocalModel: () => void;
  onUnloadLocalModel: () => void;
  onResetAiUsage: () => void;
}

type ChannelFilter = "all" | "trade" | "social" | "civic" | "event";

const CHANNELS: Array<{ id: ChannelFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "social", label: "Social" },
  { id: "trade", label: "Trade" },
  { id: "civic", label: "Civic" },
  { id: "event", label: "Events" },
];

const ENGINE_MODES: Array<{ id: AiEngineMode; label: string }> = [
  { id: "local_webgpu", label: "Local WebGPU" },
  { id: "offline", label: "Offline" },
  { id: "cloud_lite", label: "Cloud Lite" },
];

function formatCompactNum(n: number): string {
  if (n >= 10000) return `${(n / 1000).toFixed(1)}k`;
  return n.toLocaleString();
}

export const LiveChatPanel: React.FC<LiveChatPanelProps> = ({
  messages,
  aiBusy,
  aiError,
  aiMode,
  localModelId,
  webGpuState,
  aiUsage,
  onSelectAgent,
  onTriggerAiDialogue,
  onDismissAiError,
  onChangeAiMode,
  onChangeLocalModel,
  onLoadLocalModel,
  onUnloadLocalModel,
  onResetAiUsage,
}) => {
  const [channel, setChannel] = useState<ChannelFilter>("all");
  const [engineOpen, setEngineOpen] = useState(false);

  const filtered =
    channel === "all" ? messages : messages.filter((m) => m.channel === channel);

  const localTotalTokens = aiUsage.localPromptTokens + aiUsage.localCompletionTokens;
  const cloudTotalTokens = aiUsage.cloudPromptTokens + aiUsage.cloudCompletionTokens;
  const isModelLoadedForSelection =
    webGpuState.status === "ready" && webGpuState.loadedModelId === localModelId;

  const activeEngineSubtitle = (() => {
    if (aiMode === "offline") return "Offline banter · 0 API tokens";
    if (aiMode === "cloud_lite") return "Cloud Lite · Events & manual only";
    if (webGpuState.status === "ready" && webGpuState.loadedModelId) {
      const opt = LOCAL_MODEL_OPTIONS.find((m) => m.id === webGpuState.loadedModelId);
      return `${opt?.label ?? "Local WebGPU"} · Ready ($0 API)`;
    }
    if (webGpuState.status === "loading") {
      return `Loading local model (${Math.round(webGpuState.progress * 100)}%)`;
    }
    return "Local WebGPU not loaded · Using offline";
  })();

  return (
    <div className="flex flex-col h-full bg-[#11161F]">
      {/* Panel Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-800/80">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-100 truncate">Live Building Feed</h2>
          <p className="text-xs text-slate-400 truncate">{activeEngineSubtitle}</p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setEngineOpen((o) => !o)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              engineOpen
                ? "bg-amber-500/15 text-amber-300 border border-amber-500/40"
                : "text-slate-300 bg-slate-800/70 hover:bg-slate-700/80 border border-transparent"
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            AI Engine
          </button>
          <button
            type="button"
            onClick={onTriggerAiDialogue}
            disabled={aiBusy}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-800/80 hover:bg-slate-700/80 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${aiBusy ? "animate-spin" : ""}`} />
            {aiBusy ? "Thinking..." : "Spark"}
          </button>
        </div>
      </div>

      {/* Collapsible AI Engine & Token Usage Drawer */}
      {engineOpen && (
        <div className="px-4 py-3 border-b border-slate-800/90 bg-[#0D1117] space-y-3">
          {/* Mode Selector */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-400">Citizen Voice Engine</span>
              <span className="text-[11px] text-slate-500">Major events & manual only</span>
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#151B23] rounded-lg">
              {ENGINE_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeAiMode(m.id)}
                  className={`flex-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    aiMode === m.id
                      ? "bg-slate-800 text-amber-300"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Mode-Specific Controls */}
          {aiMode === "local_webgpu" && (
            <div className="space-y-2">
              {webGpuState.supported === false ? (
                <p className="text-xs text-slate-400 leading-relaxed">
                  {webGpuState.error ||
                    "WebGPU is unavailable in this browser. Offline Banter runs automatically at zero API cost."}
                </p>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Local WebGPU model"
                      value={localModelId}
                      disabled={webGpuState.status === "loading"}
                      onChange={(e) => onChangeLocalModel(e.target.value as LocalModelId)}
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-[#151B23] border border-slate-700/80 rounded-md text-slate-100 disabled:opacity-50"
                    >
                      {LOCAL_MODEL_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label} ({opt.sizeLabel})
                        </option>
                      ))}
                    </select>

                    {isModelLoadedForSelection ? (
                      <button
                        type="button"
                        onClick={onUnloadLocalModel}
                        className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Unload
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onLoadLocalModel}
                        disabled={webGpuState.status === "loading"}
                        className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {webGpuState.status === "loading" ? "Loading..." : "Load Model"}
                      </button>
                    )}
                  </div>

                  {webGpuState.status === "loading" && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span className="truncate pr-2">
                          {webGpuState.progressText || "Initializing WebGPU weights..."}
                        </span>
                        <span className="font-mono tabular-nums text-amber-300 shrink-0">
                          {Math.round(webGpuState.progress * 100)}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-amber-500 transition-all duration-200"
                          style={{ width: `${Math.max(3, Math.round(webGpuState.progress * 100))}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {webGpuState.status === "error" && webGpuState.error && (
                    <p className="text-[11px] text-rose-300 leading-relaxed">{webGpuState.error}</p>
                  )}

                  {webGpuState.status !== "loading" && (
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {isModelLoadedForSelection
                        ? "Running directly on your browser GPU at $0 API cost. Cached locally for future visits."
                        : "Runs in-browser via WebGPU ($0 API cost). Offline banter responds until you load weights."}
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {aiMode === "offline" && (
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Zero API calls and zero downloads. Routine chatter, major events, and council votes run on instant local personality rules.
            </p>
          )}

          {aiMode === "cloud_lite" && (
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Uses compact Gemini Flash Lite prompts (~70% smaller) strictly on major events and manual triggers. Routine banter stays offline.
            </p>
          )}

          {/* Token Usage & Savings Meter */}
          <div className="pt-2 border-t border-slate-800/80 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-400">Token Usage Meter</span>
              <button
                type="button"
                onClick={onResetAiUsage}
                className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 text-left">
              <div className="bg-[#151B23] rounded-md px-2.5 py-1.5">
                <div className="text-[10px] text-slate-400">Local GPU ($0)</div>
                <div className="text-xs font-mono tabular-nums font-semibold text-emerald-400 mt-0.5">
                  {formatCompactNum(localTotalTokens)} tok
                </div>
                <div className="text-[10px] font-mono tabular-nums text-slate-500">
                  {aiUsage.localCalls} calls
                </div>
              </div>
              <div className="bg-[#151B23] rounded-md px-2.5 py-1.5">
                <div className="text-[10px] text-slate-400">Cloud API</div>
                <div className="text-xs font-mono tabular-nums font-semibold text-amber-300 mt-0.5">
                  {formatCompactNum(cloudTotalTokens)} tok
                </div>
                <div className="text-[10px] font-mono tabular-nums text-slate-500">
                  {aiUsage.cloudCalls} calls
                </div>
              </div>
              <div className="bg-[#151B23] rounded-md px-2.5 py-1.5">
                <div className="text-[10px] text-slate-400">Offline Lines</div>
                <div className="text-xs font-mono tabular-nums font-semibold text-slate-200 mt-0.5">
                  {formatCompactNum(aiUsage.offlineBanterCount)}
                </div>
                <div className="text-[10px] font-mono tabular-nums text-slate-500">
                  0 tok
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Channel Filter Segmented Control */}
      <div className="px-4 py-2.5 border-b border-slate-800/80">
        <div className="flex items-center gap-1 p-1 bg-[#0D1117] rounded-lg">
          {CHANNELS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setChannel(c.id)}
              className={`flex-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                channel === c.id
                  ? "bg-slate-800 text-slate-100"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Honest AI Error Surface */}
      {aiError && (
        <div className="mx-4 mt-3 p-3 bg-rose-950/40 border border-rose-900/70 rounded-lg text-xs text-rose-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <div className="font-medium text-rose-100">AI dialogue notice</div>
            <p className="text-rose-200/85 mt-0.5 leading-relaxed">{aiError}</p>
          </div>
          <button
            type="button"
            onClick={onDismissAiError}
            className="text-rose-300 hover:text-white text-xs font-medium shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Feed List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 px-6 text-center text-slate-400">
            <MessageSquare className="w-5 h-5 mb-2 text-slate-500" />
            <p className="text-xs">No messages in this channel yet.</p>
          </div>
        ) : (
          filtered.map((msg) => {
            const sourceLabel =
              msg.source === "local_ai"
                ? { text: "Local WebGPU", cls: "text-emerald-400/90" }
                : msg.source === "cloud_ai"
                  ? { text: "Cloud Lite", cls: "text-amber-400/90" }
                  : msg.source === "offline"
                    ? { text: "Offline", cls: "text-slate-400" }
                    : msg.isAiGenerated
                      ? { text: "AI voice", cls: "text-amber-400/90" }
                      : null;

            return (
              <div key={msg.id} className="px-4 py-3 hover:bg-slate-800/25 transition-colors">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-1.5 min-w-0">
                    {msg.senderId ? (
                      <button
                        type="button"
                        onClick={() => onSelectAgent(msg.senderId!)}
                        className="text-xs font-semibold text-slate-100 hover:text-amber-300 transition-colors truncate"
                      >
                        {msg.senderName}
                      </button>
                    ) : (
                      <span className="text-xs font-semibold text-amber-300 truncate">
                        {msg.senderName}
                      </span>
                    )}
                    <span className="text-[11px] text-slate-500 truncate">
                      · {msg.senderRole}
                      {msg.floor !== null ? ` · ${formatFloorShort(msg.floor)}` : ""}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                    D{msg.day} {msg.timeLabel}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">{msg.text}</p>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                  <span className="capitalize">{msg.channel}</span>
                  {sourceLabel && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className={sourceLabel.cls}>{sourceLabel.text}</span>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
