import React, { useMemo, useState } from "react";
import {
  Scale,
  Crosshair,
  Zap,
  Vote,
  ClipboardList,
  Lock,
  Hammer,
  Landmark,
  Sliders,
  BatteryCharging,
  Cable,
} from "lucide-react";
import { formatFloorShort } from "../sim/buildingLayout";
import { computeGini } from "../sim/aiClient";
import {
  countClasses,
  getAllocationMultipliers,
  getBuildingDevelopmentStats,
  getSubBasementStats,
  hasTech,
} from "../sim/engine";
import { RESOURCE_LABELS, SOCIAL_STRUCTURES, SUB_BASEMENT_BLUEPRINTS } from "../sim/presets";
import { ENERGY_CONTRACT_OFFERS } from "../sim/techTree";
import type {
  EconomicSnapshot,
  EnergyCellBankMode,
  FactionName,
  ResourceAllocations,
  SocialClass,
  SubBasementFacilityType,
  WorldState,
} from "../sim/types";

interface AnalyticsDashboardProps {
  world: WorldState;
  aiBusy: boolean;
  onConveneCouncil: () => void;
  onConvenePlanning: () => void;
  onCallElection: () => void;
  onStartProject: (roomId: string, facility?: SubBasementFacilityType) => void;
  onSelectAgent: (agentId: string) => void;
  onSelectRoom: (roomId: string) => void;
  onSetTaxPolicy: (individualRate: number, businessRate: number) => void;
  onUpdateAllocations: (next: ResourceAllocations) => void;
  onSetCellBankMode: (mode: EnergyCellBankMode) => void;
  onFeedCellsToGrid: (count: number) => void;
  onSignEnergyContract: (offerId: string) => { ok: boolean; reason?: string };
  onCancelEnergyContract: (contractId: string) => void;
}

interface LineSeries {
  label: string;
  color: string;
  values: number[];
}

const MiniLineChart: React.FC<{
  title: string;
  subtitle: string;
  labels: string[];
  series: LineSeries[];
  unitPrefix?: string;
  unitSuffix?: string;
  fixedMax?: number;
}> = ({ title, subtitle, labels, series, unitPrefix = "", unitSuffix = "", fixedMax }) => {
  const width = 520;
  const height = 180;
  const padL = 44;
  const padR = 14;
  const padT = 16;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allVals = series.flatMap((s) => s.values);
  const rawMax = fixedMax ?? Math.max(10, ...allVals);
  const maxVal = rawMax <= 0 ? 10 : rawMax * 1.1;
  const minVal = 0;

  const count = Math.max(2, labels.length);
  const xFor = (idx: number) =>
    padL + (labels.length <= 1 ? plotW / 2 : (idx / (count - 1)) * plotW);
  const yFor = (val: number) =>
    padT + plotH - ((val - minVal) / Math.max(0.0001, maxVal - minVal)) * plotH;

  const yTicks = [0, 0.5, 1].map((t) => minVal + (maxVal - minVal) * t);

  return (
    <div className="p-5 bg-[#151B23] border border-slate-800 rounded-lg space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
          <p className="text-xs text-slate-400">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
          {series.map((s) => {
            const latest = s.values[s.values.length - 1] ?? 0;
            return (
              <span key={s.label} className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                <span
                  className="inline-block w-2.5 h-0.5 rounded-full"
                  style={{ backgroundColor: s.color }}
                />
                <span className="text-slate-400 font-sans">{s.label}</span>
                <span className="text-slate-100">
                  {unitPrefix}
                  {Number.isInteger(latest) ? latest : latest.toFixed(1)}
                  {unitSuffix}
                </span>
              </span>
            );
          })}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-44 overflow-visible"
        role="img"
        aria-label={title}
      >
        {/* Horizontal gridlines */}
        {yTicks.map((tick, idx) => {
          const y = yFor(tick);
          return (
            <g key={idx}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="#222C3A"
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                fill="#64748B"
                fontSize="10"
                fontFamily="IBM Plex Mono, monospace"
              >
                {unitPrefix}
                {tick >= 100 ? Math.round(tick) : tick.toFixed(tick < 2 ? 2 : 0)}
                {unitSuffix}
              </text>
            </g>
          );
        })}

        {/* Series polylines */}
        {series.map((s) => {
          const points = s.values.map((v, i) => `${xFor(i).toFixed(1)},${yFor(v).toFixed(1)}`).join(" ");
          return (
            <g key={s.label}>
              <polyline
                fill="none"
                stroke={s.color}
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={points}
              />
              {s.values.length > 0 && (
                <circle
                  cx={xFor(s.values.length - 1)}
                  cy={yFor(s.values[s.values.length - 1])}
                  r="3"
                  fill={s.color}
                />
              )}
            </g>
          );
        })}

        {/* X axis ticks */}
        {labels.map((lbl, i) => {
          const step = Math.max(1, Math.ceil(labels.length / 6));
          if (i !== 0 && i !== labels.length - 1 && i % step !== 0) return null;
          return (
            <text
              key={`${lbl}-${i}`}
              x={xFor(i)}
              y={height - 6}
              textAnchor="middle"
              fill="#64748B"
              fontSize="10"
              fontFamily="IBM Plex Mono, monospace"
            >
              {lbl}
            </text>
          );
        })}
      </svg>
    </div>
  );
};

