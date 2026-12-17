import type {
  AgentRole,
  Gender,
  LuminaryAlignment,
  LuminaryArchetypeId,
  PersonalityTraits,
  RoomKind,
  TechBranch,
  TechId,
} from "./types";

export interface TechNodeDefinition {
  id: TechId;
  name: string;
  branch: TechBranch;
  tier: 1 | 2 | 3;
  prerequisites: TechId[];
  rpRequired: number;
  creditsCost: number;
  materialsCost: number;
  summary: string;
  effectBullets: string[];
  stages: [string, string, string, string];
  unlocksUpgradesFor: RoomKind[];
}

export const TECH_BRANCH_META: Record<
  TechBranch,
  { label: string; accent: string; description: string }
> = {
  energy: {
    label: "Energy & Grid",
    accent: "#F59E0B",
    description: "Solar photovoltaics, cell storage, and supercritical turbines.",
  },
  compute: {
    label: "Compute & Automation",
    accent: "#38BDF8",
    description: "Rack thermal cooling, freight optimization, and photonic clusters.",
  },
  architecture: {
    label: "Materials & Architecture",
    accent: "#10B981",
    description: "Modular prefabrication, dense housing, and closed-loop farms.",
  },
  society: {
    label: "Civic & Society",
    accent: "#A78BFA",
    description: "Applied schooling, transparent fiscal ledgers, and fellowships.",
  },
};

