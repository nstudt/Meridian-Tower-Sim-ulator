export type ResourceType = "provisions" | "materials" | "energy" | "luxuries" | "credits";

export type MarketCommodity = "provisions" | "materials" | "energy" | "luxuries";

export type SubBasementFacilityType = "micro_power" | "research_lab" | "data_center" | "school";

export type RoomDevelopmentState = "raw_shell" | "under_construction" | "operational";

export type RoomBlueprintCategory =
  | "utility"
  | "housing"
  | "commerce"
  | "office"
  | "civic"
  | "sub_basement";

export type OccupancyPhase = "pre_occupancy" | "open_occupancy" | "thriving";

export type GridStatus = "nominal" | "tight" | "brownout";

export type RoomKind =
  | "drop_point"
  | "lobby"
  | "staging_quarters"
  | "shop"
  | "office"
  | "apartment"
  | "penthouse"
  | "civic"
  | "rooftop_solar"
  | "basement_plot"
  | "micro_power"
  | "research_lab"
  | "data_center"
  | "school";

export type TechBranch = "energy" | "compute" | "architecture" | "society";

export type TechId =
  | "high_efficiency_pv"
  | "solid_state_storage"
  | "cogeneration_turbine"
  | "liquid_rack_cooling"
  | "algorithmic_logistics"
  | "quantum_compute_core"
  | "modular_prefab"
  | "dense_living_modules"
  | "closed_loop_hydro"
  | "accelerated_pedagogy"
  | "civic_charter_analytics"
  | "luminary_fellowship";

export type LuminaryArchetypeId =
  | "grid_prodigy"
  | "cooperative_visionary"
  | "master_architect"
  | "raider_financier"
  | "firebrand_agitator"
  | "reckless_overclocker";

export type LuminaryAlignment = "beneficial" | "volatile" | "disruptive";

export type EnergyCellBankMode = "peak_shaving" | "always_boost" | "reserve_only";

export type Gender = "Female" | "Male" | "Non-Binary";

export type LifeStage = "infant" | "child" | "youth" | "adult";

export type AgentRole =
  | "Merchant"
  | "Office Worker"
  | "Artisan"
  | "Broker"
  | "Civic Organizer"
  | "Landlord"
  | "Freelancer"
  | "Researcher"
  | "Educator"
  | "Child";

export type SocialClass = "Elite" | "Merchant" | "Worker" | "Precariat";

export type FactionName =
  | "Commons Union"
  | "Exchange Guild"
  | "Skyline Patrons"
  | "Independent";

export type SocialStructureType =
  | "Open Market Commons"
  | "Mutual Aid Cooperative"
  | "Merchant Syndicate"
  | "Penthouse Oligarchy"
  | "Civic Assembly";

export type DistributionPolicy =
  | "equal_ration"
  | "need_based"
  | "market_auction"
  | "guild_priority"
  | "elite_claim";

export interface PersonalityTraits {
  ambition: number; // 0-100: drives wealth seeking, price hikes, broker trades
  altruism: number; // 0-100: drives sharing, fair rationing, cooperative voting
  sociability: number; // 0-100: drives chatting, cafe visits, civic participation
  riskAppetite: number; // 0-100: drives speculation, expansion, luxury spending
  conscientiousness: number; // 0-100: drives work output, saving, punctuality
}

export interface AgentInventory {
  provisions: number;
  materials: number;
  energy: number;
  luxuries: number;
}

export interface TradeRecord {
  id: string;
  day: number;
  timeLabel: string;
  counterparty: string;
  action: "bought" | "sold" | "gifted" | "received" | "wages" | "rent" | "contributed";
  resource: ResourceType;
  quantity: number;
  totalCredits: number;
}

export interface Agent {
  id: string;
  name: string;
  gender: Gender;
  lifeStage: LifeStage;
  ageDays: number;
  growthScale: number; // 0.48 infant -> 1.0 adult
  educationLevel: number; // 0-100 gained at Sub-Basement School
  partnerId: string | null;
  parentIds: string[];
  childrenIds: string[];
  relationships: Record<string, number>; // agentId -> affinity 0..100

  isFounder?: boolean;
  councilRole?: string | null;
  civicContribution?: number;

  luminary?: {
    archetypeId: LuminaryArchetypeId;
    title: string;
    alignment: LuminaryAlignment;
    impactSummary: string;
    auraColor: string;
    arrivedDay: number;
  } | null;

  role: AgentRole;
  faction: FactionName;
  socialClass: SocialClass;
  coatColor: string;
  accentColor: string;
  skinTone: string;
  hairColor: string;
  traits: PersonalityTraits;
  bio: string;

