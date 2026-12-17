import React, { useState } from "react";
import { Package, Gift, Zap, Scale, Sparkles, Landmark } from "lucide-react";
import {
  DISTRIBUTION_POLICY_LABELS,
  GLOBAL_EVENT_TEMPLATES,
  RESOURCE_LABELS,
  SOCIAL_STRUCTURES,
} from "../sim/presets";
import type {
  Agent,
  DropPointCrate,
  GlobalEvent,
  ResourceType,
  SocialStructureType,
} from "../sim/types";

interface GiftsAndEventsViewProps {
  agents: Agent[];
  dropPointCrates: DropPointCrate[];
  activeEvents: GlobalEvent[];
  socialStructure: SocialStructureType;
  treasuryCredits: number;
  storedEnergyCells: number;
  aiBusy: boolean;
  onDropResource: (resource: ResourceType, quantity: number) => void;
  onDeliverTreasuryGift: (resource: ResourceType, quantity: number) => void;
  onGiftAgent: (agentId: string, resource: ResourceType, quantity: number) => void;
  onTriggerPresetEvent: (templateKey: string) => void;
  onTriggerCustomEvent: (
    ev: Omit<GlobalEvent, "id" | "startedDay" | "daysRemaining">
  ) => void;
  onDeliberateDropPoint: (crateId: string) => void;
  onAttractLuminary: () => void;
  onSelectAgent?: (agentId: string) => void;
}