export const TECH_TREE: TechNodeDefinition[] = [
  // ENERGY & GRID BRANCH
  {
    id: "high_efficiency_pv",
    name: "Perovskite Rooftop Solar",
    branch: "energy",
    tier: 1,
    prerequisites: [],
    rpRequired: 55,
    creditsCost: 140,
    materialsCost: 4,
    summary: "Tandem solar cells boost rooftop photovoltaic yield and lower installation drag.",
    effectBullets: [
      "+35% Rooftop Solar kW generation across all operational arrays",
      "Unlocks Mk II upgrades for Rooftop Solar Arrays (+15 kW each)",
    ],
    stages: [
      "Tandem cell spectral modeling",
      "Weatherproof laminate bench test",
      "Inverter MPPT load sweep",
      "Rooftop array rollout",
    ],
    unlocksUpgradesFor: ["rooftop_solar"],
  },
  {
    id: "solid_state_storage",
    name: "Solid-State Cell Bank",
    branch: "energy",
    tier: 2,
    prerequisites: ["high_efficiency_pv"],
    rpRequired: 105,
    creditsCost: 220,
    materialsCost: 6,
    summary: "High-density grid capacitors retain solar charge after dark and boost Energy Cells.",
    effectBullets: [
      "Rooftop Solar retains 70% output overnight via battery buffering",
      "Energy Cell Bank yields 3.5 kW/cell (up from 2.5 kW) at 35% slower drain",
      "Unlocks Mk II upgrade for F4 Grid & Micro-Turbine (+20 kW)",
    ],
    stages: [
      "Ceramic electrolyte synthesis",
      "Thermal runaway containment trials",
      "Night-cycle discharge telemetry",
      "Tower bus capacitor tie-in",
    ],
    unlocksUpgradesFor: ["rooftop_solar", "office"],
  },
  {
    id: "cogeneration_turbine",
    name: "Supercritical Micro-Turbines",
    branch: "energy",
    tier: 3,
    prerequisites: ["solid_state_storage"],
    rpRequired: 175,
    creditsCost: 340,
    materialsCost: 10,
    summary: "Closed-loop supercritical CO2 rotors dramatically expand base-load kW generation.",
    effectBullets: [
      "+20% base output on all Micro-Power Units & Turbines",
      "Unlocks Mk II/III upgrades for B1 Micro-Power Units (+30 kW per tier)",
    ],
    stages: [
      "Turbomachinery blade CFD",
      "High-pressure heat exchanger test",
      "Acoustic & vibration damping",
      "Basement core retrofit",
    ],
    unlocksUpgradesFor: ["micro_power", "office"],
  },

  // COMPUTE & AUTOMATION BRANCH
  {
    id: "liquid_rack_cooling",
    name: "Immersion Rack Cooling",
    branch: "compute",
    tier: 1,
    prerequisites: [],
    rpRequired: 65,
    creditsCost: 160,
    materialsCost: 5,
    summary: "Dielectric fluid baths slash Data Center thermal overhead and lift compute output.",
    effectBullets: [
      "-25% Data Center kW draw (45 kW -> 34 kW)",
      "+25% Data Center treasury compute revenue & research assist",
      "Unlocks Mk II upgrade for Data Centers",
    ],
    stages: [
      "Dielectric fluid heat-transfer trials",
      "Submerged blade chassis prototype",
      "Closed-loop radiator cycling",
      "B1 Data Center rack migration",
    ],
    unlocksUpgradesFor: ["data_center"],
  },
  {
    id: "algorithmic_logistics",
    name: "Algorithmic Dispatch & Trade",
    branch: "compute",
    tier: 2,
    prerequisites: ["liquid_rack_cooling"],
    rpRequired: 120,
    creditsCost: 240,
    materialsCost: 7,
    summary: "Predictive dispatch accelerates elevators, shop restocking, and brokerage turnover.",
    effectBullets: [
      "+25% elevator car velocity & +20% trade velocity tower-wide",
      "Unlocks Mk II upgrades for Shops & Commerce Offices (+25% output)",
    ],
    stages: [
      "Elevator demand graph modeling",
      "Arcade inventory telemetry API",
      "Live floor-to-floor dispatch trial",
      "Building-wide controller deployment",
    ],
    unlocksUpgradesFor: ["shop", "office"],
  },
  {
    id: "quantum_compute_core",
    name: "Photonic Compute Cluster",
    branch: "compute",
    tier: 3,
    prerequisites: ["algorithmic_logistics"],
    rpRequired: 205,
    creditsCost: 390,
    materialsCost: 12,
    summary: "Optical interconnects double Data Center earnings and feed direct RP into labs.",
    effectBullets: [
      "+75% Data Center compute yield & +50% Data Center Research Point assist",
      "Unlocks Mk III upgrade for Data Centers & Research Labs",
    ],
    stages: [
      "Silicon photonics waveguide fab",
      "Optical matrix accelerator burn-in",
      "Parallel market & lab simulation",
      "Full vault cluster commissioning",
    ],
    unlocksUpgradesFor: ["data_center", "research_lab"],
  },

  // MATERIALS & ARCHITECTURE BRANCH
  {
    id: "modular_prefab",
    name: "Modular Composite Prefab",
    branch: "architecture",
    tier: 1,
    prerequisites: [],
    rpRequired: 50,
    creditsCost: 120,
    materialsCost: 4,
    summary: "Standardized carbon-timber wall cassettes accelerate floor fit-outs and save parts.",
    effectBullets: [
      "-20% credit & material cost on new room construction",
      "+25% construction crew build speed across all floors",
    ],
    stages: [
      "Interlocking joint load testing",
      "Pre-wired conduit cassette jig",
      "Floor-bay assembly time trial",
      "Standard tower build code update",
    ],
    unlocksUpgradesFor: ["shop", "office"],
  },
  {
    id: "dense_living_modules",
    name: "Smart Vertical Habitation",
    branch: "architecture",
    tier: 2,
    prerequisites: ["modular_prefab"],
    rpRequired: 110,
    creditsCost: 210,
    materialsCost: 6,
    summary: "Acoustic insulation and adaptive floorplans add beds while trimming lighting load.",
    effectBullets: [
      "Unlocks Mk II/III upgrades for Apartments & Penthouses (+10 beds, -2 kW draw)",
      "+8% overnight rest recovery for all residents",
    ],
    stages: [
      "Acoustic partition testing",
      "Low-wattage circadian lighting array",
      "Pilot suite layout retrofit",
      "Residential floor standard rollout",
    ],
    unlocksUpgradesFor: ["apartment", "penthouse"],
  },
  {
    id: "closed_loop_hydro",
    name: "Closed-Loop Aeroponics",
    branch: "architecture",
    tier: 3,
    prerequisites: ["dense_living_modules"],
    rpRequired: 170,
    creditsCost: 300,
    materialsCost: 9,
    summary: "Nutrient-mist vertical farming & waste reclamation multiply tower supply output.",
    effectBullets: [
      "+40% tower Provisions & Materials production",
      "Unlocks Mk III upgrades for Shops, Offices & Hydroponics",
    ],
    stages: [
      "Mist-nozzle bio-reactor design",
      "Greywater nutrient loop calibration",
      "High-yield crop & fiber harvest",
      "Tower-wide supply integration",
    ],
    unlocksUpgradesFor: ["shop", "office"],
  },

  // CIVIC & SOCIETY BRANCH
  {
    id: "accelerated_pedagogy",
    name: "Applied Mentorship Schooling",
    branch: "society",
    tier: 1,
    prerequisites: [],
    rpRequired: 50,
    creditsCost: 120,
    materialsCost: 3,
    summary: "Apprenticeship curricula accelerate youth education and career readiness.",
    effectBullets: [
      "+40% youth education gain at Sub-Basement Schools",
      "Unlocks Mk II upgrade for Schools (+30% mentorship output)",
    ],
    stages: [
      "Apprenticeship syllabus drafting",
      "Workshop-to-classroom pairing",
      "First cohort skills evaluation",
      "Accredited tower curriculum launch",
    ],
    unlocksUpgradesFor: ["school"],
  },
  {
    id: "civic_charter_analytics",
    name: "Transparent Civic Ledger",
    branch: "society",
    tier: 2,
    prerequisites: ["accelerated_pedagogy"],
    rpRequired: 100,
    creditsCost: 190,
    materialsCost: 5,
    summary: "Public treasury audits improve tax compliance and soften high-tax morale friction.",
    effectBullets: [
      "+15% tax collection efficiency across individual & business levies",
      "-40% morale penalty from higher tax rates",
      "Unlocks Mk II upgrade for Civic Hall & Research Labs",
    ],
    stages: [
      "Open-book accounting protocol",
      "Shop & household tax API sync",
      "Council public budget hearing",
      "Permanent transparent charter",
    ],
    unlocksUpgradesFor: ["civic", "research_lab"],
  },
  {
    id: "luminary_fellowship",
    name: "Meridian Fellowship Endowment",
    branch: "society",
    tier: 3,
    prerequisites: ["civic_charter_analytics"],
    rpRequired: 180,
    creditsCost: 330,
    materialsCost: 8,
    summary: "An international residency program attracts visionary once-in-a-generation talent.",
    effectBullets: [
      "+30% Research Point generation across all labs",
      "Strongly favors positive generational Luminaries when new talent arrives",
      "Unlocks Mk III upgrade for Research Labs & Schools",
    ],
    stages: [
      "Endowment charter & grant rules",
      "External fellowship outreach",
      "Visiting scholar studio fit-out",
      "Permanent Meridian Fellowship seat",
    ],
    unlocksUpgradesFor: ["research_lab", "school", "civic"],
  },
];

