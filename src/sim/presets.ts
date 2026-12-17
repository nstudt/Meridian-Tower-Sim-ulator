import type {
  AgentRole,
  DistributionPolicy,
  Gender,
  PersonalityTraits,
  SocialStructureType,
  SubBasementFacilityType,
} from "./types";

export const FEMALE_FIRST_NAMES = [
  "Maren", "Nadia", "Tessa", "Priya", "Hana", "Clara", "Freya", "Leila",
  "Anika", "Noor", "Mei", "Zara", "Kira", "Amara", "Ines", "Vera",
  "Rina", "Simone", "Iris", "Ayla", "Talia", "Opal", "Esme", "Sadia",
  "Camille", "Naomi", "Mina", "Elena", "Linnea", "Farah",
];

export const MALE_FIRST_NAMES = [
  "Kael", "Darius", "Orin", "Lukas", "Cedric", "Rafael", "Taro", "Bram",
  "Milo", "Soren", "Gideon", "Elias", "Owen", "Dante", "Theo", "Hugo",
  "Arjun", "Caleb", "Felix", "Mateo", "Jonah", "Victor", "Nolan", "Roman",
  "Tariq", "Julian", "Idris", "Henrik", "Kieran", "Kenji",
];

export const NEUTRAL_FIRST_NAMES = [
  "Sora", "Yuki", "Lin", "Devon", "Rowan", "Juno", "Avery", "Quinn",
  "Sage", "River", "Remy", "Sky", "Morgan", "Toby", "Ellis", "Khai",
];

export const FIRST_NAMES = [
  ...FEMALE_FIRST_NAMES,
  ...MALE_FIRST_NAMES,
  ...NEUTRAL_FIRST_NAMES,
];

export const LAST_NAMES = [
  "Voss", "Chen", "Mercer", "Alvarez", "Okafor", "Lindqvist", "Kowalski", "Sato",
  "Haddad", "Reyes", "Keller", "Patel", "Bauer", "Morales", "Ndiaye", "Takahashi",
  "Bergstrom", "Delgado", "Farouk", "Novak", "Ito", "Moreau", "Sinclair", "Park",
  "Castillo", "Vermeer", "Adebayo", "Kerr", "Solis", "Yilmaz", "Dalton", "Kurosawa",
  "Mendez", "Olsen", "Sterling", "Bhat", "Lang", "Ramos", "Gruber", "Chou",
];

export const GENDERS: Gender[] = ["Female", "Male", "Non-Binary"];

export const HAIR_COLORS = [
  "#1E1B18", "#3B281E", "#6B4423", "#A47449", "#C9A25B", "#7C2D12", "#475569", "#1E293B",
];

export const ROLE_COAT_COLORS: Record<AgentRole, { coat: string; accent: string }> = {
  Merchant: { coat: "#D97706", accent: "#FDE68A" },
  "Office Worker": { coat: "#3B82F6", accent: "#BFDBFE" },
  Artisan: { coat: "#10B981", accent: "#A7F3D0" },
  Broker: { coat: "#8B5CF6", accent: "#DDD6FE" },
  "Civic Organizer": { coat: "#EC4899", accent: "#FBCFE8" },
  Landlord: { coat: "#EAB308", accent: "#FEF08A" },
  Freelancer: { coat: "#06B6D4", accent: "#A5F3FC" },
  Researcher: { coat: "#14B8A6", accent: "#99F6E4" },
  Educator: { coat: "#F97316", accent: "#FED7AA" },
  Child: { coat: "#F472B6", accent: "#FDE68A" },
};

export const SKIN_TONES = [
  "#F5D0B5", "#E8B896", "#D2996E", "#B6784B", "#8D5524", "#6B3E26",
];

export interface FoundingCitizenProfile {
  name: string;
  gender: Gender;
  role: AgentRole;
  councilSeat: string | null;
  startingCredits: number;
  bio: string;
  traits: PersonalityTraits;
}

