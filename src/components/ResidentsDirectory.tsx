import React, { useMemo, useState } from "react";
import { Search, UserPlus, ArrowUpDown, Crosshair } from "lucide-react";
import { formatFloorShort } from "../sim/buildingLayout";
import { GENDERS, PERSONALITY_PRESETS } from "../sim/presets";
import type { Agent, AgentRole, Gender, PersonalityTraits } from "../sim/types";
import { MAX_POPULATION } from "../sim/types";

interface ResidentsDirectoryProps {
  agents: Agent[];
  housingCapacity: number;
  autoGrow: boolean;
  onToggleAutoGrow: () => void;
  onSelectAgent: (agentId: string, jumpToBuilding?: boolean) => void;
  onSpawnAgents: (
    count: number,
    options?: {
      name?: string;
      gender?: Gender;
      role?: AgentRole;
      bio?: string;
      traits?: PersonalityTraits;
    }
  ) => void;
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

type SortField = "netWorth" | "credits" | "morale" | "name" | "floor";

export const ResidentsDirectory: React.FC<ResidentsDirectoryProps> = ({
  agents,
  housingCapacity,
  autoGrow,
  onToggleAutoGrow,
  onSelectAgent,
  onSpawnAgents,
}) => {
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<SortField>("netWorth");
  const [sortDesc, setSortDesc] = useState(true);
  const [showCreator, setShowCreator] = useState(false);

  const [newName, setNewName] = useState("");
  const [newGender, setNewGender] = useState<Gender>("Female");
  const [newRole, setNewRole] = useState<AgentRole>("Merchant");
  const [newBio, setNewBio] = useState("");
  const [newTraits, setNewTraits] = useState<PersonalityTraits>({
    ambition: 65,
    altruism: 55,
    sociability: 70,
    riskAppetite: 50,
    conscientiousness: 75,
  });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = agents.filter((a) => {
      if (roleFilter !== "all" && a.role !== roleFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.gender.toLowerCase().includes(q) ||
        a.lifeStage.toLowerCase().includes(q) ||
        a.role.toLowerCase().includes(q) ||
        a.faction.toLowerCase().includes(q) ||
        a.socialClass.toLowerCase().includes(q) ||
        (a.luminary &&
          (q === "luminary" || a.luminary.title.toLowerCase().includes(q)))
      );
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === "name") cmp = a.name.localeCompare(b.name);
      else cmp = a[sortBy] - b[sortBy];
      return sortDesc ? -cmp : cmp;
    });
    return list;
  }, [agents, query, roleFilter, sortBy, sortDesc]);

  const coupleCount = useMemo(
    () => Math.floor(agents.filter((a) => Boolean(a.partnerId)).length / 2),
    [agents]
  );
  const childCount = useMemo(
    () => agents.filter((a) => a.lifeStage !== "adult").length,
    [agents]
  );
  const sleepingCount = useMemo(
    () => agents.filter((a) => a.state === "sleeping").length,
    [agents]
  );
  const luminaryCount = useMemo(
    () => agents.filter((a) => Boolean(a.luminary)).length,
    [agents]
  );

  const toggleSort = (field: SortField) => {
    if (sortBy === field) setSortDesc((d) => !d);
    else {
      setSortBy(field);
      setSortDesc(field !== "name");
    }
  };

  const remainingSlots = MAX_POPULATION - agents.length;

  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (remainingSlots <= 0) return;
    onSpawnAgents(1, {
      name: newName || undefined,
      gender: newGender,
      role: newRole,
      bio: newBio,
      traits: newTraits,
    });
    setNewName("");
    setNewBio("");
    setShowCreator(false);
  };

  return (
    <div className="max-w-7xl mx-auto px-6 py-6 space-y-6">
      {/* Header & Population Capacity Strip */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-slate-800/80">
        <div>
          <h1 className="text-2xl font-display font-semibold text-slate-100">
            Resident Directory
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            <span className="font-mono tabular-nums text-slate-200">
              {agents.length} / {housingCapacity}
            </span>{" "}
            beds (cap <span className="font-mono tabular-nums">{MAX_POPULATION}</span>) ·{" "}
            <span className="font-mono tabular-nums text-slate-200">{coupleCount}</span> couples ·{" "}
            <span className="font-mono tabular-nums text-slate-200">{childCount}</span> growing
            children · <span className="font-mono tabular-nums text-sky-300">{sleepingCount}</span>{" "}
            resting (zZz)
            {luminaryCount > 0 && (
              <>
                {" "}
                · <span className="font-mono tabular-nums text-amber-300">★ {luminaryCount}</span>{" "}
                {luminaryCount === 1 ? "Luminary" : "Luminaries"}
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onToggleAutoGrow}
            className="px-3 py-2 text-xs font-medium text-slate-300 bg-[#151B23] border border-slate-800 hover:border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            Organic Growth: {autoGrow ? "On" : "Off"}
          </button>
          <button
            type="button"
            disabled={remainingSlots <= 0}
            onClick={() => onSpawnAgents(10)}
            className="px-3 py-2 text-xs font-medium text-slate-200 bg-[#151B23] border border-slate-800 hover:border-slate-600 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            Add 10 Residents
          </button>
          <button
            type="button"
            disabled={remainingSlots <= 0}
            onClick={() => onSpawnAgents(25)}
            className="px-3 py-2 text-xs font-medium text-slate-200 bg-[#151B23] border border-slate-800 hover:border-slate-600 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            Add 25 Residents
          </button>
          <button
            type="button"
            disabled={remainingSlots <= 0}
            onClick={() => setShowCreator((s) => !s)}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Custom Resident
          </button>
        </div>
      </div>

      {/* Custom Resident Creator Panel */}
      {showCreator && (
        <form
          onSubmit={handleCreateCustom}
          className="p-5 bg-[#151B23] border border-slate-800 rounded-lg space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-100">
              Create Custom Resident ({remainingSlots} slots open)
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {PERSONALITY_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setNewRole(p.defaultRole);
                    setNewTraits({ ...p.traits });
                    setNewBio(p.sampleBio);
                  }}
                  className="px-2.5 py-1 text-xs text-slate-300 bg-[#0D1117] hover:bg-slate-800 border border-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Name (optional)
              </label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Auto-generated if blank"
                className="w-full px-3 py-2 text-xs bg-[#0D1117] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Gender</label>
              <select
                value={newGender}
                onChange={(e) => setNewGender(e.target.value as Gender)}
                className="w-full px-3 py-2 text-xs bg-[#0D1117] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-amber-500"
              >
                {GENDERS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Role</label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as AgentRole)}
                className="w-full px-3 py-2 text-xs bg-[#0D1117] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-amber-500"
              >
                {ROLES.filter((r) => r !== "Child").map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Persona Directive
              </label>
              <input
                type="text"
                value={newBio}
                onChange={(e) => setNewBio(e.target.value)}
                placeholder="e.g. Organizes Sub-Basement lab research"
                className="w-full px-3 py-2 text-xs bg-[#0D1117] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            {(
              [
                ["ambition", "Ambition"],
                ["altruism", "Altruism"],
                ["sociability", "Sociability"],
                ["riskAppetite", "Risk Appetite"],
                ["conscientiousness", "Conscientiousness"],
              ] as const
            ).map(([k, label]) => (
              <div key={k}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-400">{label}</span>
                  <span className="font-mono tabular-nums text-slate-200">{newTraits[k]}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={newTraits[k]}
                  onChange={(e) =>
                    setNewTraits((prev) => ({ ...prev, [k]: Number(e.target.value) }))
                  }
                  className="w-full accent-amber-500"
                />
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreator(false)}
              className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-md transition-colors"
            >
              Add Resident
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter Row */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, gender, stage, role, or faction..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#151B23] border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
          />
        </div>

        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-[#151B23] border border-slate-800 rounded-md text-slate-200 focus:outline-none focus:border-amber-500"
        >
          <option value="all">All Roles ({agents.length})</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {r} ({agents.filter((a) => a.role === r).length})
            </option>
          ))}
        </select>
      </div>

      {/* High-Density Data Table */}
      <div className="border border-slate-800/80 rounded-lg overflow-hidden bg-[#11161F]">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] font-medium text-slate-400 bg-[#151B23]">
                <th className="py-2.5 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort("name")}
                    className="inline-flex items-center gap-1 hover:text-slate-100"
                  >
                    Resident <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3">Gender & Stage</th>
                <th className="py-2.5 px-3">Role & Status</th>
                <th className="py-2.5 px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("floor")}
                    className="inline-flex items-center gap-1 hover:text-slate-100"
                  >
                    Floor <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort("credits")}
                    className="inline-flex items-center gap-1 hover:text-slate-100"
                  >
                    Credits <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort("netWorth")}
                    className="inline-flex items-center gap-1 hover:text-slate-100"
                  >
                    Net Worth <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort("morale")}
                    className="inline-flex items-center gap-1 hover:text-slate-100"
                  >
                    Morale <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-xs">
              {filtered.map((a) => (
                <tr key={a.id} className="hover:bg-slate-800/30 transition-colors">
                  <td className="py-2.5 px-4 font-medium text-slate-100 whitespace-nowrap">
                    {a.luminary && (
                      <span
                        className="mr-1.5"
                        style={{ color: a.luminary.auraColor }}
                        title={a.luminary.impactSummary}
                      >
                        ★
                      </span>
                    )}
                    {a.name}
                    {a.partnerId && (
                      <span className="ml-1.5 text-pink-400" title="Partnered">
                        ♥
                      </span>
                    )}
                    {a.luminary && (
                      <span
                        className="ml-1.5 text-[11px] font-normal"
                        style={{ color: a.luminary.auraColor }}
                      >
                        · {a.luminary.title}
                      </span>
                    )}
                    {a.councilRole && (
                      <span className="ml-1.5 text-[11px] font-normal text-amber-300">
                        · {a.councilRole}
                      </span>
                    )}
                    {a.isFounder && !a.councilRole && !a.luminary && (
                      <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                        · Founder
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap capitalize">
                    {a.gender} <span className="text-slate-500">· {a.lifeStage}</span>
                  </td>
                  <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
                    {a.role}{" "}
                    <span className={a.state === "sleeping" ? "text-sky-300" : "text-slate-500"}>
                      · {a.state === "sleeping" ? "zZz" : a.state.replace("_", " ")}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-slate-400">
                    {formatFloorShort(a.floor)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-300">
                    ₡{Math.round(a.credits)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-100">
                    ₡{Math.round(a.netWorth)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    <span
                      className={
                        a.morale >= 65
                          ? "text-emerald-400"
                          : a.morale >= 40
                            ? "text-amber-300"
                            : "text-rose-400"
                      }
                    >
                      {Math.round(a.morale)}%
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onSelectAgent(a.id, true)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-amber-400 hover:text-amber-300 transition-colors"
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
      </div>
    </div>
  );
};