  // Spatial position inside the building cutaway
  floor: number; // 0 (B1 Sub-Basement) .. 8
  x: number; // 0..1200
  targetFloor: number;
  targetX: number;
  currentRoomId: string;
  targetRoomId: string;
  homeRoomId: string;
  workRoomId: string;
  elevatorId: number | null;
  state:
    | "sleeping"
    | "working"
    | "shopping"
    | "socializing"
    | "commuting"
    | "drop_point"
    | "council"
    | "building"
    | "studying"
    | "researching";
  walkPhase: number;
  facing: 1 | -1;

  // Vital & Economic state
  credits: number;
  dailyIncome: number;
  netWorth: number;
  inventory: AgentInventory;
  hunger: number; // 0-100 (100 = full)
  rest: number; // 0-100 (100 = rested)
  morale: number; // 0-100
  tradesToday: number;
  recentTrades: TradeRecord[];

  // Transient canvas speech cue
  speechText: string | null;
  speechTimer: number;
}

export interface RoomConstruction {
  targetFacility?: SubBasementFacilityType;
  progress: number; // 0..100
  creditsInvested: number;
  creditsRequired: number;
  materialsInvested: number;
  materialsRequired: number;
  proposedBy: string;
  startedDay: number;
  completedDay: number | null;
}

export type SubBasementConstruction = RoomConstruction;

export interface Room {
  id: string;
  name: string;
  floor: number; // 0 (B1) .. 8 (rooftop arrays use floor 8 + isRooftop: true)
  isRooftop?: boolean;
  x: number;
  width: number;
  kind: RoomKind;
  developmentState: RoomDevelopmentState;
  blueprintCategory: RoomBlueprintCategory;
  subtitle: string;
  capacity: number;
  housingBeds: number;
  rentPerDay: number;
  powerGenerationKw: number;
  powerDrawKw: number;
  buildCreditsRequired: number;
  buildMaterialsRequired: number;
  upgradeLevel: number; // 1 (base), 2 (Mk II), 3 (Mk III)
  sells?: MarketCommodity;
  produces?: MarketCommodity;
  stock: number;
  revenueToday: number;
  totalRevenue: number;
  construction?: RoomConstruction | null;
}

export interface ElevatorCar {
  id: number;
  shaftX: number;
  currentFloor: number; // continuous float 0..8
  targetFloor: number;
  passengers: string[];
  doorsOpenTimer: number;
}

export interface PowerComponentLoad {
  componentId: string;
  name: string;
  floor: number | null;
  category:
    | "source"
    | "elevator"
    | "utility"
    | "housing"
    | "commerce"
    | "office"
    | "civic"
    | "sub_basement";
  generationKw: number;
  drawKw: number;
  active: boolean;
  throttled: boolean;
}

export interface EnergyImportContract {
  id: string;
  offerId: string;
  name: string;
  provider: string;
  kwSupplied: number;
  dailyCostCredits: number;
  daysRemaining: number;
  startedDay: number;
}

export interface PowerGridState {
  baseTieInKw: number;
  totalCapacityKw: number;
  totalDemandKw: number;
  availableHeadroomKw: number;
  utilizationPct: number;
  gridStatus: GridStatus;
  storedEnergyCells: number;
  cellDischargeKw: number;
  cellBankMode: EnergyCellBankMode;
  contractedKw: number;
  components: PowerComponentLoad[];
}

export interface TaxPolicy {
  individualRate: number; // 0.00..0.35
  businessRate: number; // 0.00..0.40
}

export interface ResourceAllocations {
  infrastructure: number; // 0..100 (normalized sum = 100)
  research: number;
  production: number;
  consumerGoods: number;
  education: number;
}

export interface TreasuryLedgerDay {
  day: number;
  individualTaxIn: number;
  businessTaxIn: number;
  rentIn: number;
  computeIn: number;
  giftsIn: number;
  constructionOut: number;
  energyContractsOut: number;
  researchOut: number;
  stipendsOut: number;
  netChange: number;
}

export interface TreasuryState {
  materials: number;
  provisions: number;
  energyCells: number;
  luxuries: number;
  today: TreasuryLedgerDay;
  ledgerHistory: TreasuryLedgerDay[];
}

export interface ResearchLogEntry {
  id: string;
  day: number;
  timeLabel: string;
  techId: TechId;
  title: string;
  detail: string;
  author: string;
}

export interface ResearchState {
  activeTechId: TechId | null;
  userDirected: boolean;
  progressByTech: Partial<Record<TechId, number>>; // RP accumulated per tech
  completedTechIds: TechId[];
  rpRatePerDay: number;
  rpSources: {
    labs: number;
    dataCenter: number;
    allocation: number;
    luminary: number;
  };
  labLog: ResearchLogEntry[];
}