export interface SystemUpgradeSpec {
  targetLevel: 2 | 3;
  requiredTech: TechId;
  creditsCost: number;
  materialsCost: number;
  energyCellsCost: number;
  powerGenDeltaKw: number;
  powerDrawDeltaKw: number;
  housingBedsDelta: number;
  outputBoostPct: number;
  label: string;
  description: string;
}

export function getRoomUpgradeSpec(kind: RoomKind, currentLevel: number): SystemUpgradeSpec | null {
  if (currentLevel >= 3) return null;
  const nextLevel = (currentLevel + 1) as 2 | 3;

  if (kind === "micro_power") {
    return nextLevel === 2
      ? {
          targetLevel: 2,
          requiredTech: "cogeneration_turbine",
          creditsCost: 260,
          materialsCost: 9,
          energyCellsCost: 6,
          powerGenDeltaKw: 30,
          powerDrawDeltaKw: 0,
          housingBedsDelta: 0,
          outputBoostPct: 20,
          label: "Micro-Power Mk II",
          description: "Supercritical rotor retrofit adds +30 kW continuous base-load capacity.",
        }
      : {
          targetLevel: 3,
          requiredTech: "cogeneration_turbine",
          creditsCost: 380,
          materialsCost: 13,
          energyCellsCost: 10,
          powerGenDeltaKw: 40,
          powerDrawDeltaKw: 0,
          housingBedsDelta: 0,
          outputBoostPct: 35,
          label: "Micro-Power Mk III",
          description: "Dual-stage cogeneration core adds +40 kW continuous base-load capacity.",
        };
  }

  if (kind === "rooftop_solar") {
    return nextLevel === 2
      ? {
          targetLevel: 2,
          requiredTech: "high_efficiency_pv",
          creditsCost: 190,
          materialsCost: 7,
          energyCellsCost: 4,
          powerGenDeltaKw: 18,
          powerDrawDeltaKw: 0,
          housingBedsDelta: 0,
          outputBoostPct: 25,
          label: "Perovskite Array Mk II",
          description: "Tandem solar glass adds +18 kW rooftop peak generation.",
        }
      : {
          targetLevel: 3,
          requiredTech: "solid_state_storage",
          creditsCost: 290,
          materialsCost: 10,
          energyCellsCost: 8,
          powerGenDeltaKw: 22,
          powerDrawDeltaKw: 0,
          housingBedsDelta: 0,
          outputBoostPct: 35,
          label: "Buffered Solar Array Mk III",
          description: "Integrated solid-state packs add +22 kW and flatten evening dips.",
        };
  }

  if (kind === "data_center") {
    return nextLevel === 2
      ? {
          targetLevel: 2,
          requiredTech: "liquid_rack_cooling",
          creditsCost: 280,
          materialsCost: 10,
          energyCellsCost: 6,
          powerGenDeltaKw: 0,
          powerDrawDeltaKw: -10,
          housingBedsDelta: 0,
          outputBoostPct: 35,
          label: "Immersion Compute Mk II",
          description: "Cuts draw by -10 kW and lifts compute revenue & RP assist by +35%.",
        }
      : {
          targetLevel: 3,
          requiredTech: "quantum_compute_core",
          creditsCost: 420,
          materialsCost: 14,
          energyCellsCost: 10,
          powerGenDeltaKw: 0,
          powerDrawDeltaKw: -5,
          housingBedsDelta: 0,
          outputBoostPct: 65,
          label: "Photonic Cluster Mk III",
          description: "Optical rack mesh cuts -5 kW more and surges compute yield by +65%.",
        };
  }

  if (kind === "research_lab") {
    return nextLevel === 2
      ? {
          targetLevel: 2,
          requiredTech: "civic_charter_analytics",
          creditsCost: 240,
          materialsCost: 8,
          energyCellsCost: 4,
          powerGenDeltaKw: 0,
          powerDrawDeltaKw: -3,
          housingBedsDelta: 0,
          outputBoostPct: 35,
          label: "Applied Lab Mk II",
          description: "Automated bench instrumentation lifts RP rate +35% and trims 3 kW.",
        }
      : {
          targetLevel: 3,
          requiredTech: "luminary_fellowship",
          creditsCost: 360,
          materialsCost: 12,
          energyCellsCost: 8,
          powerGenDeltaKw: 0,
          powerDrawDeltaKw: 0,
          housingBedsDelta: 0,
          outputBoostPct: 55,
          label: "Fellowship Lab Mk III",
          description: "Premier research instruments surge RP generation by +55%.",
        };
  }

  if (kind === "school") {
    return nextLevel === 2
      ? {
          targetLevel: 2,
          requiredTech: "accelerated_pedagogy",
          creditsCost: 190,
          materialsCost: 7,
          energyCellsCost: 2,
          powerGenDeltaKw: 0,
          powerDrawDeltaKw: -2,
          housingBedsDelta: 0,
          outputBoostPct: 35,
          label: "Tower Academy Mk II",
          description: "Apprenticeship studios lift youth education speed +35% and save 2 kW.",
        }
      : {
          targetLevel: 3,
          requiredTech: "luminary_fellowship",
          creditsCost: 280,
          materialsCost: 10,
          energyCellsCost: 4,
          powerGenDeltaKw: 0,
          powerDrawDeltaKw: 0,
          housingBedsDelta: 0,
          outputBoostPct: 50,
          label: "Polytechnic Hall Mk III",
          description: "Advanced mentorship curriculum boosts youth growth & traits +50%.",
        };
  }

  if (kind === "apartment" || kind === "penthouse") {
    return nextLevel === 2
      ? {
          targetLevel: 2,
          requiredTech: "dense_living_modules",
          creditsCost: 180,
          materialsCost: 7,
          energyCellsCost: 2,
          powerGenDeltaKw: 0,
          powerDrawDeltaKw: -2,
          housingBedsDelta: 10,
          outputBoostPct: 15,
          label: "Smart Suite Mk II",
          description: "Modular interiors add +10 housing beds and trim lighting draw by 2 kW.",
        }
      : {
          targetLevel: 3,
          requiredTech: "dense_living_modules",
          creditsCost: 260,
          materialsCost: 10,
          energyCellsCost: 4,
          powerGenDeltaKw: 0,
          powerDrawDeltaKw: -1,
          housingBedsDelta: 12,
          outputBoostPct: 25,
          label: "Eco-Terrace Mk III",
          description: "Adds +12 more beds, trims 1 kW, and boosts resident rest & morale.",
        };
  }

  if (kind === "shop" || kind === "office") {
    return nextLevel === 2
      ? {
          targetLevel: 2,
          requiredTech: "algorithmic_logistics",
          creditsCost: 210,
          materialsCost: 7,
          energyCellsCost: 3,
          powerGenDeltaKw: 0,
          powerDrawDeltaKw: -2,
          housingBedsDelta: 0,
          outputBoostPct: 30,
          label: "Automated Bay Mk II",
          description: "Smart inventory & climate controls boost revenue/output +30% and save 2 kW.",
        }
      : {
          targetLevel: 3,
          requiredTech: "closed_loop_hydro",
          creditsCost: 310,
          materialsCost: 11,
          energyCellsCost: 5,
          powerGenDeltaKw: 0,
          powerDrawDeltaKw: -1,
          housingBedsDelta: 0,
          outputBoostPct: 45,
          label: "Closed-Loop Bay Mk III",
          description: "Zero-waste fabrication & supply chain lifts production +45%.",
        };
  }

  return null;
}