export const GiftsAndEventsView: React.FC<GiftsAndEventsViewProps> = ({
  agents,
  dropPointCrates,
  activeEvents,
  socialStructure,
  treasuryCredits,
  storedEnergyCells,
  aiBusy,
  onDropResource,
  onDeliverTreasuryGift,
  onGiftAgent,
  onTriggerPresetEvent,
  onTriggerCustomEvent,
  onDeliberateDropPoint,
  onAttractLuminary,
  onSelectAgent,
}) => {
  const [dropResource, setDropResource] = useState<ResourceType>("energy");
  const [dropQty, setDropQty] = useState(20);
  const [dropTarget, setDropTarget] = useState<"drop_point" | "treasury">("drop_point");

  const [directAgentId, setDirectAgentId] = useState<string>(agents[0]?.id ?? "");
  const [directResource, setDirectResource] = useState<ResourceType>("credits");
  const [directQty, setDirectQty] = useState(80);
  const activeLuminaries = agents.filter((a) => a.luminary);

  // Custom event form state
  const [customTitle, setCustomTitle] = useState("");
  const [customDesc, setCustomDesc] = useState("");
  const [customDays, setCustomDays] = useState(3);
  const [customPriceBias, setCustomPriceBias] = useState(1.2);
  const [customProdBias, setCustomProdBias] = useState(1.0);
  const [customMorale, setCustomMorale] = useState(0);

  const currentStructureInfo = SOCIAL_STRUCTURES[socialStructure];

  const handleDropSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (dropTarget === "treasury") {
      onDeliverTreasuryGift(dropResource, dropQty);
    } else {
      onDropResource(dropResource, dropQty);
    }
  };

  const handleDirectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = directAgentId || agents[0]?.id;
    if (!targetId) return;
    onGiftAgent(targetId, directResource, directQty);
  };

  const handleCustomEventSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim()) return;
    onTriggerCustomEvent({
      title: customTitle.trim(),
      description:
        customDesc.trim() || "Custom macroeconomic policy declared across Meridian Tower.",
      durationDays: customDays,
      priceMultiplier: {
        provisions: customPriceBias,
        materials: customPriceBias,
        energy: customPriceBias,
        luxuries: customPriceBias,
      },
      productionMultiplier: customProdBias,
      rentMultiplier: 1.0,
      moraleDeltaPerDay: customMorale,
      tradeActivityMultiplier: customProdBias >= 1 ? 1.2 : 0.85,
      severity: customMorale >= 2 ? "boom" : customMorale <= -3 ? "crisis" : "neutral",
    });
    setCustomTitle("");
    setCustomDesc("");
  };

  return (
    <div className="max-w-7xl mx-auto px-6 py-6 space-y-8">
      {/* Header */}
      <div className="pb-5 border-b border-slate-800/80">
        <h1 className="text-2xl font-display font-semibold text-slate-100">
          Resource Gifting & Global Events
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Deliver supplies to the Floor 1 Drop Point for resident deliberation, grant resources
          directly to an individual, or shape the building macroeconomy.
        </p>
      </div>

      {/* Section 1: Gifting Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Drop Point Gifting */}
        <section className="p-5 bg-[#151B23] border border-slate-800 rounded-lg space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Tower Supply Delivery & Grid Bank
            </h2>
            <p className="mt-1 text-xs text-slate-400 leading-relaxed">
              Send supplies to the Floor 1 Drop Point (citizens split under{" "}
              <span className="text-slate-200 font-medium">{socialStructure}</span> ·{" "}
              {DISTRIBUTION_POLICY_LABELS[currentStructureInfo.defaultPolicy]}) or directly into
              the Tower Treasury & Power Grid Cell Bank.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setDropTarget("drop_point")}
              className={`px-3 py-1.5 text-xs rounded border transition-colors ${
                dropTarget === "drop_point"
                  ? "bg-amber-500/20 border-amber-500/60 text-amber-200 font-medium"
                  : "bg-[#0D1117] border-slate-800 text-slate-400 hover:text-slate-200"
              }`}
            >
              Floor 1 Drop Point
            </button>
            <button
              type="button"
              onClick={() => setDropTarget("treasury")}
              className={`px-3 py-1.5 text-xs rounded border transition-colors ${
                dropTarget === "treasury"
                  ? "bg-emerald-500/20 border-emerald-500/60 text-emerald-200 font-medium"
                  : "bg-[#0D1117] border-slate-800 text-slate-400 hover:text-slate-200"
              }`}
            >
              Direct to Treasury / Grid
            </button>
          </div>

          <form onSubmit={handleDropSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Resource</label>
                <select
                  value={dropResource}
                  onChange={(e) => {
                    const val = e.target.value as ResourceType;
                    setDropResource(val);
                    setDropQty(val === "credits" ? 400 : val === "energy" ? 20 : 40);
                  }}
                  className="w-full px-3 py-2 text-xs bg-[#0D1117] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-amber-500"
                >
                  <option value="energy">Energy Cells (Charges Grid Bank)</option>
                  <option value="materials">Materials (Construction & Upgrades)</option>
                  <option value="credits">Credits (₡)</option>
                  <option value="provisions">Provisions (Food)</option>
                  <option value="luxuries">Luxury Goods</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Quantity ({dropResource === "credits" ? `₡${dropQty}` : `${dropQty} units`})
                </label>
                <input
                  type="number"
                  min={1}
                  max={dropResource === "credits" ? 5000 : 300}
                  value={dropQty}
                  onChange={(e) => setDropQty(Math.max(1, Number(e.target.value)))}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#0D1117] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {dropResource === "energy" && (
              <div className="p-2.5 rounded bg-[#0D1117] border border-amber-800/40 text-[11px] text-amber-200/90 leading-relaxed">
                {dropTarget === "treasury"
                  ? `100% of Energy Cells load straight into the Power Grid Energy Cell Bank (currently ${storedEnergyCells.toFixed(1)} cells stored), adding +2.5 kW/cell (+3.5 kW with Solid-State tech) during tight loads or Boost mode.`
                  : `60% of Drop Point Energy Cells charge the Power Grid Cell Bank automatically (currently ${storedEnergyCells.toFixed(1)} cells); 40% go to residents for trade.`}
              </div>
            )}

            <button
              type="submit"
              className="w-full flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-md transition-colors"
            >
              {dropTarget === "treasury" ? (
                <>
                  <Landmark className="w-4 h-4" />
                  Deposit to Treasury / Grid Bank (₡{Math.round(treasuryCredits)})
                </>
              ) : (
                <>
                  <Package className="w-4 h-4" />
                  Send to Floor 1 Drop Point
                </>
              )}
            </button>
          </form>

          {/* Pending Crates Queue */}
          {dropPointCrates.length > 0 && (
            <div className="pt-3 border-t border-slate-800/80 space-y-2">
              <div className="text-xs font-medium text-slate-300">
                Waiting in Floor 1 Atrium ({dropPointCrates.length})
              </div>
              {dropPointCrates.map((crate) => (
                <div
                  key={crate.id}
                  className="flex items-center justify-between gap-2 p-2.5 bg-[#0D1117] border border-slate-800 rounded-md text-xs"
                >
                  <div>
                    <div className="font-medium text-slate-100 font-mono tabular-nums">
                      {crate.quantity} {RESOURCE_LABELS[crate.resource]}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                      Auto-distributes in {Math.max(1, Math.ceil(crate.countdown))}s
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={aiBusy}
                    onClick={() => onDeliberateDropPoint(crate.id)}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-300 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    <Scale className="w-3.5 h-3.5" />
                    AI Debate Split
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Direct Resident Gifting */}
        <section className="p-5 bg-[#151B23] border border-slate-800 rounded-lg space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Direct Resident Gift</h2>
            <p className="mt-1 text-xs text-slate-400 leading-relaxed">
              Bypass the Drop Point and hand credits or goods directly to one resident. Watch how
              their traits shape whether they hoard, invest, or share.
            </p>
          </div>

          <form onSubmit={handleDirectSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Recipient Resident
              </label>
              <select
                value={directAgentId || agents[0]?.id || ""}
                onChange={(e) => setDirectAgentId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#0D1117] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-amber-500"
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} — {a.role} (₡{Math.round(a.credits)}, {a.socialClass})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Resource</label>
                <select
                  value={directResource}
                  onChange={(e) => {
                    const val = e.target.value as ResourceType;
                    setDirectResource(val);
                    setDirectQty(val === "credits" ? 80 : 8);
                  }}
                  className="w-full px-3 py-2 text-xs bg-[#0D1117] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-amber-500"
                >
                  <option value="credits">Credits (₡)</option>
                  <option value="provisions">Provisions</option>
                  <option value="materials">Materials</option>
                  <option value="energy">Energy Cells</option>
                  <option value="luxuries">Luxury Goods</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Quantity</label>
                <input
                  type="number"
                  min={1}
                  max={directResource === "credits" ? 2000 : 100}
                  value={directQty}
                  onChange={(e) => setDirectQty(Math.max(1, Number(e.target.value)))}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#0D1117] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md transition-colors"
            >
              <Gift className="w-4 h-4 text-amber-400" />
              Gift Resident
            </button>
          </form>
        </section>
      </div>

      {/* Once-in-a-Generation Luminaries */}
      <section className="p-5 bg-[#151B23] border border-slate-800 rounded-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              Once-in-a-Generation Citizens (Luminaries)
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Sparse, larger-than-life residents arrive organically once the tower opens—reshaping
              research, power, architecture, or politics for better or worse.
            </p>
          </div>
          <button
            type="button"
            onClick={onAttractLuminary}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Attract Random Luminary
          </button>
        </div>

        {activeLuminaries.length === 0 ? (
          <div className="text-xs text-slate-500 py-2">
            No Luminaries currently reside in Meridian Tower. They arrive sparsely over time (or
            click Attract Random Luminary to invite one now).
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activeLuminaries.map((lum) => (
              <button
                key={lum.id}
                type="button"
                onClick={() => onSelectAgent?.(lum.id)}
                className="text-left p-3.5 bg-[#0D1117] hover:bg-slate-800/50 border border-slate-800 rounded-lg transition-colors space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-100">
                    ★ {lum.name} ·{" "}
                    <span style={{ color: lum.luminary?.auraColor }}>{lum.luminary?.title}</span>
                  </span>
                  <span
                    className={`text-[11px] font-mono capitalize ${
                      lum.luminary?.alignment === "beneficial"
                        ? "text-emerald-400"
                        : lum.luminary?.alignment === "volatile"
                          ? "text-amber-300"
                          : "text-rose-400"
                    }`}
                  >
                    {lum.luminary?.alignment}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {lum.luminary?.impactSummary}
                </p>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Global Economic Events */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-lg font-display font-semibold text-slate-100">
              Global Economic Events
            </h2>
            <p className="text-xs text-slate-400">
              Trigger building-wide shocks, booms, or policy shifts. Residents adapt prices and
              comment on events in the live feed.
            </p>
          </div>
          {activeEvents.length > 0 && (
            <div className="text-xs text-amber-300 font-mono tabular-nums">
              {activeEvents.length} active right now
            </div>
          )}
        </div>

        {/* Active Events List */}
        {activeEvents.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activeEvents.map((ev) => (
              <div
                key={ev.id}
                className="p-4 bg-[#151B23] border border-amber-500/40 rounded-lg flex items-start justify-between gap-4"
              >
                <div>
                  <div className="text-sm font-semibold text-amber-200">{ev.title}</div>
                  <p className="mt-1 text-xs text-slate-300 leading-relaxed">{ev.description}</p>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-mono tabular-nums text-amber-300">
                    {ev.daysRemaining}d left
                  </div>
                  <div className="text-[11px] text-slate-500 capitalize">{ev.severity}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Preset Macroeconomic Events */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {GLOBAL_EVENT_TEMPLATES.map((tpl) => (
            <div
              key={tpl.key}
              className="p-4 bg-[#151B23] border border-slate-800 rounded-lg flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-100">{tpl.title}</h3>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {tpl.durationDays} days
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">{tpl.description}</p>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-800/70">
                <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                  Prod {Math.round(tpl.productionMultiplier * 100)}% · Morale{" "}
                  {tpl.moraleDeltaPerDay >= 0 ? `+${tpl.moraleDeltaPerDay}` : tpl.moraleDeltaPerDay}
                </span>
                <button
                  type="button"
                  onClick={() => onTriggerPresetEvent(tpl.key)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-100 bg-slate-800 hover:bg-amber-500 hover:text-slate-950 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <Zap className="w-3.5 h-3.5" />
                  Trigger Event
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Custom Event Builder */}
        <form
          onSubmit={handleCustomEventSubmit}
          className="p-5 bg-[#151B23] border border-slate-800 rounded-lg space-y-4"
        >
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Declare Custom Global Event</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Invent any custom economic decree or external headline — AI residents will debate it
              directly.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Event Title</label>
              <input
                type="text"
                required
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="e.g. Rooftop Solar Rebate"
                className="w-full px-3 py-2 text-xs bg-[#0D1117] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-amber-500"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
              <input
                type="text"
                value={customDesc}
                onChange={(e) => setCustomDesc(e.target.value)}
                placeholder="Describe what changed across the building..."
                className="w-full px-3 py-2 text-xs bg-[#0D1117] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-400">Duration</span>
                <span className="font-mono tabular-nums text-slate-200">{customDays}d</span>
              </div>
              <input
                type="range"
                min={1}
                max={7}
                value={customDays}
                onChange={(e) => setCustomDays(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-400">Price Level</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {Math.round(customPriceBias * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.05}
                value={customPriceBias}
                onChange={(e) => setCustomPriceBias(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-400">Production</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {Math.round(customProdBias * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={1.8}
                step={0.05}
                value={customProdBias}
                onChange={(e) => setCustomProdBias(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-400">Daily Morale</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {customMorale >= 0 ? `+${customMorale}` : customMorale}
                </span>
              </div>
              <input
                type="range"
                min={-12}
                max={12}
                value={customMorale}
                onChange={(e) => setCustomMorale(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-md transition-colors"
            >
              Launch Custom Event
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