export const FOUNDING_CREW_PROFILES: FoundingCitizenProfile[] = [
  {
    name: "Maren Voss",
    gender: "Female",
    role: "Civic Organizer",
    councilSeat: "Council Chair",
    startingCredits: 185,
    bio: "Founding Council Chair coordinating floor fit-outs, occupancy readiness, and charter governance.",
    traits: { ambition: 62, altruism: 88, sociability: 92, riskAppetite: 44, conscientiousness: 90 },
  },
  {
    name: "Kael Okafor",
    gender: "Male",
    role: "Researcher",
    councilSeat: "Power & Systems",
    startingCredits: 200,
    bio: "Lead electrical and grid engineer tasked with bringing the B1 Micro-Power Unit online first.",
    traits: { ambition: 68, altruism: 70, sociability: 64, riskAppetite: 52, conscientiousness: 96 },
  },
  {
    name: "Nadia Mercer",
    gender: "Female",
    role: "Merchant",
    councilSeat: "Operations Steward",
    startingCredits: 225,
    bio: "Founding Operations Steward managing Drop Point supply flows, material stock, and early retail fit-out.",
    traits: { ambition: 78, altruism: 58, sociability: 84, riskAppetite: 62, conscientiousness: 86 },
  },
  {
    name: "Bram Lindqvist",
    gender: "Male",
    role: "Artisan",
    councilSeat: null,
    startingCredits: 155,
    bio: "Structural ironworker and lead framer converting raw concrete bays into livable suites.",
    traits: { ambition: 48, altruism: 74, sociability: 66, riskAppetite: 45, conscientiousness: 94 },
  },
  {
    name: "Sora Takahashi",
    gender: "Non-Binary",
    role: "Artisan",
    councilSeat: null,
    startingCredits: 160,
    bio: "High-voltage electrical technician wiring vertical power buses, breakers, and sub-basement conduits.",
    traits: { ambition: 56, altruism: 72, sociability: 60, riskAppetite: 48, conscientiousness: 95 },
  },
  {
    name: "Mateo Delgado",
    gender: "Male",
    role: "Artisan",
    councilSeat: null,
    startingCredits: 150,
    bio: "Mechanical fabricator specializing in plumbing risers, elevator calibration, and modular walls.",
    traits: { ambition: 52, altruism: 68, sociability: 74, riskAppetite: 50, conscientiousness: 88 },
  },
  {
    name: "Priya Patel",
    gender: "Female",
    role: "Merchant",
    councilSeat: null,
    startingCredits: 190,
    bio: "Quartermaster preparing Floor 2 provisions counters so incoming residents have steady rations.",
    traits: { ambition: 72, altruism: 64, sociability: 86, riskAppetite: 56, conscientiousness: 84 },
  },
  {
    name: "Darius Keller",
    gender: "Male",
    role: "Office Worker",
    councilSeat: null,
    startingCredits: 165,
    bio: "Logistics coordinator tracking floor materials, construction manifests, and early freight routing.",
    traits: { ambition: 66, altruism: 54, sociability: 70, riskAppetite: 42, conscientiousness: 91 },
  },
  {
    name: "Hana Sato",
    gender: "Female",
    role: "Researcher",
    councilSeat: null,
    startingCredits: 175,
    bio: "Applied systems scientist drafting blueprints for the Sub-Basement Research Lab and future Data Center.",
    traits: { ambition: 64, altruism: 70, sociability: 58, riskAppetite: 60, conscientiousness: 92 },
  },
  {
    name: "Rowan Reyes",
    gender: "Non-Binary",
    role: "Educator",
    councilSeat: null,
    startingCredits: 145,
    bio: "Community onboarding lead preparing housing standards, neighbor networks, and future school plans.",
    traits: { ambition: 42, altruism: 92, sociability: 90, riskAppetite: 36, conscientiousness: 85 },
  },
];

export interface SubBasementBlueprint {
  type: SubBasementFacilityType;
  label: string;
  defaultNames: string[];
  subtitle: string;
  creditsRequired: number;
  materialsRequired: number;
  powerGenerationKw: number;
  powerDrawKw: number;
  benefitSummary: string;
  accentColor: string;
}

export const SUB_BASEMENT_BLUEPRINTS: Record<SubBasementFacilityType, SubBasementBlueprint> = {
  micro_power: {
    type: "micro_power",
    label: "Micro-Power Unit",
    defaultNames: ["Sub-Level Micro-Power Unit", "Auxiliary Micro-Power Vault"],
    subtitle: "Core 65 kW micro-generation & grid bus",
    creditsRequired: 220,
    materialsRequired: 8,
    powerGenerationKw: 65,
    powerDrawKw: 0,
    benefitSummary: "Generates +65 kW of building power, enabling apartments, commerce, and high-draw facilities.",
    accentColor: "#F59E0B",
  },
  research_lab: {
    type: "research_lab",
    label: "Research Lab",
    defaultNames: ["Sub-Level Research Lab", "Applied Materials Lab", "Bio-Systems Research Lab"],
    subtitle: "Innovation, prototyping & breakthroughs",
    creditsRequired: 340,
    materialsRequired: 12,
    powerGenerationKw: 0,
    powerDrawKw: 18,
    benefitSummary: "+14% building production, generates Research Points & breakthroughs. Draws 18 kW.",
    accentColor: "#14B8A6",
  },
  data_center: {
    type: "data_center",
    label: "Data Center",
    defaultNames: ["Meridian Data Center", "Vault Compute Core"],
    subtitle: "High-draw compute racks & market optimization",
    creditsRequired: 420,
    materialsRequired: 16,
    powerGenerationKw: 0,
    powerDrawKw: 45,
    benefitSummary: "+18% trade velocity & daily compute yield for the treasury. Requires 45 kW free grid capacity.",
    accentColor: "#38BDF8",
  },
  school: {
    type: "school",
    label: "School",
    defaultNames: ["Meridian Tower School", "Sub-Level Academy"],
    subtitle: "Youth classes, mentorship & growth",
    creditsRequired: 280,
    materialsRequired: 10,
    powerGenerationKw: 0,
    powerDrawKw: 8,
    benefitSummary: "Little residents attend daytime classes, boosting growth, traits & adult savings. Draws 8 kW.",
    accentColor: "#F97316",
  },
};