export interface EnergyContractOffer {
  id: string;
  name: string;
  provider: string;
  kwSupplied: number;
  durationDays: number;
  dailyCostCredits: number;
  summary: string;
}

export const ENERGY_CONTRACT_OFFERS: EnergyContractOffer[] = [
  {
    id: "peak_relief",
    name: "Peak Relief Tie-In",
    provider: "Metro Grid Co-op",
    kwSupplied: 25,
    durationDays: 3,
    dailyCostCredits: 65,
    summary: "Short-term +25 kW municipal line for easing tight evening loads.",
  },
  {
    id: "industrial_feeder",
    name: "Industrial Feeder Lease",
    provider: "Harbor Substation #4",
    kwSupplied: 55,
    durationDays: 5,
    dailyCostCredits: 135,
    summary: "Dedicated +55 kW trunk line—covers a full Data Center while solar/turbines build.",
  },
  {
    id: "emergency_bridge",
    name: "Emergency Megawatt Bridge",
    provider: "Regional Reserve Pool",
    kwSupplied: 95,
    durationDays: 3,
    dailyCostCredits: 240,
    summary: "High-tariff +95 kW emergency reserve to clear brownouts immediately.",
  },
];

export interface LuminaryArchetype {
  id: LuminaryArchetypeId;
  name: string;
  title: string;
  gender: Gender;
  role: AgentRole;
  alignment: LuminaryAlignment;
  startingCredits: number;
  bio: string;
  impactSummary: string;
  traits: PersonalityTraits;
  auraColor: string;
}