export interface CouncilProjectItem {
  roomId: string;
  roomName: string;
  floor: number;
  category: RoomBlueprintCategory;
  targetFacility?: SubBasementFacilityType;
  priorityScore: number;
  reason: string;
  requiredKw: number;
  generationKw: number;
  blockedByPower: boolean;
  status: "active" | "queued" | "blocked_power";
}

export interface ElectionRecord {
  id: string;
  day: number;
  termNumber: number;
  seatCount: number;
  totalVoters: number;
  winners: Array<{
    agentId: string;
    name: string;
    role: AgentRole;
    votes: number;
  }>;
  summary: string;
}

export interface CouncilState {
  memberIds: string[];
  seatLimit: number;
  termNumber: number;
  isFoundingCharter: boolean;
  lastPlanningDay: number;
  nextPlanningDay: number;
  lastElectionDay: number;
  nextElectionDay: number;
  planningSummary: string;
  projectQueue: CouncilProjectItem[];
  electionHistory: ElectionRecord[];
}

export interface DropPointCrate {
  id: string;
  resource: ResourceType;
  quantity: number;
  arrivedDay: number;
  arrivedTimeLabel: string;
  x: number;
  countdown: number; // seconds remaining before citizens distribute
  deliberating: boolean;
  chosenPolicy: DistributionPolicy | null;
}

export interface GlobalEvent {
  id: string;
  title: string;
  description: string;
  daysRemaining: number;
  durationDays: number;
  startedDay: number;
  priceMultiplier: Partial<Record<MarketCommodity, number>>;
  productionMultiplier: number;
  rentMultiplier: number;
  moraleDeltaPerDay: number;
  tradeActivityMultiplier: number;
  severity: "boom" | "neutral" | "crisis";
}

export type ChatSource = "local_ai" | "cloud_ai" | "offline" | "system";

export type AiEngineMode = "local_webgpu" | "offline" | "cloud_lite";

export type LocalModelId =
  | "SmolLM2-360M-Instruct-q4f16_1-MLC"
  | "Qwen2.5-0.5B-Instruct-q4f16_1-MLC"
  | "Llama-3.2-1B-Instruct-q4f16_1-MLC";

export interface AiUsageStats {
  localCalls: number;
  localPromptTokens: number;
  localCompletionTokens: number;
  cloudCalls: number;
  cloudPromptTokens: number;
  cloudCompletionTokens: number;
  offlineBanterCount: number;
  lastCallDurationMs: number;
}

export interface ChatMessage {
  id: string;
  day: number;
  timeLabel: string;
  channel: "trade" | "social" | "civic" | "event";
  senderId: string | null;
  senderName: string;
  senderRole: string;
  floor: number | null;
  text: string;
  isAiGenerated: boolean;
  source?: ChatSource;
}

export interface SocialHistoryEntry {
  id: string;
  day: number;
  from: SocialStructureType;
  to: SocialStructureType;
  reason: string;
}

export interface EconomicSnapshot {
  day: number;
  population: number;
  gdp: number;
  tradeVolume: number;
  tradeCount: number;
  gini: number;
  avgMorale: number;
  totalCredits: number;
  prices: Record<MarketCommodity, number>;
  classCounts: Record<SocialClass, number>;
  socialStructure: SocialStructureType;
}

export interface FloatingEffect {
  id: string;
  x: number;
  floor: number;
  text: string;
  color: string;
  life: number; // 0..1
}

export interface WorldState {
  day: number;
  minutesOfDay: number; // 0..1439
  totalTicks: number;
  socialStructure: SocialStructureType;
  occupancyPhase: OccupancyPhase;
  housingCapacity: number;
  powerGrid: PowerGridState;
  energyContracts: EnergyImportContract[];
  council: CouncilState;
  taxPolicy: TaxPolicy;
  allocations: ResourceAllocations;
  treasury: TreasuryState;
  research: ResearchState;
  lastGovernanceDay: number;
  taxRate: number;
  treasuryCredits: number;
  researchPoints: number;
  computeYieldToday: number;
  marketPrices: Record<MarketCommodity, number>;
  marketSupply: Record<MarketCommodity, number>;
  gdpToday: number;
  tradeVolumeToday: number;
  tradeCountToday: number;
  rooms: Room[];
  elevators: ElevatorCar[];
  agents: Agent[];
  dropPointCrates: DropPointCrate[];
  activeEvents: GlobalEvent[];
  chatLog: ChatMessage[];
  history: EconomicSnapshot[];
  socialHistory: SocialHistoryEntry[];
  floatingEffects: FloatingEffect[];
  autoGrowPopulation: boolean;
}

export const MAX_POPULATION = 250;