export interface PersonalityPreset {
  id: string;
  label: string;
  description: string;
  traits: PersonalityTraits;
  defaultRole: AgentRole;
  sampleBio: string;
}

export const PERSONALITY_PRESETS: PersonalityPreset[] = [
  {
    id: "speculator",
    label: "Ruthless Speculator",
    description: "Hoards undervalued goods and pushes for deregulation.",
    traits: { ambition: 92, altruism: 14, sociability: 58, riskAppetite: 88, conscientiousness: 72 },
    defaultRole: "Broker",
    sampleBio: "Tracks every price swing on Floor 4 and buys dips aggressively.",
  },
  {
    id: "mutualist",
    label: "Mutual Aid Organizer",
    description: "Advocates equal drop-point rations and rent relief.",
    traits: { ambition: 32, altruism: 94, sociability: 86, riskAppetite: 36, conscientiousness: 78 },
    defaultRole: "Civic Organizer",
    sampleBio: "Knows every neighbor on Floor 6 and lobbies for cooperative rations.",
  },
  {
    id: "merchant",
    label: "Savvy Shopkeeper",
    description: "Balances steady shop margins with loyal repeat customers.",
    traits: { ambition: 74, altruism: 52, sociability: 82, riskAppetite: 55, conscientiousness: 84 },
    defaultRole: "Merchant",
    sampleBio: "Adjusts counter prices daily and hears every rumor in the arcade.",
  },
  {
    id: "researcher",
    label: "Sub-Level Scientist",
    description: "Champions building Research Labs and technical breakthroughs.",
    traits: { ambition: 62, altruism: 68, sociability: 48, riskAppetite: 52, conscientiousness: 94 },
    defaultRole: "Researcher",
    sampleBio: "Sketches sub-basement lab schematics and tests new materials.",
  },
  {
    id: "educator",
    label: "Community Educator",
    description: "Mentors growing children and strengthens neighborhood bonds.",
    traits: { ambition: 36, altruism: 90, sociability: 88, riskAppetite: 30, conscientiousness: 86 },
    defaultRole: "Educator",
    sampleBio: "Believes Meridian Tower thrives when young residents have a real school.",
  },
  {
    id: "patron",
    label: "Penthouse Patron",
    description: "Spends freely on luxuries and expects deference from the council.",
    traits: { ambition: 86, altruism: 24, sociability: 64, riskAppetite: 72, conscientiousness: 60 },
    defaultRole: "Landlord",
    sampleBio: "Values skyline prestige and opposes progressive building taxes.",
  },
];

export interface SocialStructureInfo {
  name: SocialStructureType;
  taxRate: number;
  rentFactor: number;
  defaultPolicy: DistributionPolicy;
  summary: string;
  ruleDetail: string;
}

export const SOCIAL_STRUCTURES: Record<SocialStructureType, SocialStructureInfo> = {
  "Open Market Commons": {
    name: "Open Market Commons",
    taxRate: 0.08,
    rentFactor: 1.0,
    defaultPolicy: "market_auction",
    summary: "Balanced trade rules with light building dues and open auctions at the Drop Point.",
    ruleDetail: "8% tax · Standard rent · Drop point favors active bidders & open trade.",
  },
  "Mutual Aid Cooperative": {
    name: "Mutual Aid Cooperative",
    taxRate: 0.18,
    rentFactor: 0.72,
    defaultPolicy: "need_based",
    summary: "Progressive dues fund rent relief and need-first resource sharing across all floors.",
    ruleDetail: "18% progressive tax · 28% rent relief · Drop point prioritizes lowest-wealth residents.",
  },
  "Merchant Syndicate": {
    name: "Merchant Syndicate",
    taxRate: 0.1,
    rentFactor: 1.05,
    defaultPolicy: "guild_priority",
    summary: "Shopkeepers and brokers dominate commerce, channeling supplies into retail and trade.",
    ruleDetail: "10% trade levy · +20% shop turnover · Drop point prioritizes Merchants & Brokers.",
  },
  "Penthouse Oligarchy": {
    name: "Penthouse Oligarchy",
    taxRate: 0.05,
    rentFactor: 1.32,
    defaultPolicy: "elite_claim",
    summary: "Concentrated wealth gives upper-floor patrons steep rent leverage and first claim on drops.",
    ruleDetail: "5% flat tax · +32% rent · Drop point gives majority share to top-wealth residents.",
  },
  "Civic Assembly": {
    name: "Civic Assembly",
    taxRate: 0.14,
    rentFactor: 0.88,
    defaultPolicy: "equal_ration",
    summary: "High civic engagement establishes equal per-resident drop rations and steady public stipends.",
    ruleDetail: "14% civic dues · 12% rent discount · Drop point divided equally among all residents.",
  },
};