export const LUMINARY_ARCHETYPES: LuminaryArchetype[] = [
  {
    id: "grid_prodigy",
    name: "Dr. Aris Thorne",
    title: "The Grid Prodigy",
    gender: "Male",
    role: "Researcher",
    alignment: "beneficial",
    startingCredits: 320,
    bio: "Once-in-a-generation electrical polymath who rewrites power distribution math on napkins.",
    impactSummary: "+35% tower Research speed & +12% power generation efficiency while active.",
    traits: { ambition: 72, altruism: 80, sociability: 62, riskAppetite: 68, conscientiousness: 98 },
    auraColor: "#F59E0B",
  },
  {
    id: "cooperative_visionary",
    name: "Clara Vance",
    title: "The Civic Visionary",
    gender: "Female",
    role: "Civic Organizer",
    alignment: "beneficial",
    startingCredits: 260,
    bio: "Charismatic urbanist whose assemblies turn rival floors into high-trust cooperatives.",
    impactSummary: "+10% morale drift, +25% construction teamwork, and smoother tax harmony.",
    traits: { ambition: 58, altruism: 97, sociability: 98, riskAppetite: 52, conscientiousness: 92 },
    auraColor: "#10B981",
  },
  {
    id: "master_architect",
    name: "Kenji Mori",
    title: "The Master Architect",
    gender: "Male",
    role: "Artisan",
    alignment: "beneficial",
    startingCredits: 290,
    bio: "Renowned structural innovator who turns raw concrete bays into luminous living spaces at record speed.",
    impactSummary: "+40% tower construction velocity and +15% materials fabrication yield.",
    traits: { ambition: 66, altruism: 76, sociability: 72, riskAppetite: 56, conscientiousness: 99 },
    auraColor: "#38BDF8",
  },
  {
    id: "raider_financier",
    name: "Victor Crane",
    title: "The Raider Financier",
    gender: "Male",
    role: "Broker",
    alignment: "volatile",
    startingCredits: 780,
    bio: "Ruthless arbitrage tycoon who floods the market with liquidity while cornering every scarce commodity.",
    impactSummary: "+30% trade volume & credit velocity, BUT inflates shop prices +14% and widens inequality.",
    traits: { ambition: 99, altruism: 8, sociability: 78, riskAppetite: 96, conscientiousness: 84 },
    auraColor: "#F43F5E",
  },
  {
    id: "firebrand_agitator",
    name: "Nyx Holloway",
    title: "The Firebrand Agitator",
    gender: "Non-Binary",
    role: "Civic Organizer",
    alignment: "disruptive",
    startingCredits: 190,
    bio: "Uncompromising populist pamphleteer who exposes every council misstep and sparks fierce floor debates.",
    impactSummary: "Rallies workers (+15% civic engagement) BUT lowers elite morale and creates tax unrest (-6 morale/day).",
    traits: { ambition: 82, altruism: 68, sociability: 96, riskAppetite: 94, conscientiousness: 60 },
    auraColor: "#FB7185",
  },
  {
    id: "reckless_overclocker",
    name: "Dr. Silvano Rook",
    title: "The Reckless Overclocker",
    gender: "Male",
    role: "Researcher",
    alignment: "volatile",
    startingCredits: 360,
    bio: "Brilliant, safety-allergic hardware hacker who pushes Data Center racks and lab coils past spec.",
    impactSummary: "+45% Data Center compute & +25% Lab RP output, BUT adds +12 kW parasitic grid surge.",
    traits: { ambition: 90, altruism: 24, sociability: 48, riskAppetite: 99, conscientiousness: 74 },
    auraColor: "#F97316",
  },
];
