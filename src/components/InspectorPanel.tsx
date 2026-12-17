import React, { useEffect, useState } from "react";
import {
  X,
  Gift,
  Crosshair,
  Sliders,
  Check,
  Heart,
  Hammer,
  FlaskConical,
  Server,
  GraduationCap,
  Zap,
  Lock,
  Wrench,
  Sparkles,
  Sun,
} from "lucide-react";
import { formatFloorShort } from "../sim/buildingLayout";
import {
  GENDERS,
  PERSONALITY_PRESETS,
  RESOURCE_LABELS,
  SUB_BASEMENT_BLUEPRINTS,
} from "../sim/presets";
import { TECH_TREE, getRoomUpgradeSpec } from "../sim/techTree";
import type {
  Agent,
  AgentRole,
  Gender,
  PersonalityTraits,
  PowerGridState,
  ResourceType,
  Room,
  SubBasementFacilityType,
  TechId,
  TreasuryState,
} from "../sim/types";

interface InspectorPanelProps {
  agent: Agent | null;
  room: Room | null;
  allAgents: Agent[];
  allRooms: Room[];
  powerGrid: PowerGridState;
  completedTechIds: TechId[];
  treasuryCredits: number;
  treasury: TreasuryState;
  followSelected: boolean;
  onClose: () => void;
  onToggleFollow: () => void;
  onSelectAgent: (agentId: string) => void;
  onGiftAgent: (agentId: string, resource: ResourceType, quantity: number) => void;
  onUpdatePersonality: (
    agentId: string,
    updates: {
      name?: string;
      gender?: Gender;
      role?: AgentRole;
      bio?: string;
      traits?: PersonalityTraits;
    }
  ) => void;
  onStartRoomBuild: (roomId: string, facility?: SubBasementFacilityType) => void;
  onSponsorRoomBuild: (roomId: string) => void;
  onUpgradeRoom: (roomId: string) => { ok: boolean; reason?: string };
}

const ROLES: AgentRole[] = [
  "Merchant",
  "Office Worker",
  "Artisan",
  "Broker",
  "Civic Organizer",
  "Researcher",
  "Educator",
  "Landlord",
  "Freelancer",
  "Child",
];