export const DISTRIBUTION_POLICY_LABELS: Record<DistributionPolicy, string> = {
  equal_ration: "Equal Per-Resident Ration",
  need_based: "Need-Based Relief",
  market_auction: "Open Market Auction",
  guild_priority: "Merchant Guild Priority",
  elite_claim: "Elite Patron Claim",
};

export interface GlobalEventTemplate {
  key: string;
  title: string;
  description: string;
  durationDays: number;
  priceMultiplier: Partial<Record<"provisions" | "materials" | "energy" | "luxuries", number>>;
  productionMultiplier: number;
  rentMultiplier: number;
  moraleDeltaPerDay: number;
  tradeActivityMultiplier: number;
  severity: "boom" | "neutral" | "crisis";
}

export const GLOBAL_EVENT_TEMPLATES: GlobalEventTemplate[] = [
  {
    key: "supply_boom",
    title: "Supply Chain Boom",
    description: "Bulk shipments flood Floor 1 docks. Production surges and raw materials drop in cost.",
    durationDays: 3,
    priceMultiplier: { materials: 0.72, provisions: 0.85 },
    productionMultiplier: 1.45,
    rentMultiplier: 1.0,
    moraleDeltaPerDay: 5,
    tradeActivityMultiplier: 1.3,
    severity: "boom",
  },
  {
    key: "energy_crunch",
    title: "Energy Grid Crunch",
    description: "External power rationing cuts grid generation output by 30% and spikes energy cell prices.",
    durationDays: 3,
    priceMultiplier: { energy: 1.85, materials: 1.15 },
    productionMultiplier: 0.76,
    rentMultiplier: 1.08,
    moraleDeltaPerDay: -7,
    tradeActivityMultiplier: 0.88,
    severity: "crisis",
  },
  {
    key: "inflation_wave",
    title: "Credit Inflation Wave",
    description: "Excess liquidity drives up counter prices for essentials and luxury goods alike.",
    durationDays: 4,
    priceMultiplier: { provisions: 1.42, materials: 1.35, energy: 1.28, luxuries: 1.55 },
    productionMultiplier: 1.05,
    rentMultiplier: 1.18,
    moraleDeltaPerDay: -4,
    tradeActivityMultiplier: 1.22,
    severity: "crisis",
  },
  {
    key: "rent_moratorium",
    title: "Building Rent Moratorium",
    description: "Emergency lease freeze suspends residential rent for 3 days, lifting savings and morale.",
    durationDays: 3,
    priceMultiplier: { luxuries: 1.12 },
    productionMultiplier: 1.08,
    rentMultiplier: 0.0,
    moraleDeltaPerDay: 10,
    tradeActivityMultiplier: 1.25,
    severity: "boom",
  },
  {
    key: "trade_festival",
    title: "Arcade Trade Festival",
    description: "Floors 2 and 3 host a building-wide bazaar with double foot traffic and lively banter.",
    durationDays: 2,
    priceMultiplier: { luxuries: 1.2, provisions: 0.92 },
    productionMultiplier: 1.18,
    rentMultiplier: 1.0,
    moraleDeltaPerDay: 8,
    tradeActivityMultiplier: 1.75,
    severity: "boom",
  },
  {
    key: "market_crash",
    title: "Exchange Liquidity Freeze",
    description: "Speculative positions unwind on Floor 4. Luxury demand collapses and trading stalls.",
    durationDays: 3,
    priceMultiplier: { luxuries: 0.62, materials: 0.82 },
    productionMultiplier: 0.82,
    rentMultiplier: 1.05,
    moraleDeltaPerDay: -9,
    tradeActivityMultiplier: 0.62,
    severity: "crisis",
  },
];

export const RESOURCE_LABELS: Record<"provisions" | "materials" | "energy" | "luxuries" | "credits", string> = {
  provisions: "Provisions",
  materials: "Materials",
  energy: "Energy Cells",
  luxuries: "Luxury Goods",
  credits: "Credits",
};