export const AnalyticsDashboard: React.FC<AnalyticsDashboardProps> = ({
  world,
  aiBusy,
  onConveneCouncil,
  onConvenePlanning,
  onCallElection,
  onStartProject,
  onSelectAgent,
  onSelectRoom,
  onSetTaxPolicy,
  onUpdateAllocations,
  onSetCellBankMode,
  onFeedCellsToGrid,
  onSignEnergyContract,
  onCancelEnergyContract,
}) => {
  const [contractNotice, setContractNotice] = useState<string | null>(null);
  const allocMults = useMemo(() => getAllocationMultipliers(world.allocations), [world.allocations]);
  const hasTransparentLedger = hasTech(world, "civic_charter_analytics");
  const hasSolidState = hasTech(world, "solid_state_storage");

  const handleSliderChange = (key: keyof ResourceAllocations, rawVal: number) => {
    const clamped = Math.max(0, Math.min(70, rawVal));
    const otherKeys = (
      ["infrastructure", "research", "production", "consumerGoods", "education"] as const
    ).filter((k) => k !== key);
    const remainingTarget = 100 - clamped;
    const otherSum = otherKeys.reduce((s, k) => s + world.allocations[k], 0);
    const next: ResourceAllocations = { ...world.allocations, [key]: clamped };
    if (otherSum <= 0) {
      const even = Math.floor(remainingTarget / otherKeys.length);
      for (const k of otherKeys) next[k] = even;
    } else {
      for (const k of otherKeys) {
        next[k] = Math.round((world.allocations[k] / otherSum) * remainingTarget);
      }
    }
    onUpdateAllocations(next);
  };

  const gini = useMemo(() => computeGini(world.agents), [world.agents]);
  const classCounts = useMemo(() => countClasses(world.agents), [world.agents]);
  const avgMorale = useMemo(
    () =>
      world.agents.length > 0
        ? Math.round(world.agents.reduce((s, a) => s + a.morale, 0) / world.agents.length)
        : 0,
    [world.agents]
  );

  // Append live intraday point to historical series so charts update continuously
  const seriesPoints: EconomicSnapshot[] = useMemo(() => {
    const livePoint: EconomicSnapshot = {
      day: world.day,
      population: world.agents.length,
      gdp: Math.round(world.gdpToday),
      tradeVolume: Math.round(world.tradeVolumeToday),
      tradeCount: world.tradeCountToday,
      gini: Number(gini.toFixed(3)),
      avgMorale,
      totalCredits: Math.round(world.agents.reduce((s, a) => s + a.credits, 0)),
      prices: { ...world.marketPrices },
      classCounts,
      socialStructure: world.socialStructure,
    };
    return [...world.history, livePoint];
  }, [world, gini, avgMorale, classCounts]);

  const labels = seriesPoints.map((p, idx) =>
    idx === seriesPoints.length - 1 ? `D${p.day}*` : `D${p.day}`
  );

  const factionCounts = useMemo(() => {
    const map: Record<FactionName, number> = {
      "Commons Union": 0,
      "Exchange Guild": 0,
      "Skyline Patrons": 0,
      Independent: 0,
    };
    for (const a of world.agents) {
      map[a.faction] += 1;
    }
    return map;
  }, [world.agents]);

  const topEarners = useMemo(
    () => [...world.agents].sort((a, b) => b.netWorth - a.netWorth).slice(0, 8),
    [world.agents]
  );

  const topShops = useMemo(
    () =>
      world.rooms
        .filter(
          (r) =>
            r.developmentState === "operational" &&
            (r.kind === "shop" ||
              r.kind === "office" ||
              r.kind === "research_lab" ||
              r.kind === "data_center")
        )
        .sort((a, b) => b.totalRevenue - a.totalRevenue)
        .slice(0, 8),
    [world.rooms]
  );

  const subStats = useMemo(() => getSubBasementStats(world), [world]);
  const devStats = useMemo(() => getBuildingDevelopmentStats(world), [world]);
  const subRooms = useMemo(() => world.rooms.filter((r) => r.floor === 0), [world.rooms]);

  const councilMembers = useMemo(
    () =>
      world.council.memberIds
        .map((id) => world.agents.find((a) => a.id === id))
        .filter((a): a is NonNullable<typeof a> => Boolean(a)),
    [world.council.memberIds, world.agents]
  );

  const powerSources = useMemo(
    () => world.powerGrid.components.filter((c) => c.generationKw > 0),
    [world.powerGrid.components]
  );
  const powerLoads = useMemo(
    () =>
      world.powerGrid.components
        .filter((c) => c.drawKw > 0)
        .sort((a, b) => b.drawKw - a.drawKw),
    [world.powerGrid.components]
  );

  const adultCount = useMemo(
    () => world.agents.filter((a) => a.lifeStage === "adult").length,
    [world.agents]
  );

  const demographics = useMemo(() => {
    let female = 0;
    let male = 0;
    let nonBinary = 0;
    let children = 0;
    let sleeping = 0;
    let partnered = 0;
    for (const a of world.agents) {
      if (a.gender === "Female") female += 1;
      else if (a.gender === "Male") male += 1;
      else nonBinary += 1;
      if (a.lifeStage !== "adult") children += 1;
      if (a.state === "sleeping") sleeping += 1;
      if (a.partnerId) partnered += 1;
    }
    return {
      female,
      male,
      nonBinary,
      children,
      sleeping,
      couples: Math.floor(partnered / 2),
    };
  }, [world.agents]);

  const structureInfo = SOCIAL_STRUCTURES[world.socialStructure];
  const inequalityStatus =
    gini < 0.28 ? "Balanced" : gini < 0.42 ? "Stratified" : "Concentrated";

  const classList: Array<{ key: SocialClass; color: string }> = [
    { key: "Elite", color: "#F59E0B" },
    { key: "Merchant", color: "#3B82F6" },
    { key: "Worker", color: "#10B981" },
    { key: "Precariat", color: "#F43F5E" },
  ];

  return (
    <div className="max-w-7xl mx-auto px-6 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-slate-800/80">
        <div>
          <h1 className="text-2xl font-display font-semibold text-slate-100">
            Power, Council & Economic Analytics
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Component-level energy telemetry, Building Council build priorities, citizen elections,
            and macroeconomic trends across Meridian Tower.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={aiBusy}
            onClick={onConvenePlanning}
            className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <ClipboardList className="w-4 h-4" />
            {aiBusy ? "Council Active..." : "Planning Session"}
          </button>
          <button
            type="button"
            disabled={aiBusy || adultCount < 3}
            onClick={onCallElection}
            className="flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#151B23] hover:bg-slate-800 border border-slate-700 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Vote className="w-4 h-4 text-sky-400" />
            Call Election
          </button>
          <button
            type="button"
            disabled={aiBusy}
            onClick={onConveneCouncil}
            className="flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#151B23] hover:bg-slate-800 border border-slate-700 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Scale className="w-4 h-4 text-amber-400" />
            Review Charter
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-[#151B23] border border-slate-800 rounded-lg">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Tower Power Grid</span>
            <span
              className={`font-mono tabular-nums font-medium ${
                world.powerGrid.gridStatus === "brownout"
                  ? "text-rose-400"
                  : world.powerGrid.gridStatus === "tight"
                    ? "text-amber-300"
                    : "text-emerald-400"
              }`}
            >
              {world.powerGrid.gridStatus === "brownout"
                ? "Brownout"
                : world.powerGrid.gridStatus === "tight"
                  ? "Tight"
                  : "Nominal"}
            </span>
          </div>
          <div className="mt-1.5 text-2xl font-mono tabular-nums font-semibold text-slate-100">
            {world.powerGrid.totalDemandKw} / {world.powerGrid.totalCapacityKw}{" "}
            <span className="text-sm font-normal text-slate-400">kW</span>
          </div>
          <div className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            {world.powerGrid.availableHeadroomKw >= 0
              ? `+${world.powerGrid.availableHeadroomKw} kW headroom`
              : `${world.powerGrid.availableHeadroomKw} kW deficit`}{" "}
            · {world.powerGrid.utilizationPct}% load
          </div>
        </div>

        <div className="p-4 bg-[#151B23] border border-slate-800 rounded-lg">
          <div className="text-xs text-slate-400">Development & Occupancy</div>
          <div className="mt-1.5 text-2xl font-mono tabular-nums font-semibold text-slate-100">
            {devStats.operational} / {devStats.totalBays}{" "}
            <span className="text-sm font-normal text-slate-400">bays</span>
          </div>
          <div className="mt-1 text-xs text-slate-400">
            <span className="font-mono tabular-nums text-slate-200">
              {world.agents.length}/{world.housingCapacity}
            </span>{" "}
            beds ·{" "}
            <span className="text-amber-300">
              {world.occupancyPhase === "pre_occupancy"
                ? "Pre-Occupancy Fit-Out"
                : world.occupancyPhase === "open_occupancy"
                  ? "Open Occupancy"
                  : "Thriving Tower"}
            </span>
          </div>
        </div>

        <div className="p-4 bg-[#151B23] border border-slate-800 rounded-lg">
          <div className="text-xs text-slate-400">Building GDP (Today)</div>
          <div className="mt-1.5 text-2xl font-mono tabular-nums font-semibold text-slate-100">
            ₡{Math.round(world.gdpToday).toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            Trade Vol ₡{Math.round(world.tradeVolumeToday)} · {world.tradeCountToday} trades
          </div>
        </div>

        <div className="p-4 bg-[#151B23] border border-slate-800 rounded-lg">
          <div className="text-xs text-slate-400">Governance & Equity</div>
          <div className="mt-1.5 text-base font-display font-semibold text-amber-300 truncate">
            {world.socialStructure}
          </div>
          <div className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
            Gini {gini.toFixed(2)} ({inequalityStatus}) · Treasury ₡
            {Math.round(world.treasuryCredits)}
          </div>
        </div>
      </div>

      {/* Treasury Accounting, Adjustable Taxes & Macro Resource Allocations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Treasury Vault & Daily Accounting Ledger */}
        <section className="lg:col-span-7 p-5 bg-[#151B23] border border-slate-800 rounded-lg space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-800/80">
            <div>
              <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                <Landmark className="w-4 h-4 text-emerald-400" />
                Tower Treasury & Daily Accounting
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Projects, upgrades, energy import tariffs, and R&D grants draw directly from Tower
                Treasury reserves.
              </p>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-lg font-semibold text-emerald-400">
                ₡{Math.round(world.treasuryCredits).toLocaleString()}
              </div>
              <div
                className={`text-[11px] ${
                  world.treasury.today.netChange >= 0 ? "text-emerald-300" : "text-rose-400"
                }`}
              >
                Today Net: {world.treasury.today.netChange >= 0 ? "+" : ""}₡
                {world.treasury.today.netChange}
              </div>
            </div>
          </div>

          {/* Physical Stockpiles */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="p-2.5 bg-[#0D1117] border border-slate-800/80 rounded">
              <div className="text-[11px] text-slate-400">Materials</div>
              <div className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-sky-300">
                {Math.floor(world.treasury.materials)} units
              </div>
            </div>
            <div className="p-2.5 bg-[#0D1117] border border-slate-800/80 rounded">
              <div className="text-[11px] text-slate-400">Energy Cells (Vault)</div>
              <div className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-amber-300">
                {Math.floor(world.treasury.energyCells)} cells
              </div>
            </div>
            <div className="p-2.5 bg-[#0D1117] border border-slate-800/80 rounded">
              <div className="text-[11px] text-slate-400">Provisions</div>
              <div className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-emerald-300">
                {Math.floor(world.treasury.provisions)} units
              </div>
            </div>
            <div className="p-2.5 bg-[#0D1117] border border-slate-800/80 rounded">
              <div className="text-[11px] text-slate-400">Compute Yield Today</div>
              <div className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-sky-400">
                ₡{Math.round(world.computeYieldToday)}
              </div>
            </div>
          </div>

          {/* Today's Revenue vs Expenses Breakdown */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 bg-[#0D1117] border border-slate-800/80 rounded space-y-1.5">
              <div className="text-[11px] uppercase tracking-wider text-emerald-400 font-medium">
                Inflows (Day {world.day})
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Individual Income Tax</span>
                <span className="font-mono tabular-nums text-slate-200">
                  +₡{Math.round(world.treasury.today.individualTaxIn)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Business Revenue Tax</span>
                <span className="font-mono tabular-nums text-slate-200">
                  +₡{Math.round(world.treasury.today.businessTaxIn)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Data Center Compute</span>
                <span className="font-mono tabular-nums text-sky-300">
                  +₡{Math.round(world.treasury.today.computeIn)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Housing Rent Share</span>
                <span className="font-mono tabular-nums text-slate-200">
                  +₡{Math.round(world.treasury.today.rentIn)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Direct Gifts / Grants</span>
                <span className="font-mono tabular-nums text-emerald-300">
                  +₡{Math.round(world.treasury.today.giftsIn)}
                </span>
              </div>
            </div>

            <div className="p-3 bg-[#0D1117] border border-slate-800/80 rounded space-y-1.5">
              <div className="text-[11px] uppercase tracking-wider text-rose-400 font-medium">
                Outflows (Day {world.day})
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Construction & Upgrades</span>
                <span className="font-mono tabular-nums text-slate-200">
                  -₡{Math.round(world.treasury.today.constructionOut)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Energy Import Contracts</span>
                <span className="font-mono tabular-nums text-amber-300">
                  -₡{Math.round(world.treasury.today.energyContractsOut)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Research Prototype Grants</span>
                <span className="font-mono tabular-nums text-teal-300">
                  -₡{Math.round(world.treasury.today.researchOut)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Builder Wages & Stipends</span>
                <span className="font-mono tabular-nums text-slate-200">
                  -₡{Math.round(world.treasury.today.stipendsOut)}
                </span>
              </div>
              {world.treasury.ledgerHistory.length > 0 && (
                <div className="pt-1.5 border-t border-slate-800/80 flex justify-between text-[11px]">
                  <span className="text-slate-500">
                    Prior Day (D{world.treasury.ledgerHistory[world.treasury.ledgerHistory.length - 1].day})
                  </span>
                  <span
                    className={`font-mono tabular-nums ${
                      world.treasury.ledgerHistory[world.treasury.ledgerHistory.length - 1]
                        .netChange >= 0
                        ? "text-emerald-400"
                        : "text-rose-400"
                    }`}
                  >
                    {world.treasury.ledgerHistory[world.treasury.ledgerHistory.length - 1]
                      .netChange >= 0
                      ? "+"
                      : ""}
                    ₡{world.treasury.ledgerHistory[world.treasury.ledgerHistory.length - 1].netChange}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Adjustable Tax Sliders */}
          <div className="pt-2 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-200">Individual Income Tax</span>
                <span className="font-mono tabular-nums text-amber-300">
                  {Math.round(world.taxPolicy.individualRate * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={35}
                step={1}
                value={Math.round(world.taxPolicy.individualRate * 100)}
                onChange={(e) =>
                  onSetTaxPolicy(Number(e.target.value) / 100, world.taxPolicy.businessRate)
                }
                className="w-full accent-amber-500"
              />
              <div className="text-[11px] text-slate-400">
                {world.taxPolicy.individualRate > 0.18
                  ? hasTransparentLedger
                    ? "Elevated levy · Morale friction softened -40% by Transparent Ledger"
                    : "High levy slows resident savings & trims daily morale"
                  : "Moderate household levy · Healthy resident savings"}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-200">Business Revenue Tax</span>
                <span className="font-mono tabular-nums text-sky-300">
                  {Math.round(world.taxPolicy.businessRate * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={40}
                step={1}
                value={Math.round(world.taxPolicy.businessRate * 100)}
                onChange={(e) =>
                  onSetTaxPolicy(world.taxPolicy.individualRate, Number(e.target.value) / 100)
                }
                className="w-full accent-sky-500"
              />
              <div className="text-[11px] text-slate-400">
                Collected live on every shop sale and office wage cycle.
              </div>
            </div>
          </div>
        </section>

        {/* Macro Resource Allocation Sliders */}
        <section className="lg:col-span-5 p-5 bg-[#151B23] border border-slate-800 rounded-lg space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-800/80">
            <div>
              <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                <Sliders className="w-4 h-4 text-amber-400" />
                Macro Resource Allocation
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Steer tower-wide focus across sectors (auto-normalized to 100%).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              {
                label: "Balanced",
                vals: {
                  infrastructure: 20,
                  research: 20,
                  production: 20,
                  consumerGoods: 20,
                  education: 20,
                },
              },
              {
                label: "Build & Grid",
                vals: {
                  infrastructure: 38,
                  research: 18,
                  production: 22,
                  consumerGoods: 12,
                  education: 10,
                },
              },
              {
                label: "Science First",
                vals: {
                  infrastructure: 18,
                  research: 40,
                  production: 17,
                  consumerGoods: 10,
                  education: 15,
                },
              },
              {
                label: "Welfare & Youth",
                vals: {
                  infrastructure: 15,
                  research: 15,
                  production: 15,
                  consumerGoods: 27,
                  education: 28,
                },
              },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => onUpdateAllocations(preset.vals)}
                className="px-2.5 py-1 text-[11px] font-medium text-slate-200 bg-[#0D1117] hover:bg-slate-800 border border-slate-700/80 rounded transition-colors"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {(
              [
                {
                  key: "infrastructure",
                  label: "Infrastructure & Construction",
                  hint: "Room build speed & site efficiency",
                  color: "accent-amber-500",
                },
                {
                  key: "research",
                  label: "Research & Technology",
                  hint: "RP/day across Labs & Data Center",
                  color: "accent-teal-400",
                },
                {
                  key: "production",
                  label: "Industrial Production",
                  hint: "Materials, office wages & compute output",
                  color: "accent-sky-400",
                },
                {
                  key: "consumerGoods",
                  label: "Consumer Goods & Retail",
                  hint: "Shop restocking & provisions supply",
                  color: "accent-emerald-400",
                },
                {
                  key: "education",
                  label: "Education & Youth",
                  hint: "School learning rate & career readiness",
                  color: "accent-purple-400",
                },
              ] as const
            ).map((item) => (
              <div key={item.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-200 font-medium">{item.label}</span>
                  <span className="font-mono tabular-nums text-slate-300">
                    {world.allocations[item.key]}%{" "}
                    <span className="text-amber-300">({allocMults[item.key]}x)</span>
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={65}
                  step={1}
                  value={world.allocations[item.key]}
                  onChange={(e) => handleSliderChange(item.key, Number(e.target.value))}
                  className={`w-full ${item.color}`}
                />
                <div className="text-[11px] text-slate-500">{item.hint}</div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Building Council, Project Priority Queue & Citizen Elections */}
      <section className="p-5 bg-[#151B23] border border-slate-800 rounded-lg space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-3 pb-4 border-b border-slate-800/80">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Building Council & Development Queue
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {world.council.isFoundingCharter
                ? "Founding Charter Council preparing Meridian Tower for full occupancy."
                : `Citizen-Elected Council · Term ${world.council.termNumber} (${world.council.seatLimit} seats).`}{" "}
              Next planning: Day {world.council.nextPlanningDay} · Next election: Day{" "}
              {world.council.nextElectionDay}
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-400">
            Active Builds: {devStats.underConstruction} · Raw Shells: {devStats.rawShells}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Seated Councilors & Election Ledger */}
          <div className="lg:col-span-5 space-y-4">
            <div>
              <h3 className="text-xs font-semibold text-slate-200 mb-2">
                Seated Councilors ({councilMembers.length}/{world.council.seatLimit})
              </h3>
              <div className="divide-y divide-slate-800/60 border border-slate-800/80 rounded-lg bg-[#0D1117]">
                {councilMembers.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectAgent(m.id)}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-800/40 transition-colors text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-100 truncate">
                        {m.name}
                        {m.isFounder && (
                          <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                            · Founder
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {m.councilRole ?? "Councilor"} · {m.role} · {m.faction}
                      </div>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-amber-300 shrink-0">
                      {Math.round(m.civicContribution ?? 0)} pts
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="p-3 bg-[#0D1117] border border-slate-800/80 rounded-lg text-xs space-y-1">
              <div className="text-[11px] font-medium text-slate-400">
                Latest Planning Directive (Day {world.council.lastPlanningDay})
              </div>
              <p className="text-slate-200 leading-relaxed">{world.council.planningSummary}</p>
            </div>

            {world.council.electionHistory.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-200">Recent Elections</h3>
                <div className="space-y-2">
                  {world.council.electionHistory.slice(0, 2).map((el) => (
                    <div
                      key={el.id}
                      className="p-3 bg-[#0D1117] border border-slate-800/80 rounded-lg text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between font-mono tabular-nums text-[11px]">
                        <span className="text-sky-300">
                          Term {el.termNumber} · Day {el.day}
                        </span>
                        <span className="text-slate-400">{el.totalVoters} voters</span>
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-300">
                        {el.winners.map((w) => (
                          <span key={w.agentId} className="font-mono tabular-nums">
                            <span className="font-sans text-slate-100">{w.name}</span> ({w.votes}v)
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Prioritized Construction Queue */}
          <div className="lg:col-span-7 space-y-2">
            <div className="flex items-baseline justify-between">
              <h3 className="text-xs font-semibold text-slate-200">
                Prioritized Construction Queue
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                Headroom: {Math.max(0, world.powerGrid.availableHeadroomKw)} kW free
              </span>
            </div>
            {world.council.projectQueue.length === 0 ? (
              <div className="p-4 bg-[#0D1117] border border-slate-800/80 rounded-lg text-xs text-slate-400">
                All tower bays are operational!
              </div>
            ) : (
              <div className="border border-slate-800/80 rounded-lg overflow-hidden bg-[#0D1117]">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-[11px] text-slate-400 bg-[#11161F]">
                        <th className="py-2 px-3">Project</th>
                        <th className="py-2 px-2">Rationale</th>
                        <th className="py-2 px-2 text-right">Power</th>
                        <th className="py-2 px-3 text-right">Status / Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {world.council.projectQueue.slice(0, 8).map((item, idx) => (
                        <tr key={`${item.roomId}-${item.targetFacility ?? "base"}`} className="hover:bg-slate-800/25">
                          <td className="py-2 px-3 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onSelectRoom(item.roomId)}
                              className="font-medium text-slate-100 hover:text-amber-300 text-left transition-colors"
                            >
                              <span className="font-mono tabular-nums text-slate-500 mr-1.5">
                                #{idx + 1}
                              </span>
                              {item.roomName}
                            </button>
                            <span className="ml-1.5 text-[11px] font-mono text-slate-500">
                              {formatFloorShort(item.floor)}
                            </span>
                          </td>
                          <td className="py-2 px-2 text-[11px] text-slate-400 max-w-[200px] truncate">
                            {item.reason}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                            {item.generationKw > 0 ? (
                              <span className="text-amber-300">+{item.generationKw} kW</span>
                            ) : (
                              <span className={item.blockedByPower ? "text-rose-400" : "text-slate-300"}>
                                -{item.requiredKw} kW
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right whitespace-nowrap">
                            {item.status === "active" ? (
                              <button
                                type="button"
                                onClick={() => onSelectRoom(item.roomId)}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-300 hover:text-amber-200"
                              >
                                <Hammer className="w-3 h-3" />
                                Building
                              </button>
                            ) : item.blockedByPower ? (
                              <span className="inline-flex items-center gap-1 text-[11px] text-rose-400 font-mono tabular-nums">
                                <Lock className="w-3 h-3" />
                                Needs {item.requiredKw} kW
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onStartProject(item.roomId, item.targetFacility)}
                                className="text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 transition-colors"
                              >
                                Start Build
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Tower Power Grid & Component Loads */}
      <section className="p-5 bg-[#151B23] border border-slate-800 rounded-lg space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-400" />
              Component Power Telemetry
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Every generator source and operational component draw tracked live in kilowatts (kW).
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-300">
            Capacity {world.powerGrid.totalCapacityKw} kW · Load {world.powerGrid.totalDemandKw} kW
            · Headroom {world.powerGrid.availableHeadroomKw} kW
          </div>
        </div>

        {/* Utilization meter */}
        <div className="space-y-1.5">
          <div className="h-2.5 w-full bg-[#0D1117] border border-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                world.powerGrid.gridStatus === "brownout"
                  ? "bg-rose-500"
                  : world.powerGrid.gridStatus === "tight"
                    ? "bg-amber-400"
                    : "bg-emerald-500"
              }`}
              style={{ width: `${Math.min(100, world.powerGrid.utilizationPct)}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Generation Sources */}
          <div className="border border-slate-800/80 rounded-lg overflow-hidden bg-[#0D1117]">
            <div className="px-3.5 py-2 border-b border-slate-800 text-xs font-semibold text-slate-200 flex justify-between">
              <span>Generation Sources</span>
              <span className="font-mono tabular-nums text-amber-300">
                +{world.powerGrid.totalCapacityKw} kW
              </span>
            </div>
            <div className="divide-y divide-slate-800/60 text-xs">
              {powerSources.map((src) => (
                <div key={src.componentId} className="px-3.5 py-2 flex items-center justify-between gap-2">
                  <div className="truncate text-slate-200">
                    {src.name}
                    {src.floor !== null && (
                      <span className="ml-1.5 text-[11px] font-mono text-slate-500">
                        · {formatFloorShort(src.floor)}
                      </span>
                    )}
                  </div>
                  <span className="font-mono tabular-nums text-amber-300 shrink-0">
                    +{src.generationKw} kW
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Active Component Draws */}
          <div className="border border-slate-800/80 rounded-lg overflow-hidden bg-[#0D1117]">
            <div className="px-3.5 py-2 border-b border-slate-800 text-xs font-semibold text-slate-200 flex justify-between">
              <span>Active Component Loads ({powerLoads.length})</span>
              <span className="font-mono tabular-nums text-slate-300">
                -{world.powerGrid.totalDemandKw} kW
              </span>
            </div>
            <div className="divide-y divide-slate-800/60 text-xs max-h-52 overflow-y-auto">
              {powerLoads.map((load) => (
                <div key={load.componentId} className="px-3.5 py-2 flex items-center justify-between gap-2">
                  <div className="truncate text-slate-300">
                    {load.name}
                    {load.floor !== null && (
                      <span className="ml-1.5 text-[11px] font-mono text-slate-500">
                        · {formatFloorShort(load.floor)}
                      </span>
                    )}
                    {load.throttled && (
                      <span className="ml-2 text-[11px] text-rose-400">· Brownout Throttled</span>
                    )}
                  </div>
                  <span
                    className={`font-mono tabular-nums shrink-0 ${
                      load.throttled ? "text-rose-400" : "text-slate-200"
                    }`}
                  >
                    -{load.drawKw} kW
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Energy Cell Bank + Short-Term Energy Import Contracts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
          {/* Tower Energy Cell Bank */}
          <div className="p-4 bg-[#0D1117] border border-slate-800/90 rounded-lg space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                  <BatteryCharging className="w-4 h-4 text-amber-400" />
                  Power Grid Energy Cell Bank
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Discharges gifted & surplus Energy Cells directly onto the tower bus (
                  {hasSolidState ? "3.5 kW/cell" : "2.5 kW/cell"}).
                </p>
              </div>
              <div className="text-right font-mono tabular-nums shrink-0">
                <div className="text-sm font-semibold text-amber-300">
                  {(world.powerGrid.storedEnergyCells ?? 0).toFixed(1)} cells
                </div>
                <div className="text-[11px] text-emerald-400">
                  +{world.powerGrid.cellDischargeKw ?? 0} kW live
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "peak_shaving", label: "Peak Shaving" },
                  { id: "always_boost", label: "Always Boost" },
                  { id: "reserve_only", label: "Reserve Only" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSetCellBankMode(m.id)}
                  className={`px-2.5 py-1 text-[11px] rounded border transition-colors ${
                    world.powerGrid.cellBankMode === m.id
                      ? "bg-amber-500/20 border-amber-500/60 text-amber-200 font-medium"
                      : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {m.label}
                </button>
              ))}
              <button
                type="button"
                disabled={Math.floor(world.treasury.energyCells) < 1}
                onClick={() => onFeedCellsToGrid(Math.min(6, Math.floor(world.treasury.energyCells)))}
                className="ml-auto px-2.5 py-1 text-[11px] font-medium rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-100 border border-slate-700 transition-colors whitespace-nowrap"
              >
                Load Treasury Cells ({Math.floor(world.treasury.energyCells)})
              </button>
            </div>
          </div>

          {/* Short-Term Energy Import Contracts */}
          <div className="p-4 bg-[#0D1117] border border-slate-800/90 rounded-lg space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                  <Cable className="w-4 h-4 text-sky-400" />
                  Short-Term Energy Import Contracts
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Lease temporary municipal kW lines paid daily from Treasury while building solar
                  or turbines.
                </p>
              </div>
              <div className="text-xs font-mono tabular-nums text-sky-300 shrink-0">
                +{world.powerGrid.contractedKw ?? 0} kW active
              </div>
            </div>

            {contractNotice && (
              <div className="text-[11px] text-amber-300 bg-amber-950/30 border border-amber-800/50 rounded px-2.5 py-1.5">
                {contractNotice}
              </div>
            )}

            {(world.energyContracts ?? []).length > 0 && (
              <div className="space-y-1.5">
                {world.energyContracts.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-sky-950/25 border border-sky-800/50 text-xs"
                  >
                    <div className="truncate">
                      <span className="font-medium text-sky-200">{c.name}</span>{" "}
                      <span className="font-mono text-[11px] text-slate-400">
                        +{c.kwSupplied} kW · ₡{c.dailyCostCredits}/d · {c.daysRemaining}d left
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onCancelEnergyContract(c.id)}
                      className="text-[11px] text-rose-400 hover:text-rose-300 shrink-0"
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {ENERGY_CONTRACT_OFFERS.map((offer) => (
                <button
                  key={offer.id}
                  type="button"
                  onClick={() => {
                    const res = onSignEnergyContract(offer.id);
                    setContractNotice(
                      res.ok
                        ? `Signed ${offer.name} (+${offer.kwSupplied} kW active immediately).`
                        : res.reason ?? "Could not sign contract."
                    );
                  }}
                  className="text-left p-2.5 rounded border border-slate-800 hover:border-sky-500/60 bg-slate-900/60 hover:bg-slate-900 transition-colors space-y-1"
                >
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                    <span className="text-sky-300 font-semibold">+{offer.kwSupplied} kW</span>
                    <span className="text-slate-400">{offer.durationDays}d</span>
                  </div>
                  <div className="text-[11px] font-medium text-slate-200 truncate">
                    {offer.name}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-amber-300">
                    ₡{offer.dailyCostCredits}/day
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Charts 2x2 Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <MiniLineChart
          title="GDP & Trade Volume"
          subtitle="Daily building economic output and shop/peer transaction value"
          labels={labels}
          unitPrefix="₡"
          series={[
            { label: "GDP", color: "#F59E0B", values: seriesPoints.map((p) => p.gdp) },
            { label: "Trades", color: "#38BDF8", values: seriesPoints.map((p) => p.tradeVolume) },
          ]}
        />

        <MiniLineChart
          title="Market Price Index"
          subtitle="Dynamic supply-and-demand prices across building shops"
          labels={labels}
          unitPrefix="₡"
          series={[
            {
              label: "Provisions",
              color: "#10B981",
              values: seriesPoints.map((p) => p.prices.provisions),
            },
            {
              label: "Materials",
              color: "#38BDF8",
              values: seriesPoints.map((p) => p.prices.materials),
            },
            {
              label: "Energy",
              color: "#F59E0B",
              values: seriesPoints.map((p) => p.prices.energy),
            },
            {
              label: "Luxuries",
              color: "#A78BFA",
              values: seriesPoints.map((p) => p.prices.luxuries),
            },
          ]}
        />

        <MiniLineChart
          title="Resident Morale & Inequality"
          subtitle="Average satisfaction (%) alongside Gini inequality scaled ×100"
          labels={labels}
          fixedMax={100}
          series={[
            { label: "Morale %", color: "#10B981", values: seriesPoints.map((p) => p.avgMorale) },
            {
              label: "Gini ×100",
              color: "#F43F5E",
              values: seriesPoints.map((p) => Math.round(p.gini * 100)),
            },
          ]}
        />

        {/* Social Stratification & Factions Breakdown */}
        <div className="p-5 bg-[#151B23] border border-slate-800 rounded-lg space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              Social Classes & Civic Factions
            </h3>
            <p className="text-xs text-slate-400">
              Dynamic class mobility and political alignment across {world.agents.length} residents
            </p>
          </div>

          {/* Stacked Bar for Classes */}
          <div className="space-y-2">
            <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-900">
              {classList.map(({ key, color }) => {
                const pct =
                  world.agents.length > 0 ? (classCounts[key] / world.agents.length) * 100 : 0;
                if (pct <= 0) return null;
                return (
                  <div
                    key={key}
                    style={{ width: `${pct}%`, backgroundColor: color }}
                    title={`${key}: ${classCounts[key]}`}
                  />
                );
              })}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {classList.map(({ key, color }) => (
                <div key={key} className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1.5 text-slate-300">
                    <span
                      className="w-2 h-2 rounded-xs inline-block"
                      style={{ backgroundColor: color }}
                    />
                    {key}
                  </span>
                  <span className="font-mono tabular-nums text-slate-100">
                    {classCounts[key]}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Factions List */}
          <div className="pt-3 border-t border-slate-800/80 grid grid-cols-2 gap-3 text-xs">
            {(Object.keys(factionCounts) as FactionName[]).map((f) => {
              const count = factionCounts[f];
              const pct =
                world.agents.length > 0 ? Math.round((count / world.agents.length) * 100) : 0;
              return (
                <div key={f} className="flex items-center justify-between">
                  <span className="text-slate-300 truncate">{f}</span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {count} ({pct}%)
                  </span>
                </div>
              );
            })}
          </div>

          {/* Gender, Family & Sleep Demographics */}
          <div className="pt-3 border-t border-slate-800/80 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Gender Split</span>
              <span className="font-mono tabular-nums text-slate-200">
                {demographics.female}F / {demographics.male}M / {demographics.nonBinary}NB
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Partnerships</span>
              <span className="font-mono tabular-nums text-pink-300">
                {demographics.couples} couples
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Growing Youth</span>
              <span className="font-mono tabular-nums text-amber-300">
                {demographics.children} children
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Resting (zZz)</span>
              <span className="font-mono tabular-nums text-sky-300">
                {demographics.sleeping} sleeping
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-Basement Infrastructure Status */}
      <section className="p-5 bg-[#151B23] border border-slate-800 rounded-lg space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Sub-Basement Infrastructure (Floor B1)
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Micro-Power Units, Research Labs, high-draw Data Centers (45 kW), and Schools built
              in the B1 bedrock vaults.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-300">
            Research {Math.round(world.researchPoints)} pts · Compute Today ₡
            {Math.round(world.computeYieldToday)} · Built{" "}
            {subStats.microPower + subStats.labs + subStats.dataCenters + subStats.schools}/4
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {subRooms.map((r) => {
            const isBuilding = r.developmentState === "under_construction" && Boolean(r.construction);
            const isBuilt = r.developmentState === "operational";
            const targetBp =
              isBuilding && r.construction?.targetFacility
                ? SUB_BASEMENT_BLUEPRINTS[r.construction.targetFacility]
                : isBuilt && r.kind !== "basement_plot"
                  ? SUB_BASEMENT_BLUEPRINTS[r.kind as SubBasementFacilityType]
                  : null;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => onSelectRoom(r.id)}
                className="text-left p-3.5 bg-[#0D1117] hover:bg-slate-800/50 border border-slate-800/90 rounded-lg space-y-2 text-xs transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-100 truncate">{r.name}</span>
                  <span
                    className="font-mono tabular-nums shrink-0"
                    style={{ color: targetBp?.accentColor ?? "#64748B" }}
                  >
                    {isBuilt
                      ? targetBp?.powerGenerationKw
                        ? `+${targetBp.powerGenerationKw} kW`
                        : `${targetBp?.powerDrawKw ?? 0} kW`
                      : isBuilding
                        ? `${Math.round(r.construction!.progress)}%`
                        : "Raw Vault"}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">{r.subtitle}</p>
                {isBuilding && r.construction && (
                  <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full"
                      style={{
                        width: `${Math.round(r.construction.progress)}%`,
                        backgroundColor: targetBp?.accentColor ?? "#F59E0B",
                      }}
                    />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Social Structure Charter & Evolution Log */}
      <section className="p-5 bg-[#151B23] border border-slate-800 rounded-lg space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-800/80">
          <div className="max-w-2xl">
            <h2 className="text-base font-semibold text-slate-100">
              Active Governance: {world.socialStructure}
            </h2>
            <p className="mt-1 text-xs text-slate-300 leading-relaxed">{structureInfo.summary}</p>
            <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
              {structureInfo.ruleDetail}
            </p>
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums">
            Last council review: Day {world.lastGovernanceDay}
          </div>
        </div>

        <div>
          <h3 className="text-xs font-semibold text-slate-300 mb-2">
            Social Evolution History
          </h3>
          <div className="divide-y divide-slate-800/60">
            {world.socialHistory.slice(0, 6).map((entry) => (
              <div
                key={entry.id}
                className="py-2.5 flex flex-wrap items-baseline justify-between gap-2 text-xs"
              >
                <div className="text-slate-200">
                  <span className="font-mono tabular-nums text-amber-300 mr-2">
                    Day {entry.day}
                  </span>
                  <span className="font-medium">{entry.to}</span>
                  <span className="text-slate-400"> — {entry.reason}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Leaderboards: Top Residents & Top Enterprises */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-slate-800 rounded-lg bg-[#151B23] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800">
            <h3 className="text-sm font-semibold text-slate-100">Highest Net Worth Residents</h3>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800/80 text-[11px] text-slate-400 bg-[#11161F]">
                <th className="py-2 px-4">Resident</th>
                <th className="py-2 px-3">Role</th>
                <th className="py-2 px-3 text-right">Net Worth</th>
                <th className="py-2 px-4 text-right">View</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {topEarners.map((a) => (
                <tr key={a.id} className="hover:bg-slate-800/25">
                  <td className="py-2 px-4 font-medium text-slate-100">{a.name}</td>
                  <td className="py-2 px-3 text-slate-400">{a.role}</td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-300">
                    ₡{Math.round(a.netWorth)}
                  </td>
                  <td className="py-2 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onSelectAgent(a.id)}
                      className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      Locate
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="border border-slate-800 rounded-lg bg-[#151B23] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800">
            <h3 className="text-sm font-semibold text-slate-100">
              Most Active Shops & Offices
            </h3>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800/80 text-[11px] text-slate-400 bg-[#11161F]">
                <th className="py-2 px-4">Unit</th>
                <th className="py-2 px-3">Goods</th>
                <th className="py-2 px-3 text-right">Stock</th>
                <th className="py-2 px-4 text-right">Total Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {topShops.map((r) => (
                <tr key={r.id} className="hover:bg-slate-800/25">
                  <td className="py-2 px-4 font-medium text-slate-100">
                    {r.name}{" "}
                    <span className="text-slate-500 font-mono">
                      · {formatFloorShort(r.floor)}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-slate-400">
                    {r.sells
                      ? RESOURCE_LABELS[r.sells]
                      : r.produces
                        ? RESOURCE_LABELS[r.produces]
                        : "Services"}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-300">
                    {r.stock}
                  </td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums text-emerald-400">
                    ₡{Math.round(r.totalRevenue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