const TRAIT_KEYS: Array<{ key: keyof PersonalityTraits; label: string }> = [
  { key: "ambition", label: "Ambition" },
  { key: "altruism", label: "Altruism" },
  { key: "sociability", label: "Sociability" },
  { key: "riskAppetite", label: "Risk Appetite" },
  { key: "conscientiousness", label: "Conscientiousness" },
];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  agent,
  room,
  allAgents,
  allRooms,
  powerGrid,
  completedTechIds,
  treasuryCredits,
  treasury,
  followSelected,
  onClose,
  onToggleFollow,
  onSelectAgent,
  onGiftAgent,
  onUpdatePersonality,
  onStartRoomBuild,
  onSponsorRoomBuild,
  onUpgradeRoom,
}) => {
  const [tab, setTab] = useState<"overview" | "personality" | "gift">("overview");
  const [giftResource, setGiftResource] = useState<ResourceType>("credits");
  const [giftQty, setGiftQty] = useState(50);
  const [upgradeNotice, setUpgradeNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [editName, setEditName] = useState("");
  const [editGender, setEditGender] = useState<Gender>("Female");
  const [editRole, setEditRole] = useState<AgentRole>("Office Worker");
  const [editBio, setEditBio] = useState("");
  const [editTraits, setEditTraits] = useState<PersonalityTraits>({
    ambition: 50,
    altruism: 50,
    sociability: 50,
    riskAppetite: 50,
    conscientiousness: 50,
  });
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (agent) {
      setEditName(agent.name);
      setEditGender(agent.gender);
      setEditRole(agent.role);
      setEditBio(agent.bio);
      setEditTraits({ ...agent.traits });
      setSavedNotice(false);
    }
  }, [agent?.id]);

  useEffect(() => {
    setUpgradeNotice(null);
  }, [room?.id, room?.upgradeLevel]);

  if (!agent && !room) return null;

  if (room && !agent) {
    const inside = allAgents.filter((a) => a.currentRoomId === room.id && a.elevatorId === null);
    const assigned = allAgents.filter(
      (a) => a.homeRoomId === room.id || a.workRoomId === room.id
    );

    const isSubBasementBuilt =
      room.developmentState === "operational" &&
      (room.kind === "micro_power" ||
        room.kind === "research_lab" ||
        room.kind === "data_center" ||
        room.kind === "school");

    const powerComponent = powerGrid.components.find((c) => c.componentId === room.id);
    const isThrottled = Boolean(powerComponent?.throttled);
    const availableKw = powerGrid.availableHeadroomKw;
    const shellPowerBlocked =
      room.developmentState === "raw_shell" &&
      room.kind !== "basement_plot" &&
      room.powerGenerationKw === 0 &&
      room.powerDrawKw > availableKw;

    const constructionTitle = room.construction?.targetFacility
      ? SUB_BASEMENT_BLUEPRINTS[room.construction.targetFacility].label
      : room.name;
    const constructionAccent = room.construction?.targetFacility
      ? SUB_BASEMENT_BLUEPRINTS[room.construction.targetFacility].accentColor
      : room.powerGenerationKw > 0
        ? "#F59E0B"
        : "#38BDF8";

    const upgradeSpec =
      room.developmentState === "operational"
        ? getRoomUpgradeSpec(room.kind, room.upgradeLevel)
        : null;
    const upgradeTechUnlocked = upgradeSpec
      ? completedTechIds.includes(upgradeSpec.requiredTech)
      : false;
    const upgradeTechName = upgradeSpec
      ? TECH_TREE.find((t) => t.id === upgradeSpec.requiredTech)?.name ?? upgradeSpec.requiredTech
      : "";
    const hasUpgradeFunds = upgradeSpec
      ? treasuryCredits >= upgradeSpec.creditsCost &&
        treasury.materials >= upgradeSpec.materialsCost &&
        treasury.energyCells >= upgradeSpec.energyCellsCost
      : false;
    const tierRoman = room.upgradeLevel === 1 ? "Mk I" : room.upgradeLevel === 2 ? "Mk II" : "Mk III";

    return (
      <div className="flex flex-col h-full bg-[#11161F]">
        <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-slate-800/80">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-100 truncate">
              {room.name}
              {room.developmentState === "operational" && (
                <span className="ml-1.5 text-[11px] font-mono font-normal text-amber-300">
                  {tierRoman}
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-400">
              {room.isRooftop ? "Roof Deck" : formatFloorShort(room.floor)} ·{" "}
              {room.developmentState === "raw_shell"
                ? "Undeveloped Shell"
                : room.developmentState === "under_construction"
                  ? "Under Construction"
                  : room.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close room inspector"
            className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Sub-Basement Open Vault Builder */}
          {room.kind === "basement_plot" && room.developmentState === "raw_shell" && (
            <div className="space-y-3 pb-4 border-b border-slate-800/80">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-100">
                  Sub-Basement Expansion Vault
                </h3>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  Free Grid: {Math.max(0, availableKw)} kW
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                The Building Council queues Sub-Basement builds as power headroom grows, or you can
                commission a facility now.
              </p>
              <div className="space-y-2">
                {(
                  [
                    ["micro_power", Zap],
                    ["research_lab", FlaskConical],
                    ["data_center", Server],
                    ["school", GraduationCap],
                  ] as const
                ).map(([type, Icon]) => {
                  const bp = SUB_BASEMENT_BLUEPRINTS[type];
                  const blocked = bp.powerGenerationKw === 0 && bp.powerDrawKw > availableKw;
                  return (
                    <button
                      key={type}
                      type="button"
                      disabled={blocked}
                      onClick={() => onStartRoomBuild(room.id, type)}
                      className={`w-full text-left p-3 bg-[#0D1117] border rounded-lg transition-colors ${
                        blocked
                          ? "border-slate-800/60 opacity-60 cursor-not-allowed"
                          : "border-slate-800 hover:bg-slate-800/70 hover:border-slate-600"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                          {blocked ? (
                            <Lock className="w-3.5 h-3.5 text-rose-400" />
                          ) : (
                            <Icon className="w-3.5 h-3.5" style={{ color: bp.accentColor }} />
                          )}
                          Build {bp.label}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-400">
                          {bp.powerGenerationKw > 0
                            ? `+${bp.powerGenerationKw} kW`
                            : `${bp.powerDrawKw} kW`}{" "}
                          · ₡{bp.creditsRequired} · {bp.materialsRequired} mat
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400 leading-relaxed">
                        {blocked
                          ? `Power Gate: Requires ${bp.powerDrawKw} kW free (${Math.max(0, availableKw)} kW available). Build power capacity first.`
                          : bp.benefitSummary}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Above-Ground Raw Shell Builder (F2-F8) */}
          {room.kind !== "basement_plot" && room.developmentState === "raw_shell" && (
            <div className="p-3.5 bg-[#0D1117] border border-slate-800 rounded-lg space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-100">
                  Blueprint · {room.name}
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {room.powerGenerationKw > 0
                    ? `+${room.powerGenerationKw} kW`
                    : `${room.powerDrawKw} kW draw`}
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">{room.subtitle}</p>
              <div className="grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums text-slate-300">
                <div>Cost: ₡{room.buildCreditsRequired} · {room.buildMaterialsRequired} mat</div>
                <div>
                  {room.housingBeds > 0
                    ? `Unlocks +${room.housingBeds} beds`
                    : `Capacity: ${room.capacity} citizens`}
                </div>
              </div>
              {shellPowerBlocked ? (
                <div className="flex items-start gap-2 p-2.5 bg-rose-950/30 border border-rose-900/50 rounded-md text-[11px] text-rose-300">
                  <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    Blocked by Power Grid: requires {room.powerDrawKw} kW free (
                    {Math.max(0, availableKw)} kW available). Complete the Micro-Power Unit or Grid
                    Expansion first.
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onStartRoomBuild(room.id)}
                  className="w-full py-2 px-3 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-md transition-colors"
                >
                  Commission Build
                </button>
              )}
            </div>
          )}

          {/* Active Construction Status (Any Floor B1-F8) */}
          {room.developmentState === "under_construction" && room.construction && (
            <div className="p-3.5 bg-[#0D1117] border border-slate-800 rounded-lg space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                  <Hammer className="w-3.5 h-3.5" />
                  Building {constructionTitle}
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-100">
                  {Math.round(room.construction.progress)}%
                </span>
              </div>
              <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: `${Math.round(room.construction.progress)}%`,
                    backgroundColor: constructionAccent,
                  }}
                />
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-400 font-mono tabular-nums">
                <div>
                  Credits: ₡{room.construction.creditsInvested}/{room.construction.creditsRequired}
                </div>
                <div>
                  Materials: {room.construction.materialsInvested}/
                  {room.construction.materialsRequired}
                </div>
              </div>
              <div className="text-[11px] text-slate-400">
                Proposed by <span className="text-slate-200">{room.construction.proposedBy}</span>{" "}
                on Day {room.construction.startedDay} · Crew on site:{" "}
                <span className="font-mono tabular-nums text-slate-200">{inside.length}</span>
              </div>
              <button
                type="button"
                onClick={() => onSponsorRoomBuild(room.id)}
                className="w-full py-2 px-3 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-md transition-colors"
              >
                Sponsor Construction (+28%)
              </button>
            </div>
          )}

          {/* Completed Sub-Basement Facility Summary */}
          {isSubBasementBuilt && (
            <div className="p-3 bg-[#0D1117] border border-slate-800 rounded-lg text-xs space-y-1">
              <div className="font-semibold text-slate-100">
                Active {SUB_BASEMENT_BLUEPRINTS[room.kind as SubBasementFacilityType].label} ({tierRoman})
              </div>
              <p className="text-slate-400 leading-relaxed">
                {SUB_BASEMENT_BLUEPRINTS[room.kind as SubBasementFacilityType].benefitSummary}
              </p>
              {room.kind === "data_center" && (
                <div className="text-[11px] text-sky-300 pt-0.5">
                  Autonomous 24/7 compute revenue routes 65% to Treasury and feeds RP into active
                  Tech Research (throttled to 22% during brownout).
                </div>
              )}
              {room.construction?.completedDay && (
                <div className="text-[11px] text-slate-500 font-mono tabular-nums pt-0.5">
                  Completed Day {room.construction.completedDay} · Proposed by{" "}
                  {room.construction.proposedBy}
                </div>
              )}
            </div>
          )}

          {/* Operational Rooftop Solar Summary */}
          {room.developmentState === "operational" && room.kind === "rooftop_solar" && (
            <div className="p-3 bg-[#0D1117] border border-slate-800 rounded-lg text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                <Sun className="w-3.5 h-3.5" />
                Operational Rooftop Photovoltaic Array ({tierRoman})
              </div>
              <p className="text-slate-400 leading-relaxed">
                Generates clean solar kW through daylight hours and recharges Tower Energy Cells
                during surplus.{" "}
                {completedTechIds.includes("solid_state_storage")
                  ? "Solid-State Storage retains 45% output overnight."
                  : "Research Solid-State Storage to retain 45% output at night."}
              </p>
            </div>
          )}

          {/* System Upgrade Module (Mk II / Mk III) */}
          {room.developmentState === "operational" && upgradeSpec && (
            <div className="p-3.5 bg-[#0D1117] border border-slate-800 rounded-lg space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-slate-100">
                  <Wrench className="w-3.5 h-3.5 text-amber-400" />
                  Upgrade to Mk {upgradeSpec.targetLevel === 2 ? "II" : "III"} · {upgradeSpec.label}
                </div>
                <span className="font-mono tabular-nums text-[11px] text-slate-400">
                  {tierRoman} → Mk {upgradeSpec.targetLevel === 2 ? "II" : "III"}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">{upgradeSpec.description}</p>

              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-slate-300">
                <span className={treasuryCredits >= upgradeSpec.creditsCost ? "text-slate-200" : "text-rose-400"}>
                  ₡{upgradeSpec.creditsCost}
                </span>
                <span className={treasury.materials >= upgradeSpec.materialsCost ? "text-slate-200" : "text-rose-400"}>
                  {upgradeSpec.materialsCost} mat
                </span>
                {upgradeSpec.energyCellsCost > 0 && (
                  <span
                    className={
                      treasury.energyCells >= upgradeSpec.energyCellsCost
                        ? "text-slate-200"
                        : "text-rose-400"
                    }
                  >
                    {upgradeSpec.energyCellsCost} cells
                  </span>
                )}
              </div>

              <div className="text-[11px]">
                {upgradeTechUnlocked ? (
                  <span className="text-emerald-400">Tech unlocked: {upgradeTechName}</span>
                ) : (
                  <span className="text-amber-300 flex items-center gap-1">
                    <Lock className="w-3 h-3" />
                    Requires Research: {upgradeTechName}
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={!upgradeTechUnlocked || !hasUpgradeFunds}
                onClick={() => {
                  const res = onUpgradeRoom(room.id);
                  setUpgradeNotice({
                    ok: res.ok,
                    text: res.ok
                      ? `Upgraded to Mk ${upgradeSpec.targetLevel === 2 ? "II" : "III"}`
                      : res.reason ?? "Unable to upgrade",
                  });
                }}
                className="w-full py-2 px-3 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed rounded-md transition-colors"
              >
                {upgradeTechUnlocked
                  ? hasUpgradeFunds
                    ? `Install ${upgradeSpec.label}`
                    : "Insufficient Treasury Resources"
                  : "Locked by Technology"}
              </button>

              {upgradeNotice && (
                <div
                  className={`text-[11px] ${upgradeNotice.ok ? "text-emerald-400" : "text-rose-400"}`}
                >
                  {upgradeNotice.text}
                </div>
              )}
            </div>
          )}

          {/* Operational Room Metrics */}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 bg-[#0D1117] border border-slate-800/80 rounded-lg">
              <div className="text-slate-400">
                {room.powerGenerationKw > 0 ? "Power Output" : "Power Load"}
              </div>
              <div
                className={`mt-1 text-base font-mono tabular-nums font-semibold ${
                  isThrottled
                    ? "text-rose-400"
                    : room.powerGenerationKw > 0
                      ? "text-amber-300"
                      : "text-slate-100"
                }`}
              >
                {room.developmentState === "raw_shell"
                  ? "0 kW (Shell)"
                  : room.developmentState === "under_construction"
                    ? "2 kW (Site)"
                    : room.powerGenerationKw > 0
                      ? `+${powerComponent?.generationKw ?? room.powerGenerationKw} kW`
                      : `${room.powerDrawKw} kW`}
              </div>
              {isThrottled && (
                <div className="text-[11px] text-rose-400 mt-0.5">Throttled · Brownout</div>
              )}
            </div>
            <div className="p-3 bg-[#0D1117] border border-slate-800/80 rounded-lg">
              <div className="text-slate-400">
                {room.housingBeds > 0 ? "Housing Beds" : "Occupancy"}
              </div>
              <div className="mt-1 text-base font-mono tabular-nums font-semibold text-slate-100">
                {room.housingBeds > 0
                  ? `${room.housingBeds} beds`
                  : `${inside.length} / ${room.capacity}`}
              </div>
            </div>
            {room.developmentState === "operational" &&
              (room.kind === "shop" ||
                room.kind === "office" ||
                room.kind === "research_lab" ||
                room.kind === "data_center") && (
                <>
                  <div className="p-3 bg-[#0D1117] border border-slate-800/80 rounded-lg">
                    <div className="text-slate-400">Inventory Stock</div>
                    <div className="mt-1 text-base font-mono tabular-nums font-semibold text-slate-100">
                      {room.stock} {room.sells ? RESOURCE_LABELS[room.sells] : "units"}
                    </div>
                  </div>
                  <div className="p-3 bg-[#0D1117] border border-slate-800/80 rounded-lg">
                    <div className="text-slate-400">Output Today</div>
                    <div className="mt-1 text-base font-mono tabular-nums font-semibold text-emerald-400">
                      ₡{Math.round(room.revenueToday)}
                    </div>
                  </div>
                </>
              )}
          </div>

          <div>
            <h3 className="text-xs font-semibold text-slate-200 mb-2">
              Currently Inside ({inside.length})
            </h3>
            {inside.length === 0 ? (
              <p className="text-xs text-slate-500">Room is currently empty.</p>
            ) : (
              <div className="divide-y divide-slate-800/60 border-t border-b border-slate-800/60">
                {inside.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onSelectAgent(a.id)}
                    className="w-full flex items-center justify-between py-2 text-left hover:bg-slate-800/30 px-1.5 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-100 truncate">
                        {a.name}{" "}
                        <span className="text-slate-500 font-normal">· {a.gender}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {a.role} · {a.state === "sleeping" ? "Sleeping (zZz)" : a.state.replace("_", " ")}
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-amber-300 shrink-0">
                      ₡{Math.round(a.credits)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <h3 className="text-xs font-semibold text-slate-200 mb-2">
              Assigned Tenants & Staff ({assigned.length})
            </h3>
            <div className="divide-y divide-slate-800/60 border-t border-b border-slate-800/60 max-h-52 overflow-y-auto">
              {assigned.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onSelectAgent(a.id)}
                  className="w-full flex items-center justify-between py-2 text-left hover:bg-slate-800/30 px-1.5 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-200 truncate">{a.name}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {a.homeRoomId === room.id ? "Resident" : "Staff"} · {a.role}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {formatFloorShort(a.floor)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!agent) return null;

  const homeRoom = allRooms.find((r) => r.id === agent.homeRoomId);
  const workRoom = allRooms.find((r) => r.id === agent.workRoomId);
  const currentRoom = allRooms.find((r) => r.id === agent.currentRoomId);

  const partner = agent.partnerId
    ? allAgents.find((a) => a.id === agent.partnerId) ?? null
    : null;
  const parents = agent.parentIds
    .map((pid) => allAgents.find((a) => a.id === pid))
    .filter((a): a is Agent => Boolean(a));
  const children = agent.childrenIds
    .map((cid) => allAgents.find((a) => a.id === cid))
    .filter((a): a is Agent => Boolean(a));

  const acquaintances = Object.entries(agent.relationships)
    .filter(
      ([id, score]) =>
        score >= 20 &&
        id !== agent.partnerId &&
        !agent.parentIds.includes(id) &&
        !agent.childrenIds.includes(id)
    )
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([id, score]) => ({
      other: allAgents.find((a) => a.id === id),
      score,
    }))
    .filter((item): item is { other: Agent; score: number } => Boolean(item.other));

  const handleSavePersonality = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdatePersonality(agent.id, {
      name: editName,
      gender: editGender,
      role: editRole,
      bio: editBio,
      traits: editTraits,
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleSendDirectGift = (e: React.FormEvent) => {
    e.preventDefault();
    onGiftAgent(agent.id, giftResource, giftQty);
  };

  const growthPct = Math.min(100, Math.round((agent.ageDays / 13) * 100));

  return (
    <div className="flex flex-col h-full bg-[#11161F]">
      {/* Header */}
      <div className="flex items-start justify-between gap-2 px-4 py-3 border-b border-slate-800/80">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-8 h-8 rounded-md flex items-center justify-center text-xs font-bold text-slate-950 shrink-0"
            style={{ backgroundColor: agent.coatColor }}
          >
            {agent.name
              .split(" ")
              .map((p) => p[0])
              .slice(0, 2)
              .join("")}
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-100 truncate">{agent.name}</h2>
            <p className="text-xs text-slate-400 truncate">
              {agent.gender} ·{" "}
              {agent.lifeStage === "adult" ? agent.role : `${agent.lifeStage} (growing)`}
              {agent.isFounder ? " · Founder" : ""} · {agent.socialClass}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleFollow}
            title="Follow resident in building"
            className={`p-1.5 rounded-md transition-colors ${
              followSelected
                ? "bg-amber-500/20 text-amber-300"
                : "text-slate-400 hover:text-white hover:bg-slate-800"
            }`}
          >
            <Crosshair className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close resident inspector"
            className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="px-4 py-2 border-b border-slate-800/80">
        <div className="flex items-center gap-1 p-1 bg-[#0D1117] rounded-lg">
          <button
            type="button"
            onClick={() => setTab("overview")}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === "overview"
                ? "bg-slate-800 text-slate-100"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Profile
          </button>
          <button
            type="button"
            onClick={() => setTab("gift")}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === "gift"
                ? "bg-slate-800 text-slate-100"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Direct Gift
          </button>
          <button
            type="button"
            onClick={() => setTab("personality")}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === "personality"
                ? "bg-slate-800 text-slate-100"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Personality
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
        {tab === "overview" && (
          <div className="space-y-5">
            {agent.luminary && (
              <div className="p-3 bg-[#0D1117] border border-slate-800 rounded-lg space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="flex items-center gap-1.5 font-semibold"
                    style={{ color: agent.luminary.auraColor }}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    ★ {agent.luminary.title}
                  </span>
                  <span
                    className={`text-[11px] font-mono uppercase ${
                      agent.luminary.alignment === "beneficial"
                        ? "text-emerald-400"
                        : agent.luminary.alignment === "volatile"
                          ? "text-amber-300"
                          : "text-rose-400"
                    }`}
                  >
                    {agent.luminary.alignment}
                  </span>
                </div>
                <p className="text-slate-300 leading-relaxed">{agent.luminary.impactSummary}</p>
                <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                  Once-in-a-Generation Luminary · Arrived Day {agent.luminary.arrivedDay}
                </div>
              </div>
            )}

            {agent.bio && (
              <p className="text-xs text-slate-300 leading-relaxed pb-3 border-b border-slate-800/70">
                “{agent.bio}”
              </p>
            )}

            {/* Growth & Education Progress for little residents */}
            {agent.lifeStage !== "adult" && (
              <div className="p-3 bg-[#0D1117] border border-slate-800/80 rounded-lg space-y-2.5 text-xs">
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-slate-300 capitalize">
                      Growth ({agent.lifeStage} · Day {agent.ageDays.toFixed(1)})
                    </span>
                    <span className="font-mono tabular-nums text-pink-300">{growthPct}%</span>
                  </div>
                  <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-pink-400 transition-all duration-300"
                      style={{ width: `${growthPct}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-slate-400">School Education</span>
                    <span className="font-mono tabular-nums text-orange-300">
                      {Math.round(agent.educationLevel)}%
                    </span>
                  </div>
                  <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-orange-400 transition-all duration-300"
                      style={{ width: `${Math.round(agent.educationLevel)}%` }}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Key Financials */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-[#0D1117] border border-slate-800/80 rounded-lg">
                <div className="text-slate-400">Credits</div>
                <div className="mt-1 text-base font-mono tabular-nums font-semibold text-amber-300">
                  ₡{Math.round(agent.credits)}
                </div>
              </div>
              <div className="p-3 bg-[#0D1117] border border-slate-800/80 rounded-lg">
                <div className="text-slate-400">Net Worth</div>
                <div className="mt-1 text-base font-mono tabular-nums font-semibold text-slate-100">
                  ₡{Math.round(agent.netWorth)}
                </div>
              </div>
            </div>

            {/* Location & Assignments */}
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between gap-2 py-1 border-b border-slate-800/60">
                <span className="text-slate-400">Status</span>
                <span className="text-slate-200 text-right capitalize">
                  {agent.state === "sleeping" ? "Sleeping (zZz)" : agent.state.replace("_", " ")}
                </span>
              </div>
              <div className="flex justify-between gap-2 py-1 border-b border-slate-800/60">
                <span className="text-slate-400">Current Location</span>
                <span className="text-slate-200 text-right truncate">
                  {formatFloorShort(agent.floor)} · {currentRoom?.name ?? "In Transit"}
                </span>
              </div>
              <div className="flex justify-between gap-2 py-1 border-b border-slate-800/60">
                <span className="text-slate-400">Residence</span>
                <span className="text-slate-200 text-right truncate">
                  {formatFloorShort(homeRoom?.floor ?? 6)} · {homeRoom?.name ?? "Assigned"}
                </span>
              </div>
              <div className="flex justify-between gap-2 py-1 border-b border-slate-800/60">
                <span className="text-slate-400">
                  {agent.lifeStage === "adult" ? "Workplace" : "Faction"}
                </span>
                <span className="text-slate-200 text-right truncate">
                  {agent.lifeStage === "adult"
                    ? `${formatFloorShort(workRoom?.floor ?? 1)} · ${workRoom?.name ?? "Assigned"}`
                    : agent.faction}
                </span>
              </div>
              <div className="flex justify-between gap-2 py-1 border-b border-slate-800/60">
                <span className="text-slate-400">Civic Standing</span>
                <span className="text-right truncate">
                  {agent.councilRole ? (
                    <span className="text-amber-300 font-medium">{agent.councilRole}</span>
                  ) : (
                    <span className="text-slate-300">{agent.faction}</span>
                  )}
                  <span className="text-slate-500 font-mono tabular-nums">
                    {" "}
                    · {Math.round(agent.civicContribution ?? 0)} pts
                  </span>
                </span>
              </div>
            </div>

            {/* Relationships & Family */}
            <div className="space-y-2 text-xs">
              <h3 className="font-semibold text-slate-200 flex items-center gap-1.5">
                <Heart className="w-3.5 h-3.5 text-pink-400" />
                Relationships & Family
              </h3>
              {!partner && parents.length === 0 && children.length === 0 && acquaintances.length === 0 ? (
                <p className="text-slate-500">Building relationships across the tower...</p>
              ) : (
                <div className="divide-y divide-slate-800/60 border-t border-b border-slate-800/60">
                  {partner && (
                    <button
                      type="button"
                      onClick={() => onSelectAgent(partner.id)}
                      className="w-full py-1.5 flex items-center justify-between hover:bg-slate-800/30 px-1 text-left"
                    >
                      <span className="text-slate-200 truncate">
                        {partner.name}{" "}
                        <span className="text-pink-400">· Partner</span>
                      </span>
                      <span className="font-mono tabular-nums text-slate-400">
                        {agent.relationships[partner.id] ?? 85}%
                      </span>
                    </button>
                  )}
                  {parents.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onSelectAgent(p.id)}
                      className="w-full py-1.5 flex items-center justify-between hover:bg-slate-800/30 px-1 text-left"
                    >
                      <span className="text-slate-200 truncate">
                        {p.name} <span className="text-slate-500">· Parent</span>
                      </span>
                      <span className="font-mono tabular-nums text-slate-400">
                        {formatFloorShort(p.floor)}
                      </span>
                    </button>
                  ))}
                  {children.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onSelectAgent(c.id)}
                      className="w-full py-1.5 flex items-center justify-between hover:bg-slate-800/30 px-1 text-left"
                    >
                      <span className="text-slate-200 truncate">
                        {c.name}{" "}
                        <span className="text-amber-300/90 capitalize">· {c.lifeStage}</span>
                      </span>
                      <span className="font-mono tabular-nums text-slate-400">
                        {formatFloorShort(c.floor)}
                      </span>
                    </button>
                  ))}
                  {acquaintances.map(({ other, score }) => (
                    <button
                      key={other.id}
                      type="button"
                      onClick={() => onSelectAgent(other.id)}
                      className="w-full py-1.5 flex items-center justify-between hover:bg-slate-800/30 px-1 text-left"
                    >
                      <span className="text-slate-300 truncate">
                        {other.name}{" "}
                        <span className="text-slate-500">
                          · {score >= 50 ? "Close Friend" : "Neighbor"}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-slate-400">{score}%</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Vitals */}
            <div className="space-y-2.5 text-xs">
              {[
                { label: "Morale", val: agent.morale, bar: "bg-emerald-500" },
                { label: "Satiety", val: agent.hunger, bar: "bg-amber-500" },
                { label: "Rest", val: agent.rest, bar: "bg-sky-500" },
              ].map((v) => (
                <div key={v.label}>
                  <div className="flex justify-between mb-1">
                    <span className="text-slate-400">{v.label}</span>
                    <span className="font-mono tabular-nums text-slate-200">
                      {Math.round(v.val)}%
                    </span>
                  </div>
                  <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${v.bar} transition-all duration-200`}
                      style={{ width: `${Math.round(v.val)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Inventory */}
            <div>
              <h3 className="text-xs font-semibold text-slate-200 mb-2">Inventory</h3>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {(["provisions", "materials", "energy", "luxuries"] as const).map((k) => (
                  <div
                    key={k}
                    className="flex items-center justify-between px-2.5 py-2 bg-[#0D1117] border border-slate-800/80 rounded-md"
                  >
                    <span className="text-slate-400">{RESOURCE_LABELS[k]}</span>
                    <span className="font-mono tabular-nums font-medium text-slate-100">
                      {agent.inventory[k]}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Recent Ledger */}
            <div>
              <h3 className="text-xs font-semibold text-slate-200 mb-2">Recent Transactions</h3>
              {agent.recentTrades.length === 0 ? (
                <p className="text-xs text-slate-500">No recorded trades yet.</p>
              ) : (
                <div className="divide-y divide-slate-800/60 border-t border-slate-800/60">
                  {agent.recentTrades.slice(0, 8).map((tr) => (
                    <div key={tr.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="text-slate-200 truncate capitalize">
                          {tr.action} {tr.quantity} {RESOURCE_LABELS[tr.resource]}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {tr.counterparty} · D{tr.day} {tr.timeLabel}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-slate-300 shrink-0">
                        ₡{tr.totalCredits}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "gift" && (
          <form onSubmit={handleSendDirectGift} className="space-y-4">
            <p className="text-xs text-slate-400 leading-relaxed">
              Send credits or physical resources straight to{" "}
              <span className="text-slate-100 font-medium">{agent.name}</span>. High-altruism
              residents may share part of your gift with partners or neighbors.
            </p>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Resource Type
              </label>
              <select
                value={giftResource}
                onChange={(e) => {
                  const val = e.target.value as ResourceType;
                  setGiftResource(val);
                  setGiftQty(val === "credits" ? 50 : 6);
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
              <div className="flex justify-between text-xs mb-1.5">
                <label className="font-medium text-slate-300">Quantity</label>
                <span className="font-mono tabular-nums text-amber-300">
                  {giftResource === "credits" ? `₡${giftQty}` : `${giftQty} units`}
                </span>
              </div>
              <input
                type="range"
                min={giftResource === "credits" ? 10 : 1}
                max={giftResource === "credits" ? 500 : 30}
                step={giftResource === "credits" ? 10 : 1}
                value={giftQty}
                onChange={(e) => setGiftQty(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>

            <button
              type="submit"
              className="w-full flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-md transition-colors"
            >
              <Gift className="w-4 h-4" />
              Gift Resident
            </button>
          </form>
        )}

        {tab === "personality" && (
          <form onSubmit={handleSavePersonality} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Quick Archetype Presets
              </label>
              <div className="grid grid-cols-1 gap-1.5">
                {PERSONALITY_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setEditTraits({ ...preset.traits });
                      setEditRole(preset.defaultRole);
                      setEditBio(preset.sampleBio);
                    }}
                    className="text-left px-2.5 py-2 bg-[#0D1117] hover:bg-slate-800/70 border border-slate-800 rounded-md transition-colors"
                  >
                    <div className="text-xs font-medium text-slate-100">{preset.label}</div>
                    <div className="text-[11px] text-slate-400">{preset.description}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Name</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-[#0D1117] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Gender</label>
                <select
                  value={editGender}
                  onChange={(e) => setEditGender(e.target.value as Gender)}
                  className="w-full px-2.5 py-1.5 text-xs bg-[#0D1117] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-amber-500"
                >
                  {GENDERS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Role</label>
              <select
                value={editRole}
                onChange={(e) => setEditRole(e.target.value as AgentRole)}
                className="w-full px-2.5 py-1.5 text-xs bg-[#0D1117] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-amber-500"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Custom Persona Directive (guides AI chat)
              </label>
              <textarea
                rows={2}
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
                placeholder="e.g. Champions building a sub-basement Research Lab."
                className="w-full px-2.5 py-1.5 text-xs bg-[#0D1117] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-amber-500 resize-none"
              />
            </div>

            <div className="space-y-3 pt-1">
              {TRAIT_KEYS.map(({ key, label }) => (
                <div key={key}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-300">{label}</span>
                    <span className="font-mono tabular-nums text-slate-200">{editTraits[key]}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={editTraits[key]}
                    onChange={(e) =>
                      setEditTraits((prev) => ({ ...prev, [key]: Number(e.target.value) }))
                    }
                    className="w-full accent-amber-500"
                  />
                </div>
              ))}
            </div>

            <button
              type="submit"
              className="w-full flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-md transition-colors"
            >
              {savedNotice ? <Check className="w-4 h-4" /> : <Sliders className="w-4 h-4" />}
              {savedNotice ? "Personality Updated" : "Save Personality"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
