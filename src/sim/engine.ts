import {
  BASE_STREET_TIE_IN_KW,
  BUILDING_WIDTH,
  ELEVATOR_SHAFTS,
  createInitialElevators,
  createInitialRooms,
  formatFloorShort,
} from "./buildingLayout";
import { computeGini, formatTimeOfDay } from "./aiClient";
import {
  DISTRIBUTION_POLICY_LABELS,
  FEMALE_FIRST_NAMES,
  FOUNDING_CREW_PROFILES,
  GENDERS,
  HAIR_COLORS,
  LAST_NAMES,
  MALE_FIRST_NAMES,
  NEUTRAL_FIRST_NAMES,
  RESOURCE_LABELS,
  ROLE_COAT_COLORS,
  SKIN_TONES,
  SOCIAL_STRUCTURES,
  SUB_BASEMENT_BLUEPRINTS,
} from "./presets";
import {
  ENERGY_CONTRACT_OFFERS,
  LUMINARY_ARCHETYPES,
  TECH_TREE,
  getRoomUpgradeSpec,
} from "./techTree";
import type {
  Agent,
  AgentRole,
  ChatMessage,
  CouncilProjectItem,
  DistributionPolicy,
  DropPointCrate,
  EconomicSnapshot,
  ElectionRecord,
  EnergyCellBankMode,
  EnergyImportContract,
  FactionName,
  Gender,
  GlobalEvent,
  LifeStage,
  LuminaryArchetypeId,
  MarketCommodity,
  PersonalityTraits,
  PowerComponentLoad,
  ResourceAllocations,
  ResourceType,
  Room,
  SocialClass,
  SocialStructureType,
  SubBasementFacilityType,
  TechId,
  TreasuryLedgerDay,
  WorldState,
} from "./types";
import { MAX_POPULATION } from "./types";

const STORAGE_KEY = "meridian_tower_world_v2";

const BASE_PRICES: Record<MarketCommodity, number> = {
  provisions: 11,
  materials: 17,
  energy: 14,
  luxuries: 38,
};

let uidCounter = 1;
function uid(prefix: string): string {
  uidCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${uidCounter.toString(36)}`;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function hasTech(world: WorldState, techId: TechId): boolean {
  return world.research?.completedTechIds.includes(techId) ?? false;
}

export function createEmptyLedgerDay(day: number): TreasuryLedgerDay {
  return {
    day,
    individualTaxIn: 0,
    businessTaxIn: 0,
    rentIn: 0,
    computeIn: 0,
    giftsIn: 0,
    constructionOut: 0,
    energyContractsOut: 0,
    researchOut: 0,
    stipendsOut: 0,
    netChange: 0,
  };
}

function syncLedgerNet(ledger: TreasuryLedgerDay): void {
  const totalIn =
    ledger.individualTaxIn +
    ledger.businessTaxIn +
    ledger.rentIn +
    ledger.computeIn +
    ledger.giftsIn;
  const totalOut =
    ledger.constructionOut +
    ledger.energyContractsOut +
    ledger.researchOut +
    ledger.stipendsOut;
  ledger.netChange = Math.round(totalIn - totalOut);
}

export function getAllocationMultipliers(alloc: ResourceAllocations) {
  const scale = (v: number) => Number(clamp(0.65 + (v / 20) * 0.35, 0.65, 1.85).toFixed(2));
  return {
    infrastructure: scale(alloc.infrastructure),
    research: scale(alloc.research),
    production: scale(alloc.production),
    consumerGoods: scale(alloc.consumerGoods),
    education: scale(alloc.education),
  };
}

export function getLuminaryModifiers(world: WorldState) {
  let researchMult = 1;
  let powerGenMult = 1;
  let parasiticDrawKw = 0;
  let buildSpeedMult = 1;
  let materialsYieldMult = 1;
  let computeMult = 1;
  let tradeMult = 1;
  let priceInflationMult = 1;
  let moraleDeltaPerDay = 0;
  let taxFrictionMult = 1;
  const activeLuminaries: Agent[] = [];

  for (const ag of world.agents) {
    if (!ag.luminary) continue;
    activeLuminaries.push(ag);
    switch (ag.luminary.archetypeId) {
      case "grid_prodigy":
        researchMult += 0.35;
        powerGenMult += 0.12;
        break;
      case "cooperative_visionary":
        buildSpeedMult += 0.25;
        moraleDeltaPerDay += 4.0;
        taxFrictionMult *= 0.7;
        break;
      case "master_architect":
        buildSpeedMult += 0.4;
        materialsYieldMult += 0.15;
        break;
      case "raider_financier":
        tradeMult += 0.3;
        priceInflationMult += 0.14;
        break;
      case "firebrand_agitator":
        moraleDeltaPerDay -= 6.0;
        taxFrictionMult *= 1.35;
        break;
      case "reckless_overclocker":
        computeMult += 0.45;
        researchMult += 0.25;
        parasiticDrawKw += 12;
        break;
    }
  }

  return {
    researchMult,
    powerGenMult,
    parasiticDrawKw,
    buildSpeedMult,
    materialsYieldMult,
    computeMult,
    tradeMult,
    priceInflationMult,
    moraleDeltaPerDay,
    taxFrictionMult,
    activeLuminaries,
  };
}

function appendResearchLog(
  world: WorldState,
  techId: TechId,
  title: string,
  detail: string,
  author: string
): void {
  if (!world.research) return;
  world.research.labLog.unshift({
    id: uid("rlog"),
    day: world.day,
    timeLabel: formatTimeOfDay(world.minutesOfDay),
    techId,
    title,
    detail,
    author,
  });
  if (world.research.labLog.length > 40) {
    world.research.labLog.length = 40;
  }
}

export function getAvailableTechs(world: WorldState): TechId[] {
  const done = new Set(world.research?.completedTechIds ?? []);
  return TECH_TREE.filter(
    (node) => !done.has(node.id) && node.prerequisites.every((p) => done.has(p))
  ).map((n) => n.id);
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pickGender(): Gender {
  const r = Math.random();
  if (r < 0.45) return "Female";
  if (r < 0.9) return "Male";
  return "Non-Binary";
}

function pickFirstNameForGender(gender: Gender): string {
  if (gender === "Female") return pick(FEMALE_FIRST_NAMES);
  if (gender === "Male") return pick(MALE_FIRST_NAMES);
  return pick(NEUTRAL_FIRST_NAMES);
}

export function computeGrowthScale(ageDays: number): { lifeStage: LifeStage; growthScale: number } {
  if (ageDays < 3.5) {
    const t = clamp(ageDays / 3.5, 0, 1);
    return { lifeStage: "infant", growthScale: Number((0.48 + t * 0.14).toFixed(3)) };
  }
  if (ageDays < 8) {
    const t = clamp((ageDays - 3.5) / 4.5, 0, 1);
    return { lifeStage: "child", growthScale: Number((0.62 + t * 0.16).toFixed(3)) };
  }
  if (ageDays < 13) {
    const t = clamp((ageDays - 8) / 5, 0, 1);
    return { lifeStage: "youth", growthScale: Number((0.78 + t * 0.16).toFixed(3)) };
  }
  return { lifeStage: "adult", growthScale: 1 };
}

function assignFaction(traits: PersonalityTraits, role: AgentRole): FactionName {
  if (role === "Child") return "Independent";
  if (traits.altruism >= 64 || role === "Civic Organizer" || role === "Educator") return "Commons Union";
  if (role === "Merchant" || role === "Broker" || (traits.ambition >= 65 && traits.riskAppetite >= 55)) {
    return "Exchange Guild";
  }
  if (role === "Landlord" || (traits.ambition >= 72 && traits.altruism < 40)) {
    return "Skyline Patrons";
  }
  return "Independent";
}

function getOperationalRooms(rooms: Room[]): Room[] {
  return rooms.filter((r) => r.developmentState === "operational");
}

function pickHomeRoom(rooms: Room[], role: AgentRole, startingCredits: number): Room {
  const operational = getOperationalRooms(rooms);
  const residences = operational.filter((r) => r.kind === "apartment" || r.kind === "penthouse");
  if (residences.length > 0) {
    if (role === "Landlord" || startingCredits > 320) {
      const pent = residences.filter((r) => r.kind === "penthouse" || r.floor === 7);
      if (pent.length > 0) return pick(pent);
    }
    if (role === "Broker" || role === "Merchant" || startingCredits > 190) {
      const upper = residences.filter((r) => r.floor === 7);
      if (upper.length > 0) return pick(upper);
    }
    const mid = residences.filter((r) => r.floor === 6);
    if (mid.length > 0) return pick(mid);
    return pick(residences);
  }
  return (
    operational.find((r) => r.kind === "staging_quarters") ??
    operational[0] ??
    rooms[0]
  );
}

function pickWorkRoom(rooms: Room[], role: AgentRole): Room {
  const operational = getOperationalRooms(rooms);
  const shops = operational.filter((r) => r.kind === "shop");
  const offices = operational.filter((r) => r.kind === "office");
  const civic = operational.filter(
    (r) => r.kind === "civic" || r.kind === "lobby" || r.kind === "staging_quarters"
  );
  const labs = operational.filter((r) => r.kind === "research_lab");
  const dataCenters = operational.filter((r) => r.kind === "data_center");
  const powerUnits = operational.filter((r) => r.kind === "micro_power" || r.powerGenerationKw > 0);
  const schools = operational.filter((r) => r.kind === "school");
  const fallback =
    operational.find((r) => r.id === "f1-parcel") ??
    operational.find((r) => r.kind === "drop_point") ??
    operational[0] ??
    rooms[0];

  if (role === "Child") {
    if (schools.length > 0) return pick(schools);
    return pickHomeRoom(rooms, role, 10);
  }
  if (role === "Researcher") {
    if (labs.length > 0) return pick(labs);
    if (powerUnits.length > 0) return pick(powerUnits);
    if (offices.length > 0) return pick(offices);
    return fallback;
  }
  if (role === "Educator") {
    if (schools.length > 0) return pick(schools);
    return civic.length > 0 ? pick(civic) : fallback;
  }
  if (role === "Merchant") {
    return shops.length > 0 ? pick(shops) : fallback;
  }
  if (role === "Artisan") {
    const craft = operational.filter(
      (r) =>
        r.id === "f3-atelier" ||
        r.id === "f3-workshop" ||
        r.id === "f5-studio" ||
        r.id === "f2-hardware" ||
        r.kind === "micro_power"
    );
    if (craft.length > 0) return pick(craft);
    if (shops.length > 0) return pick(shops);
    return fallback;
  }
  if (role === "Broker") {
    if (dataCenters.length > 0 && Math.random() < 0.45) return pick(dataCenters);
    const exchange = offices.find((r) => r.id === "f4-exchange");
    if (exchange) return exchange;
    if (offices.length > 0) return pick(offices);
    return shops.length > 0 ? pick(shops) : fallback;
  }
  if (role === "Civic Organizer") {
    const hall = operational.find((r) => r.id === "f8-council");
    if (hall) return hall;
    return civic.length > 0 ? pick(civic) : fallback;
  }
  if (role === "Landlord") {
    const chambers = offices.find((r) => r.id === "f4-chambers");
    if (chambers) return chambers;
    return offices.length > 0 ? pick(offices) : fallback;
  }
  if (role === "Freelancer") {
    const anyWork = [...shops, ...offices, ...dataCenters, ...powerUnits];
    return anyWork.length > 0 ? pick(anyWork) : fallback;
  }
  if (dataCenters.length > 0 && Math.random() < 0.25) return pick(dataCenters);
  if (offices.length > 0) return pick(offices);
  if (shops.length > 0) return pick(shops);
  return fallback;
}

export function computeNetWorth(agent: Agent, prices: Record<MarketCommodity, number>): number {
  return (
    agent.credits +
    agent.inventory.provisions * prices.provisions +
    agent.inventory.materials * prices.materials +
    agent.inventory.energy * prices.energy +
    agent.inventory.luxuries * prices.luxuries
  );
}

export function recalcSocialClasses(world: WorldState): void {
  for (const agent of world.agents) {
    agent.netWorth = computeNetWorth(agent, world.marketPrices);
  }
  const sorted = [...world.agents].sort((a, b) => b.netWorth - a.netWorth);
  const total = sorted.length;
  sorted.forEach((agent, idx) => {
    if (agent.lifeStage !== "adult") {
      const parent = world.agents.find((p) => agent.parentIds.includes(p.id));
      agent.socialClass = parent ? parent.socialClass : "Worker";
      return;
    }
    const pct = total > 0 ? idx / total : 0.5;
    if (pct < 0.14 && agent.netWorth >= 220) {
      agent.socialClass = "Elite";
    } else if (pct < 0.45 && agent.netWorth >= 120) {
      agent.socialClass = "Merchant";
    } else if (agent.netWorth < 65 || pct > 0.82) {
      agent.socialClass = "Precariat";
    } else {
      agent.socialClass = "Worker";
    }
  });
}

export function recalcPowerGrid(world: WorldState): void {
  const hour = world.minutesOfDay / 60;
  const isDaytime = hour >= 6 && hour <= 19;
  const energyCrunch = world.activeEvents.some((e) =>
    e.title.toLowerCase().includes("energy")
  );
  const outputFactor = energyCrunch ? 0.7 : 1.0;
  const lumMods = getLuminaryModifiers(world);

  const hasPvTech = hasTech(world, "high_efficiency_pv");
  const hasStorageTech = hasTech(world, "solid_state_storage");
  const hasTurbineTech = hasTech(world, "cogeneration_turbine");
  const hasCoolingTech = hasTech(world, "liquid_rack_cooling");

  const storedEnergyCells = Math.max(0, world.powerGrid?.storedEnergyCells ?? 0);
  const cellBankMode: EnergyCellBankMode = world.powerGrid?.cellBankMode ?? "peak_shaving";

  const components: PowerComponentLoad[] = [];
  let totalCapacityKw = Math.round(BASE_STREET_TIE_IN_KW * outputFactor);
  let totalDemandKw = 0;

  // Baseline street construction tie-in
  components.push({
    componentId: "grid-tie-in",
    name: "Street Utility Tie-In",
    floor: 1,
    category: "source",
    generationKw: totalCapacityKw,
    drawKw: 0,
    active: true,
    throttled: energyCrunch,
  });

  // Short-term municipal Energy Import Contracts
  let contractedKw = 0;
  for (const contract of world.energyContracts ?? []) {
    if (contract.daysRemaining <= 0) continue;
    contractedKw += contract.kwSupplied;
    totalCapacityKw += contract.kwSupplied;
    components.push({
      componentId: `contract-${contract.id}`,
      name: `${contract.name} (${contract.daysRemaining}d left)`,
      floor: 1,
      category: "source",
      generationKw: contract.kwSupplied,
      drawKw: 0,
      active: true,
      throttled: false,
    });
  }

  // Track both elevator shafts
  for (const car of world.elevators) {
    const moving = Math.abs(car.targetFloor - car.currentFloor) > 0.05 || car.passengers.length > 0;
    const isSecondaryStandby =
      car.id === 1 &&
      !moving &&
      world.rooms.filter((r) => r.developmentState === "operational" && r.floor >= 2).length < 2;
    const drawKw = isSecondaryStandby ? 1 : moving ? 6 : 3;
    totalDemandKw += drawKw;
    components.push({
      componentId: `elevator-${car.id}`,
      name: car.id === 0 ? "West Elevator Car" : "East Elevator Car",
      floor: Math.round(car.currentFloor),
      category: "elevator",
      generationKw: 0,
      drawKw,
      active: !isSecondaryStandby,
      throttled: false,
    });
  }

  // Operational & under-construction rooms
  for (const room of world.rooms) {
    if (room.developmentState === "operational") {
      let genKw = room.powerGenerationKw;
      if (genKw > 0) {
        if (room.kind === "rooftop_solar") {
          if (hasPvTech) genKw = Math.round(genKw * 1.35);
          if (!isDaytime) {
            genKw = Math.round(genKw * (hasStorageTech ? 0.7 : 0.22));
          }
        } else if (room.id === "f5-systems" && !isDaytime) {
          genKw = Math.round(genKw * (hasStorageTech ? 0.75 : 0.45));
        }
        if (hasTurbineTech && (room.kind === "micro_power" || room.id === "f4-grid")) {
          genKw = Math.round(genKw * 1.2);
        }
        genKw = Math.round(genKw * outputFactor * lumMods.powerGenMult);
        totalCapacityKw += genKw;
      }

      let drawKw = room.powerDrawKw;
      if (room.kind === "data_center" && hasCoolingTech) {
        drawKw = Math.max(12, Math.round(drawKw * 0.75));
      }
      totalDemandKw += drawKw;

      const cat: PowerComponentLoad["category"] =
        genKw > 0
          ? "source"
          : room.kind === "data_center" ||
              room.kind === "research_lab" ||
              room.kind === "school"
            ? "sub_basement"
            : room.blueprintCategory;

      components.push({
        componentId: room.id,
        name: room.upgradeLevel > 1 ? `${room.name} (Mk ${room.upgradeLevel === 2 ? "II" : "III"})` : room.name,
        floor: room.floor,
        category: cat,
        generationKw: genKw,
        drawKw,
        active: true,
        throttled: false,
      });
    } else if (room.developmentState === "under_construction" && room.construction) {
      const siteDraw = 2;
      totalDemandKw += siteDraw;
      components.push({
        componentId: room.id,
        name: `${room.name} (Construction)`,
        floor: room.floor,
        category: "utility",
        generationKw: 0,
        drawKw: siteDraw,
        active: true,
        throttled: false,
      });
    }
  }

  // Volatile Luminary parasitic grid surge (e.g. Reckless Overclocker)
  if (lumMods.parasiticDrawKw > 0) {
    totalDemandKw += lumMods.parasiticDrawKw;
    components.push({
      componentId: "luminary-overclock-surge",
      name: "Overclocked Rack Surge (Luminary)",
      floor: 0,
      category: "sub_basement",
      generationKw: 0,
      drawKw: lumMods.parasiticDrawKw,
      active: true,
      throttled: false,
    });
  }

  // Energy Cell Bank active discharge into tower bus
  const rawHeadroomKw = totalCapacityKw - totalDemandKw;
  const kwPerCell = hasStorageTech ? 3.5 : 2.5;
  const maxBankKw = Math.min(75, Math.round(storedEnergyCells * kwPerCell));
  let cellDischargeKw = 0;

  if (storedEnergyCells >= 0.1 && maxBankKw > 0) {
    if (cellBankMode === "always_boost") {
      cellDischargeKw = maxBankKw;
    } else if (cellBankMode === "peak_shaving") {
      if (rawHeadroomKw < 24) {
        cellDischargeKw = Math.min(maxBankKw, Math.max(8, 24 - rawHeadroomKw));
      }
    }
  }

  if (cellDischargeKw > 0) {
    totalCapacityKw += cellDischargeKw;
  }

  components.splice(1, 0, {
    componentId: "energy-cell-bank",
    name: `Energy Cell Bank (${storedEnergyCells.toFixed(1)} cells · ${
      cellBankMode === "always_boost"
        ? "Boost"
        : cellBankMode === "peak_shaving"
          ? "Peak Shave"
          : "Reserve"
    })`,
    floor: 1,
    category: "source",
    generationKw: cellDischargeKw,
    drawKw: 0,
    active: cellDischargeKw > 0,
    throttled: storedEnergyCells < 0.1,
  });

  const availableHeadroomKw = totalCapacityKw - totalDemandKw;
  const utilizationPct =
    totalCapacityKw > 0 ? Math.round((totalDemandKw / totalCapacityKw) * 100) : 100;

  let gridStatus: WorldState["powerGrid"]["gridStatus"] = "nominal";
  if (totalDemandKw > totalCapacityKw) {
    gridStatus = "brownout";
    for (const c of components) {
      if (c.drawKw >= 10 && (c.category === "sub_basement" || c.category === "office")) {
        c.throttled = true;
      }
    }
  } else if (availableHeadroomKw < 15 || utilizationPct >= 82) {
    gridStatus = "tight";
  }

  world.powerGrid = {
    baseTieInKw: BASE_STREET_TIE_IN_KW,
    totalCapacityKw,
    totalDemandKw,
    availableHeadroomKw,
    utilizationPct,
    gridStatus,
    storedEnergyCells: Number(storedEnergyCells.toFixed(2)),
    cellDischargeKw,
    cellBankMode,
    contractedKw,
    components,
  };
}

export function recalcOccupancy(world: WorldState): boolean {
  const operational = getOperationalRooms(world.rooms);
  const beds = operational.reduce((sum, r) => sum + (r.housingBeds || 0), 0);
  world.housingCapacity = Math.max(10, beds);

  const hasPowerPlant = operational.some(
    (r) => r.kind === "micro_power" || r.powerGenerationKw >= 30
  );
  const hasFoodShop = operational.some(
    (r) => r.kind === "shop" && r.sells === "provisions"
  );
  const hasApartments = operational.some(
    (r) => (r.kind === "apartment" || r.kind === "penthouse") && r.floor >= 6
  );

  const prevPhase = world.occupancyPhase;
  if (hasPowerPlant && hasFoodShop && hasApartments) {
    if (world.agents.length >= 35 && operational.length >= 11) {
      world.occupancyPhase = "thriving";
    } else {
      world.occupancyPhase = "open_occupancy";
    }
  } else {
    world.occupancyPhase = "pre_occupancy";
  }

  if (prevPhase === "pre_occupancy" && world.occupancyPhase !== "pre_occupancy") {
    addFloatingEffect(world, BUILDING_WIDTH / 2, 1, "Open for Occupancy!", "#10B981");
    pushChat(world, {
      channel: "civic",
      senderId: null,
      senderName: "Building Council",
      senderRole: "Milestone",
      floor: 1,
      text: `Core power, provisions, and Floor 6 residences are online! Meridian Tower is officially Open for Occupancy (${world.housingCapacity} beds ready).`,
      isAiGenerated: false,
      source: "system",
    });
    return true;
  }
  return false;
}

export function getRequiredPowerForBlueprint(
  room: Room,
  facility?: SubBasementFacilityType
): { drawKw: number; generationKw: number } {
  if (room.kind === "basement_plot" && facility) {
    const bp = SUB_BASEMENT_BLUEPRINTS[facility];
    return { drawKw: bp.powerDrawKw, generationKw: bp.powerGenerationKw };
  }
  return { drawKw: room.powerDrawKw, generationKw: room.powerGenerationKw };
}

export function canPowerSupportBlueprint(
  world: WorldState,
  room: Room,
  facility?: SubBasementFacilityType
): { allowed: boolean; requiredKw: number; availableKw: number; reason?: string } {
  const { drawKw, generationKw } = getRequiredPowerForBlueprint(room, facility);
  if (generationKw > 0 || drawKw <= 0) {
    return {
      allowed: true,
      requiredKw: 0,
      availableKw: world.powerGrid.availableHeadroomKw,
    };
  }
  const availableKw = world.powerGrid.availableHeadroomKw;
  if (availableKw < drawKw) {
    return {
      allowed: false,
      requiredKw: drawKw,
      availableKw,
      reason: `Needs ${drawKw} kW free grid capacity (${Math.max(0, availableKw)} kW available). Build a Micro-Power Unit or Grid Expansion first.`,
    };
  }
  return { allowed: true, requiredKw: drawKw, availableKw };
}

export function computeCouncilProjectQueue(world: WorldState): CouncilProjectItem[] {
  recalcPowerGrid(world);
  const sub = getSubBasementStats(world);
  const operational = getOperationalRooms(world.rooms);
  const hasFoodShop = operational.some((r) => r.kind === "shop" && r.sells === "provisions");
  const hasHardware = operational.some((r) => r.id === "f2-hardware");
  const hasApartments = operational.some((r) => r.kind === "apartment" && r.floor >= 6);
  const hasCouncilHall = operational.some((r) => r.id === "f8-council");
  const hasChildren = world.agents.some((a) => a.lifeStage !== "adult");
  const housingPressure = world.agents.length / Math.max(1, world.housingCapacity);
  const headroom = world.powerGrid.availableHeadroomKw;

  const items: CouncilProjectItem[] = [];

  // Track which B1 facilities are already built or under construction
  const activeB1Types = new Set<SubBasementFacilityType>(
    world.rooms
      .filter((r) => r.developmentState === "under_construction" && r.construction?.targetFacility)
      .map((r) => r.construction!.targetFacility!)
  );

  let assignedVaultPlan = false;
  const openVaults = world.rooms.filter(
    (r) => r.kind === "basement_plot" && r.developmentState === "raw_shell"
  );

  // Suggest smart B1 vault allocations for open sub-basement bays
  const vaultProposals: Array<{
    vault: Room;
    facility: SubBasementFacilityType;
    score: number;
    reason: string;
  }> = [];

  for (const vault of openVaults) {
    let facility: SubBasementFacilityType | null = null;
    let score = 45;
    let reason = "Sub-basement expansion";

    if (
      sub.microPower === 0 &&
      !activeB1Types.has("micro_power") &&
      !vaultProposals.some((v) => v.facility === "micro_power")
    ) {
      facility = "micro_power";
      score = 120;
      reason = "Essential +65 kW core generator to power tower systems";
    } else if (
      sub.labs === 0 &&
      !activeB1Types.has("research_lab") &&
      !vaultProposals.some((v) => v.facility === "research_lab")
    ) {
      facility = "research_lab";
      score = operational.length >= 6 ? 78 : 54;
      reason = "Boosts building productivity +14% & efficiency breakthroughs";
    } else if (
      sub.dataCenters === 0 &&
      !activeB1Types.has("data_center") &&
      !vaultProposals.some((v) => v.facility === "data_center")
    ) {
      facility = "data_center";
      score = operational.length >= 8 ? 84 : 62;
      reason = "High-yield compute core (+18% trade) — requires 45 kW free grid";
    } else if (
      sub.schools === 0 &&
      !activeB1Types.has("school") &&
      !vaultProposals.some((v) => v.facility === "school")
    ) {
      facility = "school";
      score = hasChildren ? 88 : operational.length >= 7 ? 64 : 42;
      reason = hasChildren
        ? "Educates growing little residents in Meridian Tower"
        : "Prepares youth academy for upcoming tower families";
    } else if (
      headroom < 25 &&
      sub.microPower < 2 &&
      !activeB1Types.has("micro_power") &&
      !vaultProposals.some((v) => v.facility === "micro_power")
    ) {
      facility = "micro_power";
      score = 96;
      reason = "Adds +65 kW auxiliary power headroom for high-draw facilities";
    }

    if (facility) {
      assignedVaultPlan = true;
      vaultProposals.push({ vault, facility, score, reason });
    }
  }
  void assignedVaultPlan;

  // Include active builds first
  for (const room of world.rooms) {
    if (room.developmentState === "under_construction" && room.construction) {
      const fac = room.construction.targetFacility;
      const bp = fac ? SUB_BASEMENT_BLUEPRINTS[fac] : null;
      const power = getRequiredPowerForBlueprint(room, fac);
      items.push({
        roomId: room.id,
        roomName: bp ? `${bp.label} (${room.name})` : room.name,
        floor: room.floor,
        category: room.blueprintCategory,
        targetFacility: fac,
        priorityScore: 200,
        reason: `Active build (${Math.round(room.construction.progress)}%) · ${room.construction.proposedBy}`,
        requiredKw: power.drawKw,
        generationKw: power.generationKw,
        blockedByPower: false,
        status: "active",
      });
    }
  }

  // Add open B1 proposals
  for (const vp of vaultProposals) {
    const bp = SUB_BASEMENT_BLUEPRINTS[vp.facility];
    const check = canPowerSupportBlueprint(world, vp.vault, vp.facility);
    items.push({
      roomId: vp.vault.id,
      roomName: `${bp.label} (${vp.vault.name})`,
      floor: 0,
      category: vp.facility === "micro_power" ? "utility" : "sub_basement",
      targetFacility: vp.facility,
      priorityScore: vp.score,
      reason: vp.reason,
      requiredKw: bp.powerDrawKw,
      generationKw: bp.powerGenerationKw,
      blockedByPower: !check.allowed,
      status: check.allowed ? "queued" : "blocked_power",
    });
  }

  // Score undeveloped F2-F8 bays
  for (const room of world.rooms) {
    if (room.developmentState !== "raw_shell" || room.kind === "basement_plot") continue;

    let score = 35;
    let reason = room.subtitle;

    // Power expansion bays & Rooftop Solar jump up whenever headroom is tight or Data Center is blocked
    const dataCenterBlocked =
      sub.dataCenters === 0 && headroom < SUB_BASEMENT_BLUEPRINTS.data_center.powerDrawKw;
    const operationalSolarCount = operational.filter((r) => r.kind === "rooftop_solar").length;
    if (room.kind === "rooftop_solar") {
      if (headroom < 24 || world.powerGrid.gridStatus !== "nominal") {
        score = 108;
        reason = `Clean rooftop PV (+${room.powerGenerationKw} kW) relieves tight grid load`;
      } else if (sub.microPower >= 1 && operationalSolarCount === 0) {
        score = 92;
        reason = `First Rooftop Solar array (+${room.powerGenerationKw} kW) builds surplus for Data Center`;
      } else if (dataCenterBlocked) {
        score = 90;
        reason = `Adds +${room.powerGenerationKw} kW solar to clear Data Center headroom`;
      } else {
        score = 64;
        reason = `Adds +${room.powerGenerationKw} kW sunlit rooftop power capacity`;
      }
    } else if (room.powerGenerationKw > 0) {
      if (headroom < 18 || world.powerGrid.gridStatus !== "nominal") {
        score = 104;
        reason = `Grid headroom low (${headroom} kW) · Adds +${room.powerGenerationKw} kW capacity`;
      } else if (dataCenterBlocked && operational.length >= 6) {
        score = 86;
        reason = `Expands grid +${room.powerGenerationKw} kW to unlock Data Center (45 kW)`;
      } else {
        score = 58;
        reason = `Adds +${room.powerGenerationKw} kW clean tower power capacity`;
      }
    } else if (room.id === "f2-grocer") {
      score = !hasFoodShop ? 98 : 66;
      reason = !hasFoodShop
        ? "Essential rations counter needed to open tower for occupancy"
        : "Expands daily food supply";
    } else if (room.id === "f6-west" || room.id === "f6-east" || room.id === "f6-central-a" || room.id === "f6-central-b") {
      if (!hasApartments) {
        score = room.id === "f6-west" ? 95 : 70;
        reason = "First residential suites required to open for occupancy (+30 beds)";
      } else if (housingPressure >= 0.72) {
        score = 92;
        reason = `Occupancy near capacity (${world.agents.length}/${world.housingCapacity}) · Adds +${room.housingBeds} beds`;
      } else {
        score = 52;
        reason = `Adds +${room.housingBeds} affordable apartments for growth`;
      }
    } else if (room.id === "f2-hardware") {
      score = !hasHardware ? 84 : 58;
      reason = "Supplies raw materials to accelerate further tower construction";
    } else if (room.id === "f2-noodle") {
      score = operational.length >= 5 ? 74 : 56;
      reason = "Hot meals & neighborhood social hub on Floor 2";
    } else if (room.id === "f8-council") {
      score = !hasCouncilHall && world.agents.length >= 16 ? 82 : 48;
      reason = "Permanent Floor 8 governance & election chamber";
    } else if (room.id === "f5-hydro") {
      score = world.agents.length >= 18 ? 76 : 50;
      reason = "Vertical farming secures food supply for larger population";
    } else if (room.blueprintCategory === "housing") {
      score = housingPressure >= 0.75 ? 85 : 40;
      reason = `Expands upper-floor housing (+${room.housingBeds} beds)`;
    } else if (room.blueprintCategory === "commerce") {
      score = operational.length >= 6 ? 60 : 44;
      reason = "Broadens arcade retail & resident employment";
    } else if (room.blueprintCategory === "office") {
      score = operational.length >= 8 ? 62 : 42;
      reason = "Creates skilled office jobs & credit flow";
    }

    const check = canPowerSupportBlueprint(world, room);
    items.push({
      roomId: room.id,
      roomName: room.name,
      floor: room.floor,
      category: room.blueprintCategory,
      priorityScore: score,
      reason,
      requiredKw: room.powerDrawKw,
      generationKw: room.powerGenerationKw,
      blockedByPower: !check.allowed,
      status: check.allowed ? "queued" : "blocked_power",
    });
  }

  // Sort: active first, then highest priorityScore (keeping blocked_power visible with clear badge!)
  items.sort((a, b) => {
    if (a.status === "active" && b.status !== "active") return -1;
    if (b.status === "active" && a.status !== "active") return 1;
    return b.priorityScore - a.priorityScore;
  });

  return items.slice(0, 12);
}

export interface CreateAgentOptions {
  name?: string;
  gender?: Gender;
  role?: AgentRole;
  traits?: PersonalityTraits;
  bio?: string;
  startingCredits?: number;
  ageDays?: number;
  homeRoomId?: string;
  workRoomId?: string;
  parentIds?: string[];
  isFounder?: boolean;
  councilRole?: string | null;
}

export function createAgent(
  rooms: Room[],
  existingNames: Set<string>,
  opts: CreateAgentOptions = {}
): Agent {
  const gender: Gender = opts.gender ?? pickGender();
  const ageDays = opts.ageDays ?? Math.round(randRange(22, 48));
  const growth = computeGrowthScale(ageDays);
  const isChild = growth.lifeStage !== "adult";

  const adultRoles: AgentRole[] = [
    "Office Worker",
    "Office Worker",
    "Merchant",
    "Merchant",
    "Artisan",
    "Artisan",
    "Broker",
    "Civic Organizer",
    "Researcher",
    "Educator",
    "Freelancer",
    "Landlord",
  ];
  const role: AgentRole = isChild ? "Child" : opts.role ?? pick(adultRoles);

  const traits: PersonalityTraits = opts.traits ?? {
    ambition: Math.round(randRange(20, 92)),
    altruism: Math.round(randRange(18, 92)),
    sociability: Math.round(randRange(25, 92)),
    riskAppetite: Math.round(randRange(15, 88)),
    conscientiousness: Math.round(randRange(30, 94)),
  };

  let name = opts.name?.trim();
  if (!name) {
    for (let i = 0; i < 24; i++) {
      const candidate = `${pickFirstNameForGender(gender)} ${pick(LAST_NAMES)}`;
      if (!existingNames.has(candidate)) {
        name = candidate;
        break;
      }
    }
    if (!name) {
      name = `${pickFirstNameForGender(gender)} ${pick(LAST_NAMES)} #${existingNames.size + 1}`;
    }
  }
  existingNames.add(name);

  const baseCreditsByRole: Record<AgentRole, number> = {
    Landlord: randRange(290, 420),
    Broker: randRange(200, 320),
    Merchant: randRange(155, 240),
    Researcher: randRange(145, 220),
    Educator: randRange(125, 190),
    "Office Worker": randRange(115, 185),
    Artisan: randRange(120, 195),
    "Civic Organizer": randRange(105, 165),
    Freelancer: randRange(95, 175),
    Child: randRange(8, 22),
  };

  const credits = Math.round(opts.startingCredits ?? baseCreditsByRole[role]);
  const home =
    (opts.homeRoomId ? rooms.find((r) => r.id === opts.homeRoomId) : undefined) ??
    pickHomeRoom(rooms, role, credits);
  const work =
    (opts.workRoomId ? rooms.find((r) => r.id === opts.workRoomId) : undefined) ??
    (isChild ? home : pickWorkRoom(rooms, role));
  const colors = ROLE_COAT_COLORS[role];
  const faction = assignFaction(traits, role);

  const startInHome = isChild || Math.random() < 0.35;
  const startRoom = startInHome ? home : work;
  const startX = startRoom.x + randRange(26, Math.max(32, startRoom.width - 26));

  const agent: Agent = {
    id: uid("ag"),
    name,
    gender,
    lifeStage: growth.lifeStage,
    ageDays,
    growthScale: growth.growthScale,
    educationLevel: isChild ? Math.round(randRange(10, 35)) : Math.round(randRange(52, 88)),
    partnerId: null,
    parentIds: opts.parentIds ?? [],
    childrenIds: [],
    relationships: {},
    isFounder: opts.isFounder ?? false,
    councilRole: opts.councilRole ?? null,
    civicContribution: opts.isFounder ? 15 : 0,
    role,
    faction,
    socialClass: "Worker",
    coatColor: colors.coat,
    accentColor: colors.accent,
    skinTone: pick(SKIN_TONES),
    hairColor: pick(HAIR_COLORS),
    traits,
    bio: opts.bio?.trim() || "",
    floor: startRoom.floor,
    x: startX,
    targetFloor: startRoom.floor,
    targetX: startX,
    currentRoomId: startRoom.id,
    targetRoomId: startRoom.id,
    homeRoomId: home.id,
    workRoomId: work.id,
    elevatorId: null,
    state: isChild ? "socializing" : "working",
    walkPhase: Math.random() * Math.PI * 2,
    facing: Math.random() < 0.5 ? 1 : -1,
    credits,
    dailyIncome: 0,
    netWorth: credits,
    inventory: {
      provisions: isChild ? 2 : opts.isFounder ? 6 : Math.floor(randRange(3, 5)),
      materials: isChild ? 0 : opts.isFounder ? 4 : Math.floor(randRange(1, 3)),
      energy: isChild ? 0 : Math.floor(randRange(1, 3)),
      luxuries: role === "Landlord" || role === "Broker" ? 1 : 0,
    },
    hunger: Math.round(randRange(72, 96)),
    rest: Math.round(randRange(70, 96)),
    morale: Math.round(randRange(70, 90)),
    tradesToday: 0,
    recentTrades: [],
    speechText: null,
    speechTimer: 0,
  };

  agent.netWorth = computeNetWorth(agent, BASE_PRICES);
  return agent;
}

export function pushChat(
  world: WorldState,
  msg: Omit<ChatMessage, "id" | "day" | "timeLabel">
): void {
  world.chatLog.unshift({
    id: uid("chat"),
    day: world.day,
    timeLabel: formatTimeOfDay(world.minutesOfDay),
    ...msg,
  });
  if (world.chatLog.length > 180) {
    world.chatLog.length = 180;
  }
}

export function addFloatingEffect(
  world: WorldState,
  x: number,
  floor: number,
  text: string,
  color: string
): void {
  world.floatingEffects.push({
    id: uid("fx"),
    x,
    floor,
    text,
    color,
    life: 1,
  });
  if (world.floatingEffects.length > 48) {
    world.floatingEffects.shift();
  }
}

export function createInitialWorld(): WorldState {
  const rooms = createInitialRooms();
  const elevators = createInitialElevators();
  const names = new Set<string>();
  const agents: Agent[] = [];
  const councilMemberIds: string[] = [];

  const stagingRoom = rooms.find((r) => r.id === "f1-staging") ?? rooms[0];
  const parcelRoom = rooms.find((r) => r.id === "f1-parcel") ?? rooms[0];
  const microPowerSite = rooms.find((r) => r.id === "b1-west");

  // Initialize with the 10 Founding Citizens (3 Founding Councilors + 7 skilled workers)
  for (const profile of FOUNDING_CREW_PROFILES) {
    const founder = createAgent(rooms, names, {
      name: profile.name,
      gender: profile.gender,
      role: profile.role,
      traits: { ...profile.traits },
      bio: profile.bio,
      startingCredits: profile.startingCredits,
      homeRoomId: stagingRoom.id,
      workRoomId: parcelRoom.id,
      isFounder: true,
      councilRole: profile.councilSeat,
    });
    if (profile.councilSeat) {
      councilMemberIds.push(founder.id);
    }
    agents.push(founder);
  }

  // Seed friendly working rapport among the founding crew
  for (let i = 0; i < agents.length; i++) {
    for (let j = i + 1; j < agents.length; j++) {
      const bond = Math.round(randRange(26, 48));
      agents[i].relationships[agents[j].id] = bond;
      agents[j].relationships[agents[i].id] = bond;
    }
  }

  // Send the skilled engineers & artisans down to B1 to begin assembling the Micro-Power Unit!
  if (microPowerSite) {
    const initialBuilders = agents.filter(
      (a) => a.role === "Artisan" || a.name === "Kael Okafor"
    );
    for (const b of initialBuilders) {
      b.floor = 0;
      b.targetFloor = 0;
      b.currentRoomId = microPowerSite.id;
      b.targetRoomId = microPowerSite.id;
      b.x = microPowerSite.x + randRange(34, microPowerSite.width - 34);
      b.targetX = b.x;
      b.state = "building";
    }
  }

  // Seat Founding Council Chair & Steward in Founders' Staging Hall reviewing blueprints
  const chair = agents.find((a) => a.councilRole === "Council Chair");
  if (chair) {
    chair.floor = 1;
    chair.targetFloor = 1;
    chair.currentRoomId = stagingRoom.id;
    chair.targetRoomId = stagingRoom.id;
    chair.x = stagingRoom.x + stagingRoom.width * 0.45;
    chair.targetX = chair.x;
    chair.state = "council";
  }

  // One night-shift founder catches brief rest in Staging Hall so sleeping ('z') can be observed
  const restingFounder = agents.find((a) => a.name === "Rowan Reyes");
  if (restingFounder) {
    restingFounder.floor = 1;
    restingFounder.targetFloor = 1;
    restingFounder.currentRoomId = stagingRoom.id;
    restingFounder.targetRoomId = stagingRoom.id;
    restingFounder.x = stagingRoom.x + 56;
    restingFounder.targetX = restingFounder.x;
    restingFounder.state = "sleeping";
    restingFounder.rest = 64;
  }

  const world: WorldState = {
    day: 1,
    minutesOfDay: 8 * 60 + 15,
    totalTicks: 0,
    socialStructure: "Open Market Commons",
    occupancyPhase: "pre_occupancy",
    housingCapacity: 12,
    powerGrid: {
      baseTieInKw: BASE_STREET_TIE_IN_KW,
      totalCapacityKw: BASE_STREET_TIE_IN_KW,
      totalDemandKw: 0,
      availableHeadroomKw: BASE_STREET_TIE_IN_KW,
      utilizationPct: 0,
      gridStatus: "nominal",
      storedEnergyCells: 8,
      cellDischargeKw: 0,
      cellBankMode: "peak_shaving",
      contractedKw: 0,
      components: [],
    },
    energyContracts: [],
    taxPolicy: {
      individualRate: 0.1,
      businessRate: 0.12,
    },
    allocations: {
      infrastructure: 25,
      research: 20,
      production: 20,
      consumerGoods: 20,
      education: 15,
    },
    treasury: {
      materials: 24,
      provisions: 18,
      energyCells: 8,
      luxuries: 4,
      today: createEmptyLedgerDay(1),
      ledgerHistory: [],
    },
    research: {
      activeTechId: "high_efficiency_pv",
      userDirected: false,
      completedTechIds: [],
      progressByTech: {
        high_efficiency_pv: 6,
      },
      rpRatePerDay: 24,
      rpSources: {
        labs: 18,
        dataCenter: 0,
        allocation: 6,
        luminary: 0,
      },
      labLog: [
        {
          id: uid("rlog"),
          day: 1,
          timeLabel: "08:15",
          techId: "high_efficiency_pv",
          title: "Initial R&D Charter",
          detail:
            "Founding engineering team queued Perovskite Rooftop Solar to prepare the roof deck for high-yield clean power.",
          author: "Nadia Chen",
        },
      ],
    },
    council: {
      memberIds: councilMemberIds,
      seatLimit: 3,
      termNumber: 1,
      isFoundingCharter: true,
      lastPlanningDay: 1,
      nextPlanningDay: 2,
      lastElectionDay: 0,
      nextElectionDay: 5,
      planningSummary:
        "Founding Council prioritized the B1 Micro-Power Unit (+65 kW) first, followed by West Rooftop Solar (+35 kW), Floor 2 Provisions, and Floor 6 West Commons Flats.",
      projectQueue: [],
      electionHistory: [],
    },
    lastGovernanceDay: 1,
    taxRate: 0.1,
    treasuryCredits: 920,
    researchPoints: 6,
    computeYieldToday: 0,
    marketPrices: { ...BASE_PRICES },
    marketSupply: {
      provisions: 68,
      materials: 82,
      energy: 54,
      luxuries: 18,
    },
    gdpToday: 0,
    tradeVolumeToday: 0,
    tradeCountToday: 0,
    rooms,
    elevators,
    agents,
    dropPointCrates: [],
    activeEvents: [],
    chatLog: [],
    history: [],
    socialHistory: [
      {
        id: uid("soc"),
        day: 1,
        from: "Open Market Commons",
        to: "Open Market Commons",
        reason:
          "10 founding citizens established the Meridian Tower Charter on a 20 kW street tie-in with an 8-cell Energy Bank.",
      },
    ],
    floatingEffects: [],
    autoGrowPopulation: true,
  };

  recalcPowerGrid(world);
  recalcOccupancy(world);
  recalcSocialClasses(world);
  world.council.projectQueue = computeCouncilProjectQueue(world);

  const classCounts = countClasses(world.agents);
  const baseline: EconomicSnapshot = {
    day: 0,
    population: world.agents.length,
    gdp: 180,
    tradeVolume: 90,
    tradeCount: 6,
    gini: Number(computeGini(world.agents).toFixed(3)),
    avgMorale: Math.round(
      world.agents.reduce((s, a) => s + a.morale, 0) / Math.max(1, world.agents.length)
    ),
    totalCredits: Math.round(world.agents.reduce((s, a) => s + a.credits, 0)),
    prices: { ...world.marketPrices },
    classCounts,
    socialStructure: world.socialStructure,
  };
  world.history.push(baseline);

  pushChat(world, {
    channel: "civic",
    senderId: null,
    senderName: "Founding Council",
    senderRole: "Charter Day 1",
    floor: 1,
    text: `10 founding citizens arrived at Meridian Tower (20 kW street tie-in, 12 staging beds). Priority #1 is the B1 Micro-Power Unit (+65 kW) so commerce, Floor 6 flats, and eventually the 45 kW Data Center can come online.`,
    isAiGenerated: false,
    source: "system",
  });

  return world;
}

export function countClasses(agents: Agent[]): Record<SocialClass, number> {
  const counts: Record<SocialClass, number> = {
    Elite: 0,
    Merchant: 0,
    Worker: 0,
    Precariat: 0,
  };
  for (const a of agents) {
    counts[a.socialClass] += 1;
  }
  return counts;
}

export function getSubBasementStats(world: WorldState) {
  const microPower = world.rooms.filter(
    (r) => r.kind === "micro_power" && r.developmentState === "operational"
  ).length;
  const labs = world.rooms.filter(
    (r) => r.kind === "research_lab" && r.developmentState === "operational"
  ).length;
  const dataCenters = world.rooms.filter(
    (r) => r.kind === "data_center" && r.developmentState === "operational"
  ).length;
  const schools = world.rooms.filter(
    (r) => r.kind === "school" && r.developmentState === "operational"
  ).length;
  const underConstruction = world.rooms.filter(
    (r) => r.floor === 0 && r.developmentState === "under_construction"
  ).length;
  const openPlots = world.rooms.filter(
    (r) => r.kind === "basement_plot" && r.developmentState === "raw_shell"
  ).length;
  return { microPower, labs, dataCenters, schools, underConstruction, openPlots };
}

export function getBuildingDevelopmentStats(world: WorldState) {
  const totalBays = world.rooms.length;
  const operational = world.rooms.filter((r) => r.developmentState === "operational").length;
  const underConstruction = world.rooms.filter(
    (r) => r.developmentState === "under_construction"
  ).length;
  const rawShells = world.rooms.filter((r) => r.developmentState === "raw_shell").length;
  return { totalBays, operational, underConstruction, rawShells };
}

export function getActiveModifiers(world: WorldState) {
  const sub = getSubBasementStats(world);
  const allocMults = getAllocationMultipliers(world.allocations);
  const lumMods = getLuminaryModifiers(world);
  const brownoutPenalty = world.powerGrid.gridStatus === "brownout" ? 0.62 : 1.0;
  let prod = (1 + sub.labs * 0.14) * brownoutPenalty * allocMults.production;
  let rent = SOCIAL_STRUCTURES[world.socialStructure].rentFactor;
  let trade =
    (world.socialStructure === "Merchant Syndicate" ? 1.2 : 1) *
    (1 + sub.dataCenters * 0.18) *
    (hasTech(world, "algorithmic_logistics") ? 1.2 : 1) *
    lumMods.tradeMult *
    (world.powerGrid.gridStatus === "brownout" ? 0.8 : 1);
  let moralePerDay =
    (sub.schools > 0 ? 1.5 : 0) +
    (world.powerGrid.gridStatus === "brownout" ? -3.5 : 0) +
    lumMods.moraleDeltaPerDay;
  const priceMult: Record<MarketCommodity, number> = {
    provisions: lumMods.priceInflationMult,
    materials: lumMods.priceInflationMult,
    energy: lumMods.priceInflationMult,
    luxuries: lumMods.priceInflationMult,
  };

  for (const ev of world.activeEvents) {
    prod *= ev.productionMultiplier;
    rent *= ev.rentMultiplier;
    trade *= ev.tradeActivityMultiplier;
    moralePerDay += ev.moraleDeltaPerDay;
    for (const k of ["provisions", "materials", "energy", "luxuries"] as const) {
      if (ev.priceMultiplier[k] !== undefined) {
        priceMult[k] *= ev.priceMultiplier[k]!;
      }
    }
  }

  return { prod, rent, trade, moralePerDay, priceMult };
}

export function startRoomProject(
  world: WorldState,
  roomId: string,
  proposerName = "Building Council",
  facility?: SubBasementFacilityType
): { ok: boolean; room?: Room; reason?: string } {
  const room = world.rooms.find((r) => r.id === roomId);
  if (!room || room.developmentState !== "raw_shell") {
    return { ok: false, reason: "Bay is not an undeveloped shell." };
  }

  if (room.kind === "basement_plot" && !facility) {
    return { ok: false, reason: "Select a Sub-Basement facility blueprint first." };
  }

  recalcPowerGrid(world);
  const powerCheck = canPowerSupportBlueprint(world, room, facility);
  if (!powerCheck.allowed) {
    return { ok: false, reason: powerCheck.reason };
  }

  const bp = facility ? SUB_BASEMENT_BLUEPRINTS[facility] : null;
  const prefabDiscount = hasTech(world, "modular_prefab") ? 0.8 : 1.0;
  const creditsReq = Math.max(
    40,
    Math.round((bp ? bp.creditsRequired : room.buildCreditsRequired) * prefabDiscount)
  );
  const materialsReq = Math.max(
    2,
    Math.round((bp ? bp.materialsRequired : room.buildMaterialsRequired) * prefabDiscount)
  );

  room.developmentState = "under_construction";
  if (bp) {
    room.subtitle = `Under construction · ${bp.label}`;
    room.powerGenerationKw = bp.powerGenerationKw;
    room.powerDrawKw = bp.powerDrawKw;
    room.buildCreditsRequired = creditsReq;
    room.buildMaterialsRequired = materialsReq;
  }

  // Draw initial seed allocation from Treasury with proper accounting
  const seedCredits = Math.min(creditsReq, 30, Math.max(0, world.treasuryCredits - 40));
  const seedMaterials = Math.min(materialsReq, 2, Math.floor(world.treasury.materials));
  if (seedCredits > 0) {
    world.treasuryCredits -= seedCredits;
    world.treasury.today.constructionOut += seedCredits;
    syncLedgerNet(world.treasury.today);
  }
  if (seedMaterials > 0) {
    world.treasury.materials -= seedMaterials;
  }

  room.construction = {
    targetFacility: facility,
    progress: 6,
    creditsInvested: seedCredits,
    creditsRequired: creditsReq,
    materialsInvested: seedMaterials,
    materialsRequired: materialsReq,
    proposedBy: proposerName,
    startedDay: world.day,
    completedDay: null,
  };

  // Rally available builders to the new site
  const candidates = world.agents
    .filter(
      (a) =>
        a.lifeStage === "adult" &&
        a.state !== "sleeping" &&
        a.state !== "building" &&
        a.elevatorId === null &&
        (a.role === "Artisan" ||
          a.role === "Researcher" ||
          a.role === "Civic Organizer" ||
          a.isFounder ||
          a.traits.conscientiousness > 58)
    )
    .slice(0, 4);

  for (const c of candidates) {
    c.targetRoomId = room.id;
    c.targetFloor = room.floor;
    c.targetX = room.x + randRange(28, Math.max(34, room.width - 28));
    c.state = "building";
  }

  const label = bp ? bp.label : room.name;
  recalcPowerGrid(world);
  world.council.projectQueue = computeCouncilProjectQueue(world);

  addFloatingEffect(
    world,
    room.x + room.width / 2,
    room.floor,
    `Building ${label}`,
    bp?.accentColor ?? "#F59E0B"
  );
  pushChat(world, {
    channel: "civic",
    senderId: null,
    senderName: proposerName,
    senderRole: `${formatFloorShort(room.floor)} Build`,
    floor: room.floor,
    text: `Construction launched on ${label} (${formatFloorShort(room.floor)})${
      powerCheck.requiredKw > 0
        ? ` · Reserves ${powerCheck.requiredKw} kW.`
        : room.powerGenerationKw > 0
          ? ` · Adds +${room.powerGenerationKw} kW power.`
          : "."
    }`,
    isAiGenerated: false,
    source: "system",
  });

  return { ok: true, room };
}

// Backwards-compatible wrapper for Sub-Basement controls
export function startSubBasementProject(
  world: WorldState,
  roomId: string,
  facility: SubBasementFacilityType,
  proposerName = "Building Council"
): { ok: boolean; room?: Room; reason?: string } {
  return startRoomProject(world, roomId, proposerName, facility);
}

export function sponsorRoomProject(world: WorldState, roomId: string): Room | null {
  const room = world.rooms.find(
    (r) => r.id === roomId && r.developmentState === "under_construction" && r.construction
  );
  if (!room || !room.construction) return null;

  const c = room.construction;
  c.creditsInvested = Math.min(
    c.creditsRequired,
    c.creditsInvested + Math.round(c.creditsRequired * 0.28)
  );
  c.materialsInvested = Math.min(
    c.materialsRequired,
    c.materialsInvested + Math.ceil(c.materialsRequired * 0.28)
  );
  c.progress = Math.min(100, c.progress + 28);

  const label = c.targetFacility ? SUB_BASEMENT_BLUEPRINTS[c.targetFacility].label : room.name;
  addFloatingEffect(world, room.x + room.width / 2, room.floor, `+28% ${label}`, "#F59E0B");

  if (c.progress >= 100) {
    completeRoomProject(world, room);
  }
  return room;
}

export const sponsorSubBasementProject = sponsorRoomProject;

function completeRoomProject(world: WorldState, room: Room): void {
  if (!room.construction) return;
  const facility = room.construction.targetFacility;
  const bp = facility ? SUB_BASEMENT_BLUEPRINTS[facility] : null;

  if (bp && facility) {
    const existingSameCount = world.rooms.filter(
      (r) => r.kind === facility && r.developmentState === "operational"
    ).length;
    room.kind = facility;
    room.name = bp.defaultNames[existingSameCount % bp.defaultNames.length];
    if (existingSameCount >= bp.defaultNames.length) {
      room.name = `${bp.label} #${existingSameCount + 1}`;
    }
    room.subtitle = bp.subtitle;
    room.powerGenerationKw = bp.powerGenerationKw;
    room.powerDrawKw = bp.powerDrawKw;

    if (facility === "micro_power") {
      room.produces = "energy";
      room.stock = 35;
      world.marketSupply.energy = Math.min(400, world.marketSupply.energy + 35);
    } else if (facility === "research_lab") {
      room.produces = "materials";
      room.stock = 20;
    } else if (facility === "data_center") {
      room.stock = 0;
    } else if (facility === "school") {
      room.stock = 0;
    }
  }

  room.developmentState = "operational";
  room.construction = {
    ...room.construction,
    progress: 100,
    creditsInvested: room.construction.creditsRequired,
    materialsInvested: room.construction.materialsRequired,
    completedDay: world.day,
  };

  // Reassign matching staff / move founders out of temporary F1 Staging Hall into real apartments
  const adults = world.agents.filter((a) => a.lifeStage === "adult");
  if (room.kind === "apartment" || room.kind === "penthouse") {
    const inStaging = adults.filter((a) => a.homeRoomId === "f1-staging").slice(0, room.housingBeds);
    for (const resident of inStaging) {
      resident.homeRoomId = room.id;
    }
  } else if (room.kind === "micro_power") {
    const eng = adults
      .filter((a) => a.role === "Researcher" || a.role === "Artisan")
      .slice(0, 2);
    for (const e of eng) e.workRoomId = room.id;
  } else if (room.kind === "research_lab") {
    const researchers = adults
      .filter((a) => a.role === "Researcher" || a.role === "Artisan")
      .slice(0, 3);
    for (const r of researchers) {
      r.role = "Researcher";
      r.coatColor = ROLE_COAT_COLORS.Researcher.coat;
      r.accentColor = ROLE_COAT_COLORS.Researcher.accent;
      r.workRoomId = room.id;
    }
  } else if (room.kind === "data_center") {
    const ops = adults
      .filter((a) => a.role === "Broker" || a.role === "Office Worker" || a.role === "Researcher")
      .slice(0, 4);
    for (const o of ops) o.workRoomId = room.id;
  } else if (room.kind === "school") {
    const eds = adults
      .filter((a) => a.role === "Educator" || a.traits.altruism >= 75)
      .slice(0, 2);
    for (const ed of eds) {
      ed.role = "Educator";
      ed.coatColor = ROLE_COAT_COLORS.Educator.coat;
      ed.accentColor = ROLE_COAT_COLORS.Educator.accent;
      ed.workRoomId = room.id;
    }
  } else if (room.kind === "shop") {
    const merchants = adults
      .filter((a) => a.role === "Merchant" && a.workRoomId === "f1-parcel")
      .slice(0, 2);
    for (const m of merchants) m.workRoomId = room.id;
  } else if (room.kind === "office") {
    const officeStaff = adults
      .filter(
        (a) =>
          (a.role === "Office Worker" || a.role === "Broker" || a.role === "Researcher") &&
          a.workRoomId === "f1-parcel"
      )
      .slice(0, 2);
    for (const o of officeStaff) o.workRoomId = room.id;
  }

  for (const a of world.agents) {
    a.morale = clamp(a.morale + 4, 0, 100);
    if (a.currentRoomId === room.id && a.state === "building") {
      a.civicContribution = (a.civicContribution ?? 0) + 8;
      a.state = "working";
    }
  }

  recalcPowerGrid(world);
  recalcOccupancy(world);
  world.council.projectQueue = computeCouncilProjectQueue(world);

  const powerNote =
    room.powerGenerationKw > 0
      ? ` (+${room.powerGenerationKw} kW added · Grid: ${world.powerGrid.totalDemandKw}/${world.powerGrid.totalCapacityKw} kW)`
      : room.powerDrawKw > 0
        ? ` (Draws ${room.powerDrawKw} kW)`
        : "";

  addFloatingEffect(
    world,
    room.x + room.width / 2,
    room.floor,
    `Opened: ${room.name}!`,
    bp?.accentColor ?? "#10B981"
  );
  pushChat(world, {
    channel: "civic",
    senderId: null,
    senderName: "Building Council",
    senderRole: `${formatFloorShort(room.floor)} Complete`,
    floor: room.floor,
    text: `${room.name} is now operational!${powerNote}`,
    isAiGenerated: false,
    source: "system",
  });
}

function updateBuildingProjects(world: WorldState): void {
  const activeBuilds = world.rooms.filter((r) => r.developmentState === "under_construction");
  const maxConcurrent = world.agents.length >= 18 ? 2 : 1;

  // Launch next prioritized unblocked project from the Council Queue if slots are free
  if (activeBuilds.length < maxConcurrent) {
    world.council.projectQueue = computeCouncilProjectQueue(world);
    const nextProject = world.council.projectQueue.find(
      (item) => item.status === "queued" && !item.blockedByPower
    );
    if (nextProject && (activeBuilds.length === 0 || Math.random() < 0.24)) {
      startRoomProject(
        world,
        nextProject.roomId,
        "Building Council",
        nextProject.targetFacility
      );
    }
  }

  const timeLabel = formatTimeOfDay(world.minutesOfDay);
  for (const site of world.rooms.filter(
    (r) => r.developmentState === "under_construction" && r.construction
  )) {
    const c = site.construction!;
    const workersHere = world.agents.filter(
      (a) =>
        a.currentRoomId === site.id &&
        a.elevatorId === null &&
        a.lifeStage === "adult" &&
        a.state === "building"
    );

    // Ensure at least 2 awake builders head to an unstaffed active site during daytime
    const hour = world.minutesOfDay / 60;
    if (workersHere.length === 0 && hour >= 6.5 && hour < 21.5) {
      const standby = world.agents
        .filter(
          (a) =>
            a.lifeStage === "adult" &&
            a.state !== "sleeping" &&
            a.state !== "building" &&
            a.elevatorId === null &&
            (a.role === "Artisan" || a.role === "Researcher" || a.isFounder)
        )
        .slice(0, 2);
      for (const w of standby) {
        w.targetRoomId = site.id;
        w.targetFloor = site.floor;
        w.targetX = site.x + randRange(28, Math.max(34, site.width - 28));
        w.state = "building";
      }
    }

    if (workersHere.length > 0) {
      const allocMults = getAllocationMultipliers(world.allocations);
      const lumMods = getLuminaryModifiers(world);
      const prefabSpeed = hasTech(world, "modular_prefab") ? 1.25 : 1.0;
      let laborBoost = 0;

      for (const w of workersHere) {
        const skillBonus = w.role === "Artisan" || w.role === "Researcher" ? 1.45 : 1.0;
        laborBoost += (1.35 + (w.traits.conscientiousness / 100) * 1.4) * skillBonus;
        w.civicContribution = (w.civicContribution ?? 0) + 0.6;

        // Paid a modest civic construction stipend from treasury so founders stay solvent
        if (world.treasuryCredits > 60 && Math.random() < 0.35) {
          const wage = 6;
          w.credits += wage;
          w.dailyIncome += wage;
          world.treasuryCredits = Math.max(0, world.treasuryCredits - wage);
          world.treasury.today.stipendsOut += wage;
          world.gdpToday += wage;
        }

        if (
          w.inventory.materials > 0 &&
          c.materialsInvested < c.materialsRequired &&
          Math.random() < 0.38
        ) {
          w.inventory.materials -= 1;
          c.materialsInvested += 1;
          laborBoost += 2.6;
          w.morale = clamp(w.morale + 2, 0, 100);
          w.recentTrades.unshift({
            id: uid("tr"),
            day: world.day,
            timeLabel,
            counterparty: site.name,
            action: "contributed",
            resource: "materials",
            quantity: 1,
            totalCredits: Math.round(world.marketPrices.materials),
          });
          if (w.recentTrades.length > 14) w.recentTrades.length = 14;
        } else if (w.credits > 75 && c.creditsInvested < c.creditsRequired && Math.random() < 0.28) {
          const grant = Math.min(14, c.creditsRequired - c.creditsInvested);
          w.credits -= grant;
          c.creditsInvested += grant;
          laborBoost += 1.8;
        }
      }

      // Draw accounted materials & credits from Tower Treasury
      if (world.treasury.materials >= 1 && c.materialsInvested < c.materialsRequired) {
        const matTransfer = Math.min(
          1,
          c.materialsRequired - c.materialsInvested,
          Math.floor(world.treasury.materials)
        );
        if (matTransfer > 0) {
          world.treasury.materials -= matTransfer;
          c.materialsInvested += matTransfer;
          laborBoost += 2.2;
        }
      }

      if (world.treasuryCredits > 80 && c.creditsInvested < c.creditsRequired) {
        const match = Math.min(22, c.creditsRequired - c.creditsInvested, world.treasuryCredits - 60);
        if (match > 0) {
          world.treasuryCredits -= match;
          world.treasury.today.constructionOut += match;
          c.creditsInvested += match;
          laborBoost += 1.8;
        }
      }

      syncLedgerNet(world.treasury.today);
      c.progress = clamp(
        c.progress + laborBoost * allocMults.infrastructure * lumMods.buildSpeedMult * prefabSpeed,
        0,
        100
      );
      if (Math.random() < 0.14) {
        addFloatingEffect(
          world,
          site.x + randRange(32, Math.max(40, site.width - 32)),
          site.floor,
          `${Math.round(c.progress)}%`,
          c.targetFacility ? SUB_BASEMENT_BLUEPRINTS[c.targetFacility].accentColor : "#F59E0B"
        );
      }

      if (c.progress >= 100) {
        completeRoomProject(world, site);
      }
    }
  }
}

export function runCouncilPlanning(
  world: WorldState,
  customSummary?: string,
  preferredRoomId?: string
): {
  topProject: CouncilProjectItem | null;
  startedRoom: Room | null;
  summary: string;
} {
  recalcPowerGrid(world);
  const queue = computeCouncilProjectQueue(world);

  // Move seated councilors to meeting room (F8 Council Assembly if built, else F1 Staging Hall)
  const meetingRoom =
    world.rooms.find((r) => r.id === "f8-council" && r.developmentState === "operational") ??
    world.rooms.find((r) => r.id === "f1-staging") ??
    world.rooms[0];

  for (const memberId of world.council.memberIds) {
    const member = world.agents.find((a) => a.id === memberId);
    if (member && member.state !== "sleeping" && meetingRoom) {
      member.targetRoomId = meetingRoom.id;
      member.targetFloor = meetingRoom.floor;
      member.targetX = meetingRoom.x + randRange(32, Math.max(40, meetingRoom.width - 32));
      member.state = "council";
    }
  }

  let startedRoom: Room | null = null;
  const activeCount = world.rooms.filter((r) => r.developmentState === "under_construction").length;
  const maxConcurrent = world.agents.length >= 18 ? 2 : 1;

  if (preferredRoomId) {
    const targetItem = queue.find((q) => q.roomId === preferredRoomId);
    if (targetItem && !targetItem.blockedByPower && targetItem.status === "queued") {
      const res = startRoomProject(
        world,
        targetItem.roomId,
        "Building Council",
        targetItem.targetFacility
      );
      if (res.ok && res.room) startedRoom = res.room;
    }
  } else if (activeCount < maxConcurrent) {
    const nextItem = queue.find((q) => q.status === "queued" && !q.blockedByPower);
    if (nextItem) {
      const res = startRoomProject(
        world,
        nextItem.roomId,
        "Building Council",
        nextItem.targetFacility
      );
      if (res.ok && res.room) startedRoom = res.room;
    }
  }

  world.council.projectQueue = computeCouncilProjectQueue(world);
  world.council.lastPlanningDay = world.day;
  world.council.nextPlanningDay = world.day + 2;

  const topProject = world.council.projectQueue[0] ?? null;
  const blockedDataCenter = world.council.projectQueue.find(
    (q) => q.targetFacility === "data_center" && q.blockedByPower
  );

  const summary =
    customSummary ||
    (topProject
      ? `Council prioritized ${topProject.roomName} (${topProject.reason}).${
          blockedDataCenter
            ? ` Data Center remains gated until 45 kW free grid capacity is available.`
            : ""
        }`
      : `Council reviewed tower operations (${world.powerGrid.totalDemandKw}/${world.powerGrid.totalCapacityKw} kW).`);

  world.council.planningSummary = summary;

  pushChat(world, {
    channel: "civic",
    senderId: null,
    senderName: "Building Council",
    senderRole: `Planning Session · Term ${world.council.termNumber}`,
    floor: meetingRoom?.floor ?? 1,
    text: summary,
    isAiGenerated: Boolean(customSummary),
    source: customSummary ? "local_ai" : "system",
  });

  if (meetingRoom) {
    addFloatingEffect(world, meetingRoom.x + meetingRoom.width / 2, meetingRoom.floor, "Council Plan Set", "#F59E0B");
  }

  return { topProject, startedRoom, summary };
}

export function runCouncilElection(
  world: WorldState,
  customSummary?: string
): ElectionRecord | null {
  const adults = world.agents.filter((a) => a.lifeStage === "adult");
  if (adults.length < 3) return null;

  const seatCount = world.agents.length >= 25 ? 5 : 3;
  const avgMorale =
    world.agents.reduce((s, a) => s + a.morale, 0) / Math.max(1, world.agents.length);

  const voteCounts = new Map<string, number>();
  for (const a of adults) voteCounts.set(a.id, 0);

  // Every adult casts 2 ballots based on relationship affinity, trait alignment & civic contributions
  for (const voter of adults) {
    const scored = adults
      .filter((cand) => cand.id !== voter.id)
      .map((cand) => {
        const affinity = voter.relationships[cand.id] ?? 15;
        const traitSync =
          100 -
          (Math.abs(voter.traits.altruism - cand.traits.altruism) * 0.45 +
            Math.abs(voter.traits.ambition - cand.traits.ambition) * 0.35 +
            Math.abs(voter.traits.sociability - cand.traits.sociability) * 0.2);
        const factionBonus = voter.faction === cand.faction ? 16 : 0;
        const contribution = Math.min(35, (cand.civicContribution ?? 0) * 0.8);
        const roleBonus =
          cand.role === "Civic Organizer" || cand.role === "Researcher" || cand.role === "Educator"
            ? 8
            : 0;
        const incumbentAdj = world.council.memberIds.includes(cand.id)
          ? avgMorale >= 60
            ? 6
            : -14
          : 0;
        const noise = randRange(-10, 10);
        return {
          cand,
          score:
            affinity * 0.55 +
            traitSync * 0.35 +
            factionBonus +
            contribution +
            roleBonus +
            incumbentAdj +
            noise,
        };
      })
      .sort((a, b) => b.score - a.score);

    const picks = scored.slice(0, Math.min(2, scored.length));
    for (const p of picks) {
      voteCounts.set(p.cand.id, (voteCounts.get(p.cand.id) ?? 0) + 1);
    }
  }

  const ranked = [...adults]
    .map((a) => ({ agent: a, votes: voteCounts.get(a.id) ?? 0 }))
    .sort(
      (a, b) =>
        b.votes - a.votes ||
        (b.agent.civicContribution ?? 0) - (a.agent.civicContribution ?? 0)
    );

  const winners = ranked.slice(0, seatCount);

  // Clear old council seat roles and assign new seats
  for (const a of world.agents) {
    a.councilRole = null;
  }

  winners.forEach((w, idx) => {
    w.agent.councilRole = idx === 0 ? "Council Chair" : "Elected Councilor";
    w.agent.morale = clamp(w.agent.morale + 10, 0, 100);
  });

  const nextTerm = world.council.termNumber + 1;
  world.council.memberIds = winners.map((w) => w.agent.id);
  world.council.seatLimit = seatCount;
  world.council.termNumber = nextTerm;
  world.council.isFoundingCharter = false;
  world.council.lastElectionDay = world.day;
  world.council.nextElectionDay = world.day + 6;

  const winnerNames = winners.map((w) => `${w.agent.name} (${w.votes})`).join(", ");
  const summary =
    customSummary ||
    `Term ${nextTerm} Council Election concluded (${adults.length} voters): ${winnerNames}.`;

  const record: ElectionRecord = {
    id: uid("elec"),
    day: world.day,
    termNumber: nextTerm,
    seatCount,
    totalVoters: adults.length,
    winners: winners.map((w) => ({
      agentId: w.agent.id,
      name: w.agent.name,
      role: w.agent.role,
      votes: w.votes,
    })),
    summary,
  };

  world.council.electionHistory.unshift(record);
  if (world.council.electionHistory.length > 12) {
    world.council.electionHistory.length = 12;
  }

  const hall = world.rooms.find(
    (r) => r.id === "f8-council" && r.developmentState === "operational"
  );
  const announceFloor = hall ? 8 : 1;

  addFloatingEffect(world, BUILDING_WIDTH / 2, announceFloor, `Term ${nextTerm} Elected!`, "#10B981");
  pushChat(world, {
    channel: "civic",
    senderId: null,
    senderName: "Election Board",
    senderRole: `Term ${nextTerm} Results`,
    floor: announceFloor,
    text: summary,
    isAiGenerated: Boolean(customSummary),
    source: customSummary ? "local_ai" : "system",
  });

  return record;
}

function updateRelationshipsAndBirths(world: WorldState): void {
  const roomsMap = new Map<string, Agent[]>();
  for (const ag of world.agents) {
    if (ag.elevatorId !== null || ag.state === "sleeping") continue;
    const list = roomsMap.get(ag.currentRoomId);
    if (list) list.push(ag);
    else roomsMap.set(ag.currentRoomId, [ag]);
  }

  for (const occupants of roomsMap.values()) {
    if (occupants.length < 2) continue;
    const pairsToCheck = Math.min(4, occupants.length);
    for (let i = 0; i < pairsToCheck; i++) {
      const a = occupants[Math.floor(Math.random() * occupants.length)];
      const b = occupants[Math.floor(Math.random() * occupants.length)];
      if (!a || !b || a.id === b.id) continue;

      const cur = a.relationships[b.id] ?? 0;
      const traitCompat =
        1 -
        (Math.abs(a.traits.altruism - b.traits.altruism) +
          Math.abs(a.traits.sociability - b.traits.sociability)) /
          240;
      const gain = Math.max(
        1,
        Math.round((2.2 + (a.traits.sociability + b.traits.sociability) / 85) * traitCompat)
      );
      const nextAff = clamp(cur + gain, 0, 100);
      a.relationships[b.id] = nextAff;
      b.relationships[a.id] = nextAff;

      const areFamily =
        a.parentIds.includes(b.id) ||
        b.parentIds.includes(a.id) ||
        (a.parentIds.length > 0 &&
          b.parentIds.length > 0 &&
          a.parentIds.some((pid) => b.parentIds.includes(pid)));

      if (
        !areFamily &&
        a.lifeStage === "adult" &&
        b.lifeStage === "adult" &&
        !a.partnerId &&
        !b.partnerId &&
        nextAff >= 62 &&
        Math.random() < 0.22
      ) {
        a.partnerId = b.id;
        b.partnerId = a.id;
        a.relationships[b.id] = Math.max(82, nextAff);
        b.relationships[a.id] = Math.max(82, nextAff);

        const homeA = world.rooms.find((r) => r.id === a.homeRoomId);
        const homeB = world.rooms.find((r) => r.id === b.homeRoomId);
        const sharedHome =
          homeA && homeB ? (homeA.floor >= homeB.floor ? homeA : homeB) : homeA ?? homeB;
        if (sharedHome) {
          a.homeRoomId = sharedHome.id;
          b.homeRoomId = sharedHome.id;
        }
        a.morale = clamp(a.morale + 10, 0, 100);
        b.morale = clamp(b.morale + 10, 0, 100);

        addFloatingEffect(world, (a.x + b.x) / 2, a.floor, "♥ Partners!", "#F472B6");
        pushChat(world, {
          channel: "social",
          senderId: a.id,
          senderName: a.name,
          senderRole: a.role,
          floor: a.floor,
          text: `${a.name} and ${b.name} formed a partnership and moved in together at ${sharedHome?.name ?? "Meridian Tower"}.`,
          isAiGenerated: false,
        });
      }
    }
  }

  // Species propagation: partnered couples welcome growing little residents once housing exists
  if (world.agents.length >= Math.min(MAX_POPULATION, world.housingCapacity + 4)) return;
  const checkedCouples = new Set<string>();
  const existingNames = new Set(world.agents.map((a) => a.name));

  for (const parentA of world.agents) {
    if (
      parentA.lifeStage !== "adult" ||
      !parentA.partnerId ||
      parentA.childrenIds.length >= 3 ||
      checkedCouples.has(parentA.id)
    ) {
      continue;
    }
    const parentB = world.agents.find((p) => p.id === parentA.partnerId);
    if (!parentB || parentB.lifeStage !== "adult") continue;
    checkedCouples.add(parentA.id);
    checkedCouples.add(parentB.id);

    const avgMorale = (parentA.morale + parentB.morale) / 2;
    const combinedCredits = parentA.credits + parentB.credits;
    const affinity = parentA.relationships[parentB.id] ?? 75;
    const hasSchoolBonus = world.rooms.some(
      (r) => r.kind === "school" && r.developmentState === "operational"
    )
      ? 1.35
      : 1;

    if (
      avgMorale >= 56 &&
      combinedCredits >= 130 &&
      affinity >= 72 &&
      Math.random() < 0.011 * hasSchoolBonus &&
      world.agents.length < MAX_POPULATION
    ) {
      const childGender = pickGender();
      const surname =
        Math.random() < 0.5
          ? parentA.name.split(" ").slice(-1)[0]
          : parentB.name.split(" ").slice(-1)[0];
      const firstName = pickFirstNameForGender(childGender);
      let fullName = `${firstName} ${surname || pick(LAST_NAMES)}`;
      if (existingNames.has(fullName)) {
        fullName = `${pickFirstNameForGender(childGender)} ${surname || pick(LAST_NAMES)}`;
      }

      const child = createAgent(world.rooms, existingNames, {
        name: fullName,
        gender: childGender,
        ageDays: 0,
        homeRoomId: parentA.homeRoomId,
        parentIds: [parentA.id, parentB.id],
        startingCredits: 12,
        traits: {
          ambition: clamp(Math.round((parentA.traits.ambition + parentB.traits.ambition) / 2 + randRange(-14, 14)), 8, 96),
          altruism: clamp(Math.round((parentA.traits.altruism + parentB.traits.altruism) / 2 + randRange(-14, 14)), 8, 96),
          sociability: clamp(Math.round((parentA.traits.sociability + parentB.traits.sociability) / 2 + randRange(-14, 14)), 8, 96),
          riskAppetite: clamp(Math.round((parentA.traits.riskAppetite + parentB.traits.riskAppetite) / 2 + randRange(-14, 14)), 8, 96),
          conscientiousness: clamp(Math.round((parentA.traits.conscientiousness + parentB.traits.conscientiousness) / 2 + randRange(-14, 14)), 8, 96),
        },
      });

      child.state = "sleeping";
      child.relationships[parentA.id] = 95;
      child.relationships[parentB.id] = 95;
      parentA.childrenIds.push(child.id);
      parentB.childrenIds.push(child.id);
      parentA.relationships[child.id] = 95;
      parentB.relationships[child.id] = 95;
      parentA.morale = clamp(parentA.morale + 12, 0, 100);
      parentB.morale = clamp(parentB.morale + 12, 0, 100);

      world.agents.push(child);

      const home = world.rooms.find((r) => r.id === parentA.homeRoomId);
      addFloatingEffect(world, child.x, child.floor, `Newborn: ${firstName}!`, "#F472B6");
      pushChat(world, {
        channel: "social",
        senderId: parentA.id,
        senderName: parentA.name,
        senderRole: parentA.role,
        floor: home?.floor ?? parentA.floor,
        text: `${parentA.name} and ${parentB.name} welcomed a newborn resident, ${child.name} (${child.gender}), at ${home?.name ?? "their home"}!`,
        isAiGenerated: false,
      });
    }
  }
}

function chooseRoomTarget(agent: Agent, world: WorldState): void {
  const hour = world.minutesOfDay / 60;
  const operational = getOperationalRooms(world.rooms);
  const home =
    operational.find((r) => r.id === agent.homeRoomId) ??
    operational.find((r) => r.kind === "apartment" || r.kind === "staging_quarters") ??
    operational[0] ??
    world.rooms[0];

  if (home.id !== agent.homeRoomId) {
    agent.homeRoomId = home.id;
  }

  // Sleeping schedule
  const needsSleep =
    hour >= 21.8 ||
    hour < 6.2 ||
    agent.rest < 32 ||
    (agent.lifeStage === "infant" && (agent.rest < 62 || (hour >= 12.5 && hour <= 14.5))) ||
    (agent.lifeStage === "child" && agent.rest < 48);

  if (needsSleep) {
    const isNightOwl =
      agent.lifeStage === "adult" &&
      agent.traits.riskAppetite > 80 &&
      hour >= 21.8 &&
      hour < 23.2 &&
      agent.rest > 45;
    if (!isNightOwl) {
      agent.targetRoomId = home.id;
      agent.targetFloor = home.floor;
      agent.targetX = home.x + randRange(24, Math.min(home.width - 24, 150));
      agent.state = "sleeping";
      return;
    }
  }

  // Little residents
  if (agent.lifeStage !== "adult") {
    const school = operational.find((r) => r.kind === "school");
    if (school && agent.lifeStage !== "infant" && hour >= 8.2 && hour < 15.0) {
      agent.targetRoomId = school.id;
      agent.targetFloor = school.floor;
      agent.targetX = school.x + randRange(26, Math.max(32, school.width - 26));
      agent.state = "studying";
      return;
    }

    if (agent.lifeStage === "infant" || Math.random() < 0.55) {
      agent.targetRoomId = home.id;
      agent.targetFloor = home.floor;
      agent.targetX = home.x + randRange(24, Math.max(30, home.width - 24));
      agent.state = "socializing";
      return;
    }

    const friendlyRooms = operational.filter(
      (r) => r.id === "f1-droppoint" || r.id === "f2-noodle" || r.id === home.id
    );
    const chosen = friendlyRooms.length > 0 ? pick(friendlyRooms) : home;
    agent.targetRoomId = chosen.id;
    agent.targetFloor = chosen.floor;
    agent.targetX = chosen.x + randRange(28, Math.max(34, chosen.width - 28));
    agent.state = "socializing";
    return;
  }

  // Drop point gathering when crates await
  if (world.dropPointCrates.length > 0 && hour >= 6 && hour <= 23.5) {
    const dropRoom = operational.find((r) => r.kind === "drop_point");
    const pullChance =
      (agent.traits.altruism + agent.traits.ambition + agent.traits.sociability) / 600;
    if (dropRoom && Math.random() < Math.min(0.65, pullChance + 0.15)) {
      agent.targetRoomId = dropRoom.id;
      agent.targetFloor = dropRoom.floor;
      agent.targetX = dropRoom.x + randRange(36, dropRoom.width - 36);
      agent.state = "drop_point";
      return;
    }
  }

  // Active construction sites across ANY floor pull willing builders during work hours
  const activeSites = world.rooms.filter((r) => r.developmentState === "under_construction");
  if (activeSites.length > 0 && hour >= 6.8 && hour < 21.0) {
    const builderAffinity =
      agent.role === "Artisan"
        ? 0.72
        : agent.role === "Researcher" || agent.isFounder
          ? 0.52
          : agent.role === "Civic Organizer" || agent.role === "Educator"
            ? 0.36
            : (agent.traits.conscientiousness + agent.traits.altruism) / 600;
    if (Math.random() < builderAffinity) {
      const site = pick(activeSites);
      agent.targetRoomId = site.id;
      agent.targetFloor = site.floor;
      agent.targetX = site.x + randRange(28, Math.max(34, site.width - 28));
      agent.state = "building";
      return;
    }
  }

  // Hungry -> go to operational food shop
  if (agent.hunger < 42 || agent.inventory.provisions <= 0) {
    const foodShops = operational.filter((r) => r.kind === "shop" && r.sells === "provisions");
    if (foodShops.length > 0) {
      const shop = pick(foodShops);
      agent.targetRoomId = shop.id;
      agent.targetFloor = shop.floor;
      agent.targetX = shop.x + randRange(24, Math.max(30, shop.width - 24));
      agent.state = "shopping";
      return;
    }
  }

  // Workday 08:30 - 17:30
  if (hour >= 8.5 && hour < 17.5) {
    const diligence = 0.55 + (agent.traits.conscientiousness / 100) * 0.4;
    if (Math.random() < diligence) {
      const work =
        operational.find((r) => r.id === agent.workRoomId) ?? pickWorkRoom(world.rooms, agent.role);
      agent.workRoomId = work.id;
      agent.targetRoomId = work.id;
      agent.targetFloor = work.floor;
      agent.targetX = work.x + randRange(24, Math.max(30, work.width - 24));
      agent.state = work.kind === "research_lab" ? "researching" : "working";
      return;
    }
  }

  // Evening & off-hours: operational shops, council chamber, cafe, or home
  const shops = operational.filter((r) => r.kind === "shop");
  const roll = Math.random();
  if (roll < 0.32 && shops.length > 0 && agent.credits > world.marketPrices.provisions) {
    const targetShop =
      agent.credits > 180 && agent.traits.riskAppetite > 55
        ? shops.find((s) => s.sells === "luxuries") ?? pick(shops)
        : pick(shops);
    agent.targetRoomId = targetShop.id;
    agent.targetFloor = targetShop.floor;
    agent.targetX = targetShop.x + randRange(22, Math.max(28, targetShop.width - 22));
    agent.state = "shopping";
  } else if (roll < 0.58 && (agent.traits.sociability > 48 || agent.councilRole)) {
    const socialSpaces = operational.filter(
      (r) =>
        r.id === "f8-council" ||
        r.id === "f1-staging" ||
        r.id === "f1-droppoint" ||
        r.id === "f3-roastery" ||
        r.id === "f2-noodle" ||
        r.kind === "research_lab"
    );
    const chosen = socialSpaces.length > 0 ? pick(socialSpaces) : home;
    agent.targetRoomId = chosen.id;
    agent.targetFloor = chosen.floor;
    agent.targetX = chosen.x + randRange(28, Math.max(36, chosen.width - 28));
    agent.state =
      chosen.id === "f8-council" || (chosen.id === "f1-staging" && agent.councilRole)
        ? "council"
        : chosen.kind === "research_lab"
          ? "researching"
          : "socializing";
  } else {
    agent.targetRoomId = home.id;
    agent.targetFloor = home.floor;
    agent.targetX = home.x + randRange(24, Math.max(30, home.width - 24));
    agent.state = "socializing";
  }
}

function updateElevators(world: WorldState, dt: number): void {
  const algoBoost = hasTech(world, "algorithmic_logistics") ? 1.25 : 1.0;
  const speedFloorsPerSec =
    (world.powerGrid.gridStatus === "brownout" ? 1.65 : 2.7) * algoBoost;

  for (const car of world.elevators) {
    if (car.doorsOpenTimer > 0) {
      car.doorsOpenTimer = Math.max(0, car.doorsOpenTimer - dt);
      continue;
    }

    const staying: string[] = [];
    let someoneMoved = false;
    for (const pid of car.passengers) {
      const ag = world.agents.find((a) => a.id === pid);
      if (!ag) continue;
      ag.floor = Math.round(car.currentFloor);
      ag.x = car.shaftX;
      if (Math.abs(car.currentFloor - ag.targetFloor) < 0.08) {
        ag.floor = ag.targetFloor;
        ag.elevatorId = null;
        someoneMoved = true;
      } else {
        staying.push(pid);
      }
    }
    car.passengers = staying;

    const floorRounded = Math.round(car.currentFloor);
    if (Math.abs(car.currentFloor - floorRounded) < 0.08 && car.passengers.length < 10) {
      for (const ag of world.agents) {
        if (
          ag.elevatorId === null &&
          ag.floor === floorRounded &&
          ag.targetFloor !== ag.floor &&
          Math.abs(ag.x - car.shaftX) < 18
        ) {
          ag.elevatorId = car.id;
          car.passengers.push(ag.id);
          someoneMoved = true;
          if (car.passengers.length >= 10) break;
        }
      }
    }

    if (someoneMoved) {
      car.doorsOpenTimer = 0.24;
      continue;
    }

    if (car.passengers.length > 0) {
      const firstPassenger = world.agents.find((a) => a.id === car.passengers[0]);
      if (firstPassenger) {
        car.targetFloor = firstPassenger.targetFloor;
      }
    } else {
      let bestDist = Infinity;
      let nextFloor = car.targetFloor;
      for (const ag of world.agents) {
        if (ag.elevatorId === null && ag.floor !== ag.targetFloor) {
          const nearShaft =
            Math.abs(ag.x - ELEVATOR_SHAFTS[0]) <= Math.abs(ag.x - ELEVATOR_SHAFTS[1]) ? 0 : 1;
          if (nearShaft === car.id) {
            const d = Math.abs(ag.floor - car.currentFloor);
            if (d < bestDist) {
              bestDist = d;
              nextFloor = ag.floor;
            }
          }
        }
      }
      car.targetFloor = nextFloor;
    }

    const diff = car.targetFloor - car.currentFloor;
    if (Math.abs(diff) > 0.03) {
      const step = Math.sign(diff) * Math.min(Math.abs(diff), speedFloorsPerSec * dt);
      car.currentFloor += step;
    } else {
      car.currentFloor = car.targetFloor;
    }
  }
}

function advanceResearchProgress(
  world: WorldState,
  rpAmount: number,
  author = "Meridian Research Team"
): void {
  if (!world.research || rpAmount <= 0) return;

  if (!world.research.activeTechId) {
    const avail = getAvailableTechs(world);
    if (avail.length > 0) {
      world.research.activeTechId = avail[0];
      world.research.userDirected = false;
    } else {
      return;
    }
  }

  const techId = world.research.activeTechId;
  const node = TECH_TREE.find((t) => t.id === techId);
  if (!node) return;
  if (world.research.completedTechIds.includes(techId)) {
    const avail = getAvailableTechs(world);
    world.research.activeTechId = avail[0] ?? null;
    return;
  }

  const prevRp = world.research.progressByTech[techId] ?? 0;
  const nextRp = Math.min(node.rpRequired, Number((prevRp + rpAmount).toFixed(2)));
  world.research.progressByTech[techId] = nextRp;
  world.researchPoints = Number((world.researchPoints + rpAmount).toFixed(1));

  const prevStageIdx = Math.min(3, Math.floor((prevRp / node.rpRequired) * 4));
  const nextStageIdx = Math.min(3, Math.floor((nextRp / node.rpRequired) * 4));
  if (nextStageIdx > prevStageIdx && nextRp < node.rpRequired) {
    appendResearchLog(
      world,
      techId,
      `Stage ${nextStageIdx + 1}/4: ${node.stages[nextStageIdx]}`,
      `Completed "${node.stages[prevStageIdx]}" (${Math.round((nextRp / node.rpRequired) * 100)}% total progress).`,
      author
    );
  }

  if (nextRp >= node.rpRequired) {
    world.research.completedTechIds.push(techId);
    appendResearchLog(
      world,
      techId,
      `Breakthrough Complete: ${node.name}`,
      node.effectBullets.join(" · "),
      author
    );

    const labRoom =
      world.rooms.find((r) => r.kind === "research_lab" && r.developmentState === "operational") ??
      world.rooms[0];
    addFloatingEffect(
      world,
      labRoom ? labRoom.x + labRoom.width / 2 : BUILDING_WIDTH / 2,
      labRoom?.floor ?? 0,
      `Tech: ${node.name}!`,
      "#14B8A6"
    );
    pushChat(world, {
      channel: "civic",
      senderId: null,
      senderName: "Research Directorate",
      senderRole: "Tech Breakthrough",
      floor: labRoom?.floor ?? 0,
      text: `Completed ${node.name}! ${node.effectBullets[0]}`,
      isAiGenerated: false,
      source: "system",
    });

    // Queue next available tech automatically
    const nextAvail = getAvailableTechs(world);
    world.research.activeTechId = nextAvail[0] ?? null;
    world.research.userDirected = false;
    recalcPowerGrid(world);
    world.council.projectQueue = computeCouncilProjectQueue(world);
  }
}

function performEconomicTick(world: WorldState): void {
  const mods = getActiveModifiers(world);
  const allocMults = getAllocationMultipliers(world.allocations);
  const lumMods = getLuminaryModifiers(world);
  const timeLabel = formatTimeOfDay(world.minutesOfDay);
  const taxEff = hasTech(world, "civic_charter_analytics") ? 1.15 : 1.0;
  const bizTaxRate = clamp(world.taxPolicy?.businessRate ?? 0.12, 0, 0.4);
  const restBonus = hasTech(world, "dense_living_modules") ? 1.08 : 1.0;
  const hydroBonus = hasTech(world, "closed_loop_hydro") ? 1.4 : 1.0;

  // 1. Energy Cell Bank live discharge drain & automatic Treasury cell feed
  if (world.powerGrid.cellDischargeKw > 0 && world.powerGrid.storedEnergyCells > 0) {
    const drainScale = hasTech(world, "solid_state_storage") ? 0.13 : 0.21;
    const drain = (world.powerGrid.cellDischargeKw / 25) * drainScale;
    world.powerGrid.storedEnergyCells = Math.max(
      0,
      Number((world.powerGrid.storedEnergyCells - drain).toFixed(2))
    );
    if (world.powerGrid.storedEnergyCells < 4 && world.treasury.energyCells >= 1) {
      const refill = Math.min(4, Math.floor(world.treasury.energyCells));
      world.treasury.energyCells -= refill;
      world.powerGrid.storedEnergyCells = Number(
        (world.powerGrid.storedEnergyCells + refill).toFixed(2)
      );
    }
  }

  // Surplus solar/micro-power generation charges spare Treasury cells during healthy grid periods
  if (world.powerGrid.availableHeadroomKw >= 14 && Math.random() < 0.14) {
    const hasCleanGen = world.rooms.some(
      (r) =>
        r.developmentState === "operational" &&
        (r.kind === "rooftop_solar" || r.kind === "micro_power")
    );
    if (hasCleanGen && world.treasury.energyCells < 60) {
      world.treasury.energyCells = Number((world.treasury.energyCells + 0.5).toFixed(1));
    }
  }

  // 2. Data Center 24/7 Autonomous + Staffed Compute Yield & Research Assist
  let dcRpThisTick = 0;
  const operationalDataCenters = world.rooms.filter(
    (r) => r.kind === "data_center" && r.developmentState === "operational"
  );
  for (const dc of operationalDataCenters) {
    const comp = world.powerGrid.components.find((c) => c.componentId === dc.id);
    const throttled = comp?.throttled ?? world.powerGrid.gridStatus === "brownout";
    const operatorsHere = world.agents.filter(
      (a) =>
        a.currentRoomId === dc.id &&
        a.lifeStage === "adult" &&
        a.state !== "sleeping" &&
        a.elevatorId === null
    );
    const upgradeMult = 1 + Math.max(0, (dc.upgradeLevel ?? 1) - 1) * 0.4;
    const techComputeMult =
      (hasTech(world, "liquid_rack_cooling") ? 1.25 : 1) *
      (hasTech(world, "quantum_compute_core") ? 1.75 : 1);
    const staffMult = 1 + Math.min(4, operatorsHere.length) * 0.35;
    const throttleMult = throttled ? 0.22 : 1.0;

    const yieldCr = Math.max(
      2,
      Math.round(
        7.5 *
          staffMult *
          upgradeMult *
          techComputeMult *
          lumMods.computeMult *
          throttleMult *
          allocMults.production
      )
    );

    const treasuryShare = operatorsHere.length > 0 ? Math.round(yieldCr * 0.65) : yieldCr;
    const staffPool = yieldCr - treasuryShare;
    world.treasuryCredits += treasuryShare;
    world.treasury.today.computeIn += treasuryShare;
    world.computeYieldToday += yieldCr;
    world.gdpToday += yieldCr;
    dc.revenueToday += yieldCr;
    dc.totalRevenue += yieldCr;

    if (operatorsHere.length > 0 && staffPool > 0) {
      const perOp = Math.max(1, Math.floor(staffPool / operatorsHere.length));
      for (const op of operatorsHere) {
        op.credits += perOp;
        op.dailyIncome += perOp;
        op.civicContribution = (op.civicContribution ?? 0) + 0.15;
      }
    }

    const techRpAssist =
      (hasTech(world, "liquid_rack_cooling") ? 1.25 : 1) *
      (hasTech(world, "quantum_compute_core") ? 1.5 : 1);
    dcRpThisTick += (throttled ? 0.2 : 0.95) * staffMult * upgradeMult * techRpAssist;

    if (Math.random() < 0.14) {
      addFloatingEffect(
        world,
        dc.x + randRange(36, Math.max(44, dc.width - 36)),
        0,
        throttled ? `Throttled +₡${yieldCr}` : `+₡${yieldCr} Compute`,
        throttled ? "#F59E0B" : "#38BDF8"
      );
    }
  }

  // 3. Track Research Points from Labs & Founding Crew
  const operationalLabs = world.rooms.filter(
    (r) => r.kind === "research_lab" && r.developmentState === "operational"
  );
  let labsRpThisTick = operationalLabs.length === 0 ? 0.22 : 0;
  for (const lab of operationalLabs) {
    const upgradeMult = 1 + Math.max(0, (lab.upgradeLevel ?? 1) - 1) * 0.4;
    labsRpThisTick += 0.55 * upgradeMult;
  }
  let leadResearcherName = "Meridian R&D";

  for (const agent of world.agents) {
    agent.hunger = clamp(agent.hunger - (agent.lifeStage === "adult" ? 0.5 : 0.36), 0, 100);
    if (agent.state === "sleeping") {
      agent.rest = clamp(agent.rest + 3.6 * restBonus, 0, 100);
      agent.morale = clamp(agent.morale + 0.35, 0, 100);
    } else {
      agent.rest = clamp(agent.rest - 0.42, 0, 100);
    }

    // Eat provisions if hungry (early founding crew gets emergency rations from F1 Depot before shops open)
    if (agent.hunger < 45) {
      if (agent.inventory.provisions > 0) {
        agent.inventory.provisions -= 1;
        agent.hunger = clamp(agent.hunger + 46, 0, 100);
        agent.morale = clamp(agent.morale + 1.5, 0, 100);
      } else if (world.occupancyPhase === "pre_occupancy") {
        agent.hunger = clamp(agent.hunger + 34, 0, 100);
      } else if (agent.lifeStage !== "adult") {
        const parentWithFood = world.agents.find(
          (p) => agent.parentIds.includes(p.id) && p.inventory.provisions > 0
        );
        if (parentWithFood) {
          parentWithFood.inventory.provisions -= 1;
          agent.hunger = clamp(agent.hunger + 50, 0, 100);
        } else {
          agent.hunger = clamp(agent.hunger + 22, 0, 100);
        }
      } else if (agent.hunger < 18) {
        agent.morale = clamp(agent.morale - 1.4, 0, 100);
      }
    }

    const room = world.rooms.find((r) => r.id === agent.currentRoomId);
    if (!room || room.developmentState !== "operational") continue;

    // Sub-Basement School learning (boosted by Education allocation, Pedagogy tech, and School Mk level)
    if (
      agent.lifeStage !== "adult" &&
      agent.state === "studying" &&
      room.kind === "school" &&
      agent.elevatorId === null
    ) {
      const hasTeacher = world.agents.some(
        (t) => t.currentRoomId === room.id && t.lifeStage === "adult" && t.elevatorId === null
      );
      const schoolUpgradeMult = 1 + Math.max(0, (room.upgradeLevel ?? 1) - 1) * 0.38;
      const pedagogyMult = hasTech(world, "accelerated_pedagogy") ? 1.4 : 1.0;
      const learnDelta =
        (hasTeacher ? 3.4 : 2.0) * allocMults.education * pedagogyMult * schoolUpgradeMult;
      agent.educationLevel = clamp(agent.educationLevel + learnDelta, 0, 100);
      agent.morale = clamp(agent.morale + 0.8, 0, 100);
      if (Math.random() < 0.04) {
        addFloatingEffect(world, agent.x, 0, "+Study", "#F97316");
      }
      continue;
    }

    if (agent.lifeStage !== "adult") continue;

    // Research Lab work
    if (
      (agent.state === "researching" || agent.state === "working") &&
      room.kind === "research_lab" &&
      agent.elevatorId === null
    ) {
      const labUpgradeMult = 1 + Math.max(0, (room.upgradeLevel ?? 1) - 1) * 0.4;
      const rpGain = (0.95 + (agent.traits.conscientiousness / 100) * 1.1) * labUpgradeMult;
      labsRpThisTick += rpGain;
      leadResearcherName = agent.name;
      agent.civicContribution = (agent.civicContribution ?? 0) + 0.3;
      const stipend = Math.round(6.8 * mods.prod);
      if (Math.random() < 0.36) {
        agent.credits += stipend;
        agent.dailyIncome += stipend;
        world.gdpToday += stipend;
        room.revenueToday += stipend;
        room.totalRevenue += stipend;
      }
      if (Math.random() < 0.015) {
        world.marketSupply.materials = Math.min(400, world.marketSupply.materials + 6);
        world.treasury.materials = Math.min(200, world.treasury.materials + 2);
        world.marketSupply.energy = Math.min(400, world.marketSupply.energy + 5);
        addFloatingEffect(world, agent.x, 0, "Lab Supply!", "#14B8A6");
      }
      continue;
    }

    // Data Center operators are paid in the autonomous loop above
    if (agent.state === "working" && room.kind === "data_center" && agent.elevatorId === null) {
      continue;
    }

    // Standard Working & producing value (with Upgrade multiplier & Business Tax accounting)
    if (agent.state === "working" && room.id === agent.workRoomId && agent.elevatorId === null) {
      const roomUpgradeMult = 1 + Math.max(0, (room.upgradeLevel ?? 1) - 1) * 0.32;
      const efficiency =
        (0.65 + (agent.traits.conscientiousness / 100) * 0.65) *
        (0.6 + (agent.rest / 100) * 0.4) *
        mods.prod *
        roomUpgradeMult;

      const baseWage =
        agent.role === "Broker"
          ? 8.5
          : agent.role === "Landlord"
            ? 7.2
            : agent.role === "Researcher"
              ? 7.0
              : agent.role === "Merchant"
                ? 6.4
                : agent.role === "Educator"
                  ? 6.1
                  : agent.role === "Artisan"
                    ? 6.2
                    : 5.5;

      const grossEarned = Math.round(baseWage * efficiency * (0.85 + Math.random() * 0.35));
      if (grossEarned > 0 && Math.random() < 0.35) {
        const bizTax =
          room.kind === "office" || room.kind === "shop"
            ? Math.round(grossEarned * bizTaxRate * taxEff)
            : 0;
        const netWage = Math.max(1, grossEarned - bizTax);
        agent.credits += netWage;
        agent.dailyIncome += netWage;
        if (bizTax > 0) {
          world.treasuryCredits += bizTax;
          world.treasury.today.businessTaxIn += bizTax;
        }
        world.gdpToday += grossEarned;
        room.revenueToday += grossEarned;
        room.totalRevenue += grossEarned;

        if (room.produces && Math.random() < 0.45 * hydroBonus) {
          const isConsumer = room.produces === "provisions" || room.produces === "luxuries";
          const qtyProd =
            Math.random() <
            (isConsumer ? allocMults.consumerGoods : allocMults.production * lumMods.materialsYieldMult) - 0.8
              ? 2
              : 1;
          room.stock = Math.min(120, room.stock + qtyProd);
          world.marketSupply[room.produces] = Math.min(
            400,
            world.marketSupply[room.produces] + qtyProd
          );
          if (room.produces === "materials" && world.treasury.materials < 200 && Math.random() < 0.45) {
            world.treasury.materials = Number((world.treasury.materials + 0.5).toFixed(1));
          } else if (room.produces === "provisions" && world.treasury.provisions < 200 && Math.random() < 0.25) {
            world.treasury.provisions = Number((world.treasury.provisions + 0.5).toFixed(1));
          }
          if (room.id === "f1-parcel" && agent.inventory.materials < 4) {
            agent.inventory.materials += 1;
          }
        }
      }
    }

    // Shopping & Trading in operational shops (with Business Revenue Tax)
    if (
      agent.state === "shopping" &&
      room.kind === "shop" &&
      room.sells &&
      agent.elevatorId === null &&
      Math.random() < 0.32 * mods.trade * allocMults.consumerGoods
    ) {
      const commodity = room.sells;
      const unitPrice = Math.max(3, Math.round(world.marketPrices[commodity]));
      const needsFood = commodity === "provisions" && agent.inventory.provisions < 4;
      const wantsLuxury =
        commodity === "luxuries" && agent.credits > unitPrice * 3 && agent.traits.riskAppetite > 42;
      const wantsInput =
        (commodity === "materials" || commodity === "energy") &&
        agent.inventory[commodity] < 3 &&
        agent.credits > unitPrice * 1.5;

      if ((needsFood || wantsLuxury || wantsInput) && agent.credits >= unitPrice && room.stock > 0) {
        agent.credits -= unitPrice;
        agent.inventory[commodity] += 1;
        agent.tradesToday += 1;
        room.stock -= 1;
        room.revenueToday += unitPrice;
        room.totalRevenue += unitPrice;
        world.tradeVolumeToday += unitPrice;
        world.tradeCountToday += 1;
        world.gdpToday += Math.round(unitPrice * 0.35);
        world.marketSupply[commodity] = Math.max(10, world.marketSupply[commodity] - 1);

        const shopTax = Math.round(unitPrice * bizTaxRate * taxEff);
        if (shopTax > 0) {
          world.treasuryCredits += shopTax;
          world.treasury.today.businessTaxIn += shopTax;
        }

        const merchant = world.agents.find((m) => m.id !== agent.id && m.workRoomId === room.id);
        if (merchant) {
          const margin = Math.max(1, Math.round((unitPrice - shopTax) * 0.55));
          merchant.credits += margin;
          merchant.dailyIncome += margin;
          merchant.tradesToday += 1;
          merchant.civicContribution = (merchant.civicContribution ?? 0) + 0.2;
        }

        if (commodity === "luxuries") {
          agent.morale = clamp(agent.morale + 5, 0, 100);
        }

        agent.recentTrades.unshift({
          id: uid("tr"),
          day: world.day,
          timeLabel,
          counterparty: room.name,
          action: "bought",
          resource: commodity,
          quantity: 1,
          totalCredits: unitPrice,
        });
        if (agent.recentTrades.length > 14) agent.recentTrades.length = 14;

        if (Math.random() < 0.08) {
          addFloatingEffect(world, agent.x, agent.floor, `-₡${unitPrice}`, "#F59E0B");
        }
      }
    }

    // Peer-to-peer trade
    if (
      (agent.state === "socializing" || agent.state === "working") &&
      agent.elevatorId === null &&
      Math.random() < 0.03 * mods.trade
    ) {
      const peer = world.agents.find(
        (other) =>
          other.id !== agent.id &&
          other.lifeStage === "adult" &&
          other.currentRoomId === agent.currentRoomId &&
          other.elevatorId === null
      );
      if (peer) {
        const goods: MarketCommodity[] = ["provisions", "materials", "energy", "luxuries"];
        const surplusGood = goods.find((g) => agent.inventory[g] >= 3);
        if (surplusGood) {
          const price = Math.max(
            4,
            Math.round(
              world.marketPrices[surplusGood] *
                (0.92 + (agent.traits.ambition - agent.traits.altruism) / 400)
            )
          );
          if (peer.credits >= price) {
            agent.inventory[surplusGood] -= 1;
            peer.inventory[surplusGood] += 1;
            agent.credits += price;
            agent.dailyIncome += price;
            peer.credits -= price;
            agent.tradesToday += 1;
            peer.tradesToday += 1;
            world.tradeVolumeToday += price;
            world.tradeCountToday += 1;

            agent.recentTrades.unshift({
              id: uid("tr"),
              day: world.day,
              timeLabel,
              counterparty: peer.name,
              action: "sold",
              resource: surplusGood,
              quantity: 1,
              totalCredits: price,
            });
            if (agent.recentTrades.length > 14) agent.recentTrades.length = 14;

            peer.recentTrades.unshift({
              id: uid("tr"),
              day: world.day,
              timeLabel,
              counterparty: agent.name,
              action: "bought",
              resource: surplusGood,
              quantity: 1,
              totalCredits: price,
            });
            if (peer.recentTrades.length > 14) peer.recentTrades.length = 14;

            addFloatingEffect(world, agent.x, agent.floor, `+₡${price}`, "#10B981");
          }
        }
      }
    }
  }

  // Dynamic market prices reflecting supply, population, and power grid stress
  const popScale = Math.max(16, world.agents.length);
  const gridStressMult =
    world.powerGrid.gridStatus === "brownout"
      ? 1.45
      : world.powerGrid.gridStatus === "tight"
        ? 1.18
        : 1.0;

  const targetSupply: Record<MarketCommodity, number> = {
    provisions: popScale * 2.4,
    materials: popScale * 1.9,
    energy: popScale * 2.0,
    luxuries: popScale * 0.9,
  };

  for (const commodity of ["provisions", "materials", "energy", "luxuries"] as const) {
    const ratio = targetSupply[commodity] / Math.max(12, world.marketSupply[commodity]);
    const extraMult = commodity === "energy" ? gridStressMult : 1;
    const demandAdjusted =
      BASE_PRICES[commodity] * clamp(ratio, 0.55, 2.2) * mods.priceMult[commodity] * extraMult;
    world.marketPrices[commodity] = Number(
      clamp(world.marketPrices[commodity] * 0.9 + demandAdjusted * 0.1, 4, 140).toFixed(1)
    );
  }

  // 4. Advance Active Technology Research & record live RP/day telemetry
  const baseRp = labsRpThisTick + dcRpThisTick;
  const allocRp = baseRp * (allocMults.research - 1);
  const fellowshipBonus = hasTech(world, "luminary_fellowship") ? baseRp * 0.3 : 0;
  const lumRp = baseRp * (lumMods.researchMult - 1) + fellowshipBonus;
  const totalRpTick = Math.max(0.15, baseRp + allocRp + lumRp);

  if (world.research) {
    const ticksPerDay = 120;
    world.research.rpSources = {
      labs: Number((labsRpThisTick * ticksPerDay).toFixed(1)),
      dataCenter: Number((dcRpThisTick * ticksPerDay).toFixed(1)),
      allocation: Number((allocRp * ticksPerDay).toFixed(1)),
      luminary: Number((lumRp * ticksPerDay).toFixed(1)),
    };
    world.research.rpRatePerDay = Number((totalRpTick * ticksPerDay).toFixed(1));
    advanceResearchProgress(world, totalRpTick, leadResearcherName);
  }

  syncLedgerNet(world.treasury.today);
}

export function resolveDropPointCrate(
  world: WorldState,
  crateId: string,
  forcedPolicy?: DistributionPolicy,
  customSummary?: string
): { policy: DistributionPolicy; recipientsCount: number; summary: string } | null {
  const idx = world.dropPointCrates.findIndex((c) => c.id === crateId);
  if (idx === -1) return null;
  const crate = world.dropPointCrates[idx];
  world.dropPointCrates.splice(idx, 1);

  const structureInfo = SOCIAL_STRUCTURES[world.socialStructure];
  const policy: DistributionPolicy = forcedPolicy ?? crate.chosenPolicy ?? structureInfo.defaultPolicy;
  const timeLabel = formatTimeOfDay(world.minutesOfDay);

  if (world.agents.length === 0) return null;

  let recipients: Agent[] = [];
  const adults = world.agents.filter((a) => a.lifeStage === "adult");
  const eligible = adults.length > 0 ? adults : world.agents;
  const sortedByWealthAsc = [...eligible].sort((a, b) => a.netWorth - b.netWorth);
  const sortedByWealthDesc = [...eligible].sort((a, b) => b.netWorth - a.netWorth);

  if (policy === "equal_ration") {
    recipients = [...world.agents];
  } else if (policy === "need_based") {
    recipients = sortedByWealthAsc.slice(0, Math.max(4, Math.ceil(eligible.length * 0.45)));
  } else if (policy === "guild_priority") {
    const guild = eligible.filter(
      (a) => a.role === "Merchant" || a.role === "Broker" || a.faction === "Exchange Guild"
    );
    recipients = guild.length > 0 ? guild : sortedByWealthDesc.slice(0, Math.ceil(eligible.length * 0.35));
  } else if (policy === "elite_claim") {
    recipients = sortedByWealthDesc.slice(0, Math.max(3, Math.ceil(eligible.length * 0.22)));
  } else {
    recipients = [...eligible]
      .sort((a, b) => b.credits * 0.6 + b.traits.ambition * 2 - (a.credits * 0.6 + a.traits.ambition * 2))
      .slice(0, Math.max(4, Math.ceil(eligible.length * 0.45)));
  }

  let remaining = crate.quantity;
  let extraRoutingNote = "";

  if (crate.resource === "credits") {
    const treasuryCut = Math.round(crate.quantity * 0.2);
    if (treasuryCut > 0) {
      world.treasuryCredits += treasuryCut;
      world.treasury.today.giftsIn += treasuryCut;
      syncLedgerNet(world.treasury.today);
      remaining -= treasuryCut;
      extraRoutingNote = ` (₡${treasuryCut} to Treasury)`;
    }
    const share = Math.max(1, Math.floor(remaining / recipients.length));
    for (const r of recipients) {
      const amt = Math.min(remaining, share);
      if (amt <= 0) break;
      r.credits += amt;
      r.morale = clamp(r.morale + 6, 0, 100);
      r.recentTrades.unshift({
        id: uid("tr"),
        day: world.day,
        timeLabel,
        counterparty: "Floor 1 Drop Point",
        action: "received",
        resource: "credits",
        quantity: amt,
        totalCredits: amt,
      });
      remaining -= amt;
    }
    if (remaining > 0 && recipients[0]) {
      recipients[0].credits += remaining;
    }
  } else {
    if (crate.resource === "energy") {
      // Route 60% of Drop Point Energy Cells straight into the Power Grid Energy Cell Bank!
      const gridCells = Math.max(1, Math.round(crate.quantity * 0.6));
      world.powerGrid.storedEnergyCells = Number(
        ((world.powerGrid.storedEnergyCells ?? 0) + gridCells).toFixed(2)
      );
      remaining = Math.max(0, crate.quantity - gridCells);
      recalcPowerGrid(world);
      extraRoutingNote = ` (+${gridCells} cells loaded into Tower Grid Bank -> +${world.powerGrid.cellDischargeKw} kW live boost)`;
    } else if (crate.resource === "materials") {
      const treasuryMats = Math.max(1, Math.round(crate.quantity * 0.35));
      world.treasury.materials = Number((world.treasury.materials + treasuryMats).toFixed(1));
      remaining = Math.max(0, crate.quantity - treasuryMats);
      extraRoutingNote = ` (+${treasuryMats} stored in Treasury Construction Reserve)`;
    }

    let cursor = 0;
    while (remaining > 0 && recipients.length > 0) {
      const r = recipients[cursor % recipients.length];
      r.inventory[crate.resource] += 1;
      r.morale = clamp(r.morale + 4, 0, 100);
      r.recentTrades.unshift({
        id: uid("tr"),
        day: world.day,
        timeLabel,
        counterparty: "Floor 1 Drop Point",
        action: "received",
        resource: crate.resource,
        quantity: 1,
        totalCredits: Math.round(world.marketPrices[crate.resource]),
      });
      if (r.recentTrades.length > 14) r.recentTrades.length = 14;
      remaining -= 1;
      cursor += 1;
    }
    world.marketSupply[crate.resource] = Math.min(400, world.marketSupply[crate.resource] + crate.quantity);
  }

  if (policy === "elite_claim") {
    const winnerIds = new Set(recipients.map((r) => r.id));
    for (const a of world.agents) {
      if (!winnerIds.has(a.id)) {
        a.morale = clamp(a.morale - 4, 0, 100);
      }
    }
  }

  recalcSocialClasses(world);

  const summary =
    customSummary ||
    `Distributed ${crate.quantity} ${RESOURCE_LABELS[crate.resource]} from Drop Point via ${DISTRIBUTION_POLICY_LABELS[policy]}${extraRoutingNote}.`;

  pushChat(world, {
    channel: "civic",
    senderId: null,
    senderName: "Drop Point Committee",
    senderRole: world.socialStructure,
    floor: 1,
    text: summary,
    isAiGenerated: Boolean(customSummary),
  });

  addFloatingEffect(world, crate.x, 1, `${DISTRIBUTION_POLICY_LABELS[policy]}`, "#F59E0B");

  return { policy, recipientsCount: recipients.length, summary };
}

export function deliverDropPointGift(
  world: WorldState,
  resource: ResourceType,
  quantity: number
): DropPointCrate {
  const dropRoom = world.rooms.find((r) => r.kind === "drop_point");
  const x = dropRoom
    ? dropRoom.x + randRange(80, dropRoom.width - 80)
    : BUILDING_WIDTH / 2;

  const crate: DropPointCrate = {
    id: uid("crate"),
    resource,
    quantity: Math.max(1, Math.round(quantity)),
    arrivedDay: world.day,
    arrivedTimeLabel: formatTimeOfDay(world.minutesOfDay),
    x,
    countdown: 10,
    deliberating: false,
    chosenPolicy: null,
  };

  world.dropPointCrates.push(crate);

  const awake = world.agents.filter((a) => a.state !== "sleeping" && a.lifeStage === "adult");
  const pullCount = Math.min(awake.length, 10);
  for (let i = 0; i < pullCount; i++) {
    const a = awake[Math.floor(Math.random() * awake.length)];
    if (dropRoom) {
      a.targetRoomId = dropRoom.id;
      a.targetFloor = 1;
      a.targetX = clamp(x + randRange(-95, 95), dropRoom.x + 28, dropRoom.x + dropRoom.width - 28);
      a.state = "drop_point";
    }
  }

  addFloatingEffect(world, x, 1, `+${crate.quantity} ${RESOURCE_LABELS[resource]}`, "#F59E0B");

  pushChat(world, {
    channel: "event",
    senderId: null,
    senderName: "Drop Point Desk",
    senderRole: "Floor 1 Atrium",
    floor: 1,
    text: `Supply crate arrived: ${crate.quantity} ${RESOURCE_LABELS[resource]}. Residents are gathering at Floor 1 to decide distribution.`,
    isAiGenerated: false,
  });

  return crate;
}

export function giftAgentDirectly(
  world: WorldState,
  agentId: string,
  resource: ResourceType,
  quantity: number
): Agent | null {
  const agent = world.agents.find((a) => a.id === agentId);
  if (!agent) return null;

  const qty = Math.max(1, Math.round(quantity));
  const timeLabel = formatTimeOfDay(world.minutesOfDay);

  if (resource === "credits") {
    agent.credits += qty;
    agent.morale = clamp(agent.morale + 14, 0, 100);
    addFloatingEffect(world, agent.x, agent.floor, `+₡${qty} Gift`, "#10B981");
  } else {
    agent.inventory[resource] += qty;
    agent.morale = clamp(agent.morale + 12, 0, 100);
    addFloatingEffect(world, agent.x, agent.floor, `+${qty} ${RESOURCE_LABELS[resource]}`, "#10B981");
  }

  agent.recentTrades.unshift({
    id: uid("tr"),
    day: world.day,
    timeLabel,
    counterparty: "Direct Benefactor",
    action: "gifted",
    resource,
    quantity: qty,
    totalCredits: resource === "credits" ? qty : Math.round(world.marketPrices[resource] * qty),
  });
  if (agent.recentTrades.length > 14) agent.recentTrades.length = 14;

  if (agent.traits.altruism > 72 && resource !== "credits" && qty >= 2) {
    const neighbor = world.agents.find(
      (o) =>
        o.id !== agent.id &&
        (o.id === agent.partnerId || o.homeRoomId === agent.homeRoomId || o.floor === agent.floor)
    );
    if (neighbor) {
      const shared = Math.floor(qty / 3);
      if (shared > 0) {
        agent.inventory[resource] -= shared;
        neighbor.inventory[resource] += shared;
        neighbor.morale = clamp(neighbor.morale + 8, 0, 100);
        agent.relationships[neighbor.id] = clamp((agent.relationships[neighbor.id] ?? 0) + 12, 0, 100);
        neighbor.relationships[agent.id] = clamp((neighbor.relationships[agent.id] ?? 0) + 12, 0, 100);
        agent.speechText = `Shared ${shared} ${RESOURCE_LABELS[resource]} with ${neighbor.name}!`;
        agent.speechTimer = 6;
      }
    }
  } else {
    agent.speechText =
      resource === "credits"
        ? `Received ₡${qty} direct grant!`
        : `Received ${qty} ${RESOURCE_LABELS[resource]}!`;
    agent.speechTimer = 6;
  }

  recalcSocialClasses(world);

  pushChat(world, {
    channel: "event",
    senderId: agent.id,
    senderName: agent.name,
    senderRole: agent.role,
    floor: agent.floor,
    text: `Received a direct gift of ${qty} ${RESOURCE_LABELS[resource]}.`,
    isAiGenerated: false,
  });

  return agent;
}

export function triggerGlobalEvent(
  world: WorldState,
  eventInput: Omit<GlobalEvent, "id" | "startedDay" | "daysRemaining">
): GlobalEvent {
  const ev: GlobalEvent = {
    id: uid("evt"),
    startedDay: world.day,
    daysRemaining: Math.max(1, eventInput.durationDays),
    ...eventInput,
  };
  world.activeEvents.unshift(ev);
  if (world.activeEvents.length > 4) {
    world.activeEvents.pop();
  }

  recalcPowerGrid(world);
  world.council.projectQueue = computeCouncilProjectQueue(world);

  pushChat(world, {
    channel: "event",
    senderId: null,
    senderName: "Global Wire",
    senderRole: "Economic Event",
    floor: null,
    text: `${ev.title} (${ev.durationDays}d): ${ev.description}`,
    isAiGenerated: false,
  });

  return ev;
}

export function evaluateSocialEvolution(
  world: WorldState,
  forcedStructure?: SocialStructureType,
  customReason?: string
): { changed: boolean; from: SocialStructureType; to: SocialStructureType; reason: string } {
  const from = world.socialStructure;
  const gini = computeGini(world.agents);
  const avgMorale =
    world.agents.reduce((s, a) => s + a.morale, 0) / Math.max(1, world.agents.length);
  const avgAltruism =
    world.agents.reduce((s, a) => s + a.traits.altruism, 0) / Math.max(1, world.agents.length);
  const avgAmbition =
    world.agents.reduce((s, a) => s + a.traits.ambition, 0) / Math.max(1, world.agents.length);
  const avgSociability =
    world.agents.reduce((s, a) => s + a.traits.sociability, 0) / Math.max(1, world.agents.length);

  let to: SocialStructureType = from;
  let reason = customReason ?? "";

  if (forcedStructure) {
    to = forcedStructure;
    reason =
      reason ||
      `Building Council enacted ${to} following deliberation (Gini ${gini.toFixed(2)}, Morale ${Math.round(avgMorale)}%).`;
  } else {
    if (gini >= 0.44 && avgAmbition >= 56 && avgAltruism < 54) {
      to = "Penthouse Oligarchy";
      reason = `Rising wealth concentration (Gini ${gini.toFixed(2)}) allowed upper-floor patrons to consolidate governance.`;
    } else if ((avgMorale < 56 && gini >= 0.34) || avgAltruism >= 64) {
      to = "Mutual Aid Cooperative";
      reason = `Residents organized a Mutual Aid Cooperative to stabilize rent and share Drop Point supplies.`;
    } else if (world.tradeCountToday > world.agents.length * 1.4 && avgAmbition >= 55) {
      to = "Merchant Syndicate";
      reason = `Surging arcade volume empowered shopkeepers and brokers into a Merchant Syndicate.`;
    } else if (avgSociability >= 60 && avgMorale >= 66) {
      to = "Civic Assembly";
      reason = `High resident engagement and strong morale established an open Civic Assembly.`;
    } else {
      to = "Open Market Commons";
      reason = `Balanced trade and moderate wealth spread restored Open Market Commons.`;
    }
  }

  world.lastGovernanceDay = world.day;
  if (to !== from) {
    world.socialStructure = to;
    world.taxRate = SOCIAL_STRUCTURES[to].taxRate;
    world.socialHistory.unshift({
      id: uid("soc"),
      day: world.day,
      from,
      to,
      reason,
    });
    if (world.socialHistory.length > 30) world.socialHistory.length = 30;

    const hall = world.rooms.find(
      (r) => r.id === "f8-council" && r.developmentState === "operational"
    );
    const floor = hall ? 8 : 1;

    pushChat(world, {
      channel: "civic",
      senderId: null,
      senderName: "Building Council",
      senderRole: "Governance Shift",
      floor,
      text: `Social structure shifted from ${from} to ${to}. ${reason}`,
      isAiGenerated: Boolean(customReason),
    });

    addFloatingEffect(world, BUILDING_WIDTH / 2, floor, `Now: ${to}`, "#F59E0B");
    return { changed: true, from, to, reason };
  }

  return { changed: false, from, to, reason };
}

function settleEndOfDay(world: WorldState): void {
  const mods = getActiveModifiers(world);
  const allocMults = getAllocationMultipliers(world.allocations);
  const lumMods = getLuminaryModifiers(world);
  const taxEff = hasTech(world, "civic_charter_analytics") ? 1.15 : 1.0;
  const taxFrictionRelief = hasTech(world, "civic_charter_analytics") ? 0.6 : 1.0;
  const baseIndivRate = clamp(world.taxPolicy?.individualRate ?? world.taxRate ?? 0.1, 0, 0.35);
  const bizRate = clamp(world.taxPolicy?.businessRate ?? 0.12, 0, 0.4);

  let collectedTaxes = 0;
  let collectedRent = 0;

  // Tax morale friction when levies climb high
  const highTaxPenalty =
    (Math.max(0, baseIndivRate - 0.14) * 32 + Math.max(0, bizRate - 0.18) * 18) *
    taxFrictionRelief *
    lumMods.taxFrictionMult;

  for (const agent of world.agents) {
    if (agent.lifeStage === "adult") {
      const home = world.rooms.find((r) => r.id === agent.homeRoomId);
      const splitFactor = agent.partnerId ? 0.55 : 1;
      const rentDue = Math.round((home?.rentPerDay ?? 0) * mods.rent * splitFactor);
      if (rentDue > 0) {
        const paid = Math.min(agent.credits, rentDue);
        agent.credits -= paid;
        const treasuryRentBase = Math.round(paid * 0.45);
        world.treasuryCredits += treasuryRentBase;
        collectedRent += treasuryRentBase;
        const landlords = world.agents.filter((a) => a.role === "Landlord");
        if (landlords.length > 0 && paid > 0) {
          const landlord = landlords[Math.floor(Math.random() * landlords.length)];
          landlord.credits += Math.round(paid * 0.55);
        } else {
          const extra = Math.round(paid * 0.55);
          world.treasuryCredits += extra;
          collectedRent += extra;
        }
        if (paid < rentDue) {
          agent.morale = clamp(agent.morale - 6, 0, 100);
        }
      }

      if (agent.dailyIncome > 0) {
        const effectiveRate =
          world.socialStructure === "Mutual Aid Cooperative" && agent.socialClass === "Elite"
            ? Math.min(0.45, baseIndivRate * 1.35)
            : baseIndivRate;
        const tax = Math.round(agent.dailyIncome * effectiveRate * taxEff);
        const paidTax = Math.min(agent.credits, tax);
        agent.credits = Math.max(0, agent.credits - paidTax);
        collectedTaxes += paidTax;
      }

      if (highTaxPenalty > 0.2) {
        agent.morale = clamp(agent.morale - highTaxPenalty, 0, 100);
      }
    }

    if (mods.moralePerDay !== 0) {
      agent.morale = clamp(agent.morale + mods.moralePerDay * 0.6, 0, 100);
    }
  }

  world.treasuryCredits += collectedTaxes;
  world.treasury.today.individualTaxIn += collectedTaxes;
  world.treasury.today.rentIn += collectedRent;

  // Settle daily Short-Term Energy Import Contracts
  const expiredContracts: EnergyImportContract[] = [];
  for (const contract of world.energyContracts ?? []) {
    contract.daysRemaining -= 1;
    if (contract.daysRemaining > 0) {
      const fee = Math.min(world.treasuryCredits, contract.dailyCostCredits);
      world.treasuryCredits = Math.max(0, world.treasuryCredits - fee);
      world.treasury.today.energyContractsOut += fee;
    } else {
      expiredContracts.push(contract);
    }
  }
  if (expiredContracts.length > 0) {
    world.energyContracts = world.energyContracts.filter((c) => c.daysRemaining > 0);
    for (const c of expiredContracts) {
      pushChat(world, {
        channel: "event",
        senderId: null,
        senderName: "Grid Dispatch",
        senderRole: "Contract Ended",
        floor: 1,
        text: `Short-term power contract "${c.name}" (+${c.kwSupplied} kW) expired.`,
        isAiGenerated: false,
        source: "system",
      });
    }
  }

  if (
    (world.socialStructure === "Mutual Aid Cooperative" ||
      world.socialStructure === "Civic Assembly") &&
    world.treasuryCredits > 260 &&
    world.agents.length > 0
  ) {
    const payoutPool = Math.round((world.treasuryCredits - 160) * 0.35);
    const targets =
      world.socialStructure === "Mutual Aid Cooperative"
        ? world.agents.filter(
            (a) => a.lifeStage === "adult" && (a.socialClass === "Precariat" || a.socialClass === "Worker")
          )
        : world.agents.filter((a) => a.lifeStage === "adult");
    if (targets.length > 0 && payoutPool > 0) {
      const stipend = Math.max(2, Math.floor(payoutPool / targets.length));
      const totalOut = stipend * targets.length;
      for (const t of targets) {
        t.credits += stipend;
        t.morale = clamp(t.morale + 3, 0, 100);
      }
      world.treasuryCredits = Math.max(0, world.treasuryCredits - totalOut);
      world.treasury.today.stipendsOut += totalOut;
    }
  }

  for (const room of world.rooms) {
    if (room.developmentState === "operational" && room.kind === "shop") {
      room.stock = Math.min(100, room.stock + Math.round(6 * mods.prod * allocMults.consumerGoods));
    }
    room.revenueToday = 0;
  }

  // Finalize daily Treasury Accounting Ledger
  syncLedgerNet(world.treasury.today);
  world.treasury.ledgerHistory.push({ ...world.treasury.today });
  if (world.treasury.ledgerHistory.length > 24) {
    world.treasury.ledgerHistory.shift();
  }
  world.treasury.today = createEmptyLedgerDay(world.day + 1);

  recalcPowerGrid(world);
  recalcOccupancy(world);
  recalcSocialClasses(world);

  const gini = Number(computeGini(world.agents).toFixed(3));
  const avgMorale = Math.round(
    world.agents.reduce((s, a) => s + a.morale, 0) / Math.max(1, world.agents.length)
  );
  const snapshot: EconomicSnapshot = {
    day: world.day,
    population: world.agents.length,
    gdp: Math.round(world.gdpToday),
    tradeVolume: Math.round(world.tradeVolumeToday),
    tradeCount: world.tradeCountToday,
    gini,
    avgMorale,
    totalCredits: Math.round(world.agents.reduce((s, a) => s + a.credits, 0)),
    prices: { ...world.marketPrices },
    classCounts: countClasses(world.agents),
    socialStructure: world.socialStructure,
  };
  world.history.push(snapshot);
  if (world.history.length > 60) {
    world.history.shift();
  }

  // Organic Occupancy Growth: newcomers move in ONLY once tower is Open for Occupancy and has open beds!
  const freeBeds = Math.min(MAX_POPULATION, world.housingCapacity) - world.agents.length;
  if (
    world.autoGrowPopulation &&
    world.occupancyPhase !== "pre_occupancy" &&
    freeBeds > 0 &&
    avgMorale >= 54
  ) {
    const waveSize = Math.min(freeBeds, avgMorale >= 74 ? 4 : 2);
    const names = new Set(world.agents.map((a) => a.name));
    const arrived: Agent[] = [];
    for (let i = 0; i < waveSize; i++) {
      const newbie = createAgent(world.rooms, names);
      world.agents.push(newbie);
      arrived.push(newbie);
    }
    if (arrived.length > 0) {
      pushChat(world, {
        channel: "social",
        senderId: arrived.length === 1 ? arrived[0].id : null,
        senderName: arrived.length === 1 ? arrived[0].name : "Occupancy Desk",
        senderRole: arrived.length === 1 ? arrived[0].role : "New Arrivals",
        floor: arrived[0].floor,
        text:
          arrived.length === 1
            ? `Moved into Meridian Tower (${world.agents.length}/${world.housingCapacity} beds occupied).`
            : `${arrived.length} new citizens moved into Meridian Tower (${world.agents.length}/${world.housingCapacity} beds occupied).`,
        isAiGenerated: false,
      });
      recalcSocialClasses(world);
    }
  }

  // Sparse, random once-in-a-generation Luminary arrival
  const existingLums = world.agents.filter((a) => a.luminary);
  const lastLumDay = existingLums.reduce((max, a) => Math.max(max, a.luminary?.arrivedDay ?? 0), 0);
  if (
    world.occupancyPhase !== "pre_occupancy" &&
    world.agents.length < MAX_POPULATION &&
    existingLums.length < 2 &&
    world.day >= 4 &&
    world.day - lastLumDay >= 5 &&
    Math.random() < (hasTech(world, "luminary_fellowship") ? 0.22 : 0.14)
  ) {
    spawnLuminary(world);
  }

  // Expire finished global events
  for (const ev of world.activeEvents) {
    ev.daysRemaining -= 1;
  }
  const expired = world.activeEvents.filter((e) => e.daysRemaining <= 0);
  world.activeEvents = world.activeEvents.filter((e) => e.daysRemaining > 0);
  for (const e of expired) {
    pushChat(world, {
      channel: "event",
      senderId: null,
      senderName: "Global Wire",
      senderRole: "Event Ended",
      floor: null,
      text: `${e.title} has concluded.`,
      isAiGenerated: false,
    });
  }

  // Scheduled Council Planning Session
  if (world.day + 1 >= world.council.nextPlanningDay) {
    runCouncilPlanning(world);
  }

  // Scheduled Democratic Council Election once tower is open for occupancy
  if (
    world.occupancyPhase !== "pre_occupancy" &&
    world.day + 1 >= world.council.nextElectionDay &&
    world.agents.filter((a) => a.lifeStage === "adult").length >= 12
  ) {
    runCouncilElection(world);
  }

  if (world.day - world.lastGovernanceDay >= 3 && world.occupancyPhase !== "pre_occupancy") {
    evaluateSocialEvolution(world);
  }

  world.gdpToday = 0;
  world.tradeVolumeToday = 0;
  world.tradeCountToday = 0;
  world.computeYieldToday = 0;
  for (const agent of world.agents) {
    agent.dailyIncome = 0;
    agent.tradesToday = 0;
  }
}

export function stepWorld(
  world: WorldState,
  dtSeconds: number,
  speedMultiplier: number
): { dayEnded: boolean; resolvedCrates: DropPointCrate[] } {
  const scaledDt = Math.min(0.12, dtSeconds) * speedMultiplier;
  if (scaledDt <= 0) return { dayEnded: false, resolvedCrates: [] };

  const prevMinute = Math.floor(world.minutesOfDay);
  world.minutesOfDay += scaledDt * 4.5;
  let dayEnded = false;

  if (world.minutesOfDay >= 1440) {
    world.minutesOfDay -= 1440;
    settleEndOfDay(world);
    world.day += 1;
    dayEnded = true;
  }

  const currMinute = Math.floor(world.minutesOfDay);

  updateElevators(world, scaledDt);

  const walkSpeed = 76;
  const dtDays = (scaledDt * 4.5) / 1440;

  for (const agent of world.agents) {
    if (agent.lifeStage !== "adult") {
      const schoolBoost = agent.state === "studying" ? 1.35 : 1.0;
      agent.ageDays += dtDays * 2.5 * schoolBoost;
      const g = computeGrowthScale(agent.ageDays);
      agent.lifeStage = g.lifeStage;
      agent.growthScale = g.growthScale;

      if (g.lifeStage === "adult") {
        const educated = agent.educationLevel >= 55;
        const careerRoles: AgentRole[] = educated
          ? ["Researcher", "Educator", "Broker", "Artisan", "Civic Organizer", "Merchant"]
          : ["Merchant", "Office Worker", "Artisan", "Civic Organizer", "Freelancer"];
        agent.role = pick(careerRoles);
        agent.coatColor = ROLE_COAT_COLORS[agent.role].coat;
        agent.accentColor = ROLE_COAT_COLORS[agent.role].accent;
        agent.workRoomId = pickWorkRoom(world.rooms, agent.role).id;
        agent.faction = assignFaction(agent.traits, agent.role);

        const gradBonus = educated ? 95 : 55;
        agent.credits += gradBonus;
        if (educated) {
          agent.traits.conscientiousness = clamp(agent.traits.conscientiousness + 10, 0, 100);
        }
        addFloatingEffect(world, agent.x, agent.floor, `Grew up: ${agent.role}`, "#10B981");
        pushChat(world, {
          channel: "social",
          senderId: agent.id,
          senderName: agent.name,
          senderRole: agent.role,
          floor: agent.floor,
          text: educated
            ? `Graduated from Meridian School and began working as a ${agent.role}!`
            : `Came of age in Meridian Tower and started working as a ${agent.role}!`,
          isAiGenerated: false,
        });
      }
    }

    if (agent.speechTimer > 0) {
      agent.speechTimer = Math.max(0, agent.speechTimer - dtSeconds);
      if (agent.speechTimer === 0) agent.speechText = null;
    }

    if (agent.elevatorId !== null) {
      continue;
    }

    const agentSpeed = walkSpeed * (0.68 + agent.growthScale * 0.32);

    if (agent.floor !== agent.targetFloor) {
      const targetShaft =
        Math.abs(agent.x - ELEVATOR_SHAFTS[0]) <= Math.abs(agent.x - ELEVATOR_SHAFTS[1])
          ? ELEVATOR_SHAFTS[0]
          : ELEVATOR_SHAFTS[1];
      const dx = targetShaft - agent.x;
      if (Math.abs(dx) > 4) {
        agent.facing = dx >= 0 ? 1 : -1;
        agent.x += Math.sign(dx) * Math.min(Math.abs(dx), agentSpeed * scaledDt);
        agent.walkPhase += scaledDt * 9;
      }
      continue;
    }

    const dx = agent.targetX - agent.x;
    if (Math.abs(dx) > 3) {
      agent.facing = dx >= 0 ? 1 : -1;
      agent.x += Math.sign(dx) * Math.min(Math.abs(dx), agentSpeed * scaledDt);
      agent.walkPhase += scaledDt * 8.5;
    } else {
      agent.currentRoomId = agent.targetRoomId;
    }
  }

  for (const fx of world.floatingEffects) {
    fx.life -= dtSeconds * 0.55;
  }
  world.floatingEffects = world.floatingEffects.filter((fx) => fx.life > 0);

  const resolvedCrates: DropPointCrate[] = [];
  for (const crate of [...world.dropPointCrates]) {
    crate.countdown -= dtSeconds * Math.min(2.5, speedMultiplier);
    if (crate.countdown <= 0 && !crate.deliberating) {
      resolvedCrates.push(crate);
      resolveDropPointCrate(world, crate.id);
    }
  }

  if (currMinute !== prevMinute && currMinute % 12 === 0) {
    world.totalTicks += 1;
    recalcPowerGrid(world);
    performEconomicTick(world);
    updateRelationshipsAndBirths(world);
    updateBuildingProjects(world);
    recalcOccupancy(world);

    for (const agent of world.agents) {
      if (agent.elevatorId === null && Math.random() < 0.28) {
        chooseRoomTarget(agent, world);
      }
    }
    recalcSocialClasses(world);
  }

  return { dayEnded, resolvedCrates };
}

export function spawnCustomAgents(
  world: WorldState,
  count: number,
  options: CreateAgentOptions = {}
): Agent[] {
  const names = new Set(world.agents.map((a) => a.name));
  const created: Agent[] = [];
  const allowed = Math.min(count, MAX_POPULATION - world.agents.length);
  for (let i = 0; i < allowed; i++) {
    const a = createAgent(
      world.rooms,
      names,
      i === 0 ? options : { role: options.role, traits: options.traits }
    );
    world.agents.push(a);
    created.push(a);
  }
  recalcSocialClasses(world);
  return created;
}

export function updateAgentProfile(
  world: WorldState,
  agentId: string,
  updates: {
    name?: string;
    gender?: Gender;
    role?: AgentRole;
    bio?: string;
    traits?: PersonalityTraits;
  }
): Agent | null {
  const agent = world.agents.find((a) => a.id === agentId);
  if (!agent) return null;

  if (updates.name && updates.name.trim()) agent.name = updates.name.trim();
  if (updates.gender && GENDERS.includes(updates.gender)) agent.gender = updates.gender;
  if (updates.bio !== undefined) agent.bio = updates.bio.trim();
  if (updates.traits) {
    agent.traits = {
      ambition: clamp(Math.round(updates.traits.ambition), 0, 100),
      altruism: clamp(Math.round(updates.traits.altruism), 0, 100),
      sociability: clamp(Math.round(updates.traits.sociability), 0, 100),
      riskAppetite: clamp(Math.round(updates.traits.riskAppetite), 0, 100),
      conscientiousness: clamp(Math.round(updates.traits.conscientiousness), 0, 100),
    };
  }
  if (updates.role && updates.role !== agent.role) {
    agent.role = updates.role;
    agent.coatColor = ROLE_COAT_COLORS[updates.role].coat;
    agent.accentColor = ROLE_COAT_COLORS[updates.role].accent;
    if (updates.role !== "Child") {
      const newWork = pickWorkRoom(world.rooms, updates.role);
      agent.workRoomId = newWork.id;
    }
  }

  agent.faction = assignFaction(agent.traits, agent.role);
  return agent;
}

export function deliverTreasuryGift(
  world: WorldState,
  resource: ResourceType,
  quantity: number
): { summary: string } {
  const qty = Math.max(1, Math.round(quantity));
  let summary = "";

  if (resource === "credits") {
    world.treasuryCredits += qty;
    world.treasury.today.giftsIn += qty;
    syncLedgerNet(world.treasury.today);
    summary = `Deposited ₡${qty} directly into Tower Treasury.`;
    addFloatingEffect(world, BUILDING_WIDTH / 2, 1, `+₡${qty} Treasury`, "#10B981");
  } else if (resource === "energy") {
    world.powerGrid.storedEnergyCells = Number(
      ((world.powerGrid.storedEnergyCells ?? 0) + qty).toFixed(2)
    );
    recalcPowerGrid(world);
    world.council.projectQueue = computeCouncilProjectQueue(world);
    summary = `Loaded +${qty} Energy Cells into the Power Grid Cell Bank (${world.powerGrid.storedEnergyCells.toFixed(1)} stored · +${world.powerGrid.cellDischargeKw} kW live boost).`;
    addFloatingEffect(world, BUILDING_WIDTH / 2, 1, `+${qty} Grid Cells`, "#F59E0B");
  } else if (resource === "materials") {
    world.treasury.materials = Number((world.treasury.materials + qty).toFixed(1));
    summary = `Stockpiled +${qty} Raw Materials in Tower Treasury for construction & upgrades.`;
    addFloatingEffect(world, BUILDING_WIDTH / 2, 1, `+${qty} Treasury Mat`, "#38BDF8");
  } else if (resource === "provisions") {
    world.treasury.provisions = Number((world.treasury.provisions + qty).toFixed(1));
    world.marketSupply.provisions = Math.min(400, world.marketSupply.provisions + qty);
    summary = `Added +${qty} Provisions to Tower Treasury reserves.`;
  } else {
    world.treasury.luxuries = Number((world.treasury.luxuries + qty).toFixed(1));
    summary = `Added +${qty} Luxury Goods to Tower Treasury reserves.`;
  }

  pushChat(world, {
    channel: "event",
    senderId: null,
    senderName: "Treasury Desk",
    senderRole: "Direct Grant",
    floor: 1,
    text: summary,
    isAiGenerated: false,
    source: "system",
  });

  return { summary };
}

export function setTaxPolicy(
  world: WorldState,
  individualRate: number,
  businessRate: number
): void {
  world.taxPolicy = {
    individualRate: Number(clamp(individualRate, 0, 0.35).toFixed(2)),
    businessRate: Number(clamp(businessRate, 0, 0.4).toFixed(2)),
  };
  world.taxRate = world.taxPolicy.individualRate;
}

export function setResourceAllocations(
  world: WorldState,
  next: ResourceAllocations
): ResourceAllocations {
  const keys: Array<keyof ResourceAllocations> = [
    "infrastructure",
    "research",
    "production",
    "consumerGoods",
    "education",
  ];
  const rawSum = keys.reduce((s, k) => s + Math.max(0, next[k]), 0);
  if (rawSum <= 0) {
    world.allocations = {
      infrastructure: 20,
      research: 20,
      production: 20,
      consumerGoods: 20,
      education: 20,
    };
    return world.allocations;
  }
  const normalized: ResourceAllocations = {
    infrastructure: Math.round((Math.max(0, next.infrastructure) / rawSum) * 100),
    research: Math.round((Math.max(0, next.research) / rawSum) * 100),
    production: Math.round((Math.max(0, next.production) / rawSum) * 100),
    consumerGoods: Math.round((Math.max(0, next.consumerGoods) / rawSum) * 100),
    education: Math.round((Math.max(0, next.education) / rawSum) * 100),
  };
  const diff =
    100 -
    (normalized.infrastructure +
      normalized.research +
      normalized.production +
      normalized.consumerGoods +
      normalized.education);
  normalized.infrastructure = clamp(normalized.infrastructure + diff, 0, 100);
  world.allocations = normalized;
  return normalized;
}

export function setCellBankMode(world: WorldState, mode: EnergyCellBankMode): void {
  world.powerGrid.cellBankMode = mode;
  recalcPowerGrid(world);
  world.council.projectQueue = computeCouncilProjectQueue(world);
}

export function feedEnergyCellsToGrid(world: WorldState, count: number): number {
  const transfer = Math.min(Math.max(0, count), Math.floor(world.treasury.energyCells));
  if (transfer <= 0) return 0;
  world.treasury.energyCells = Number((world.treasury.energyCells - transfer).toFixed(1));
  world.powerGrid.storedEnergyCells = Number(
    ((world.powerGrid.storedEnergyCells ?? 0) + transfer).toFixed(2)
  );
  recalcPowerGrid(world);
  world.council.projectQueue = computeCouncilProjectQueue(world);
  addFloatingEffect(world, BUILDING_WIDTH / 2, 1, `+${transfer} Cells -> Grid`, "#F59E0B");
  return transfer;
}

export function signEnergyContract(
  world: WorldState,
  offerId: string
): { ok: boolean; contract?: EnergyImportContract; reason?: string } {
  const offer = ENERGY_CONTRACT_OFFERS.find((o) => o.id === offerId);
  if (!offer) return { ok: false, reason: "Unknown contract offer." };
  if ((world.energyContracts?.length ?? 0) >= 3) {
    return { ok: false, reason: "Maximum 3 simultaneous import contracts active." };
  }
  if (world.treasuryCredits < offer.dailyCostCredits) {
    return {
      ok: false,
      reason: `Treasury needs at least ₡${offer.dailyCostCredits} for Day 1 tariff (has ₡${Math.round(world.treasuryCredits)}).`,
    };
  }

  world.treasuryCredits -= offer.dailyCostCredits;
  world.treasury.today.energyContractsOut += offer.dailyCostCredits;
  syncLedgerNet(world.treasury.today);

  const contract: EnergyImportContract = {
    id: uid("pwr"),
    offerId: offer.id,
    name: offer.name,
    provider: offer.provider,
    kwSupplied: offer.kwSupplied,
    dailyCostCredits: offer.dailyCostCredits,
    daysRemaining: offer.durationDays,
    startedDay: world.day,
  };
  world.energyContracts = [...(world.energyContracts ?? []), contract];
  recalcPowerGrid(world);
  world.council.projectQueue = computeCouncilProjectQueue(world);

  addFloatingEffect(world, BUILDING_WIDTH / 2, 1, `+${offer.kwSupplied} kW Imported`, "#38BDF8");
  pushChat(world, {
    channel: "civic",
    senderId: null,
    senderName: "Grid Dispatch",
    senderRole: "Energy Import",
    floor: 1,
    text: `Signed ${offer.name} (+${offer.kwSupplied} kW for ${offer.durationDays}d at ₡${offer.dailyCostCredits}/day).`,
    isAiGenerated: false,
    source: "system",
  });

  return { ok: true, contract };
}

export function cancelEnergyContract(world: WorldState, contractId: string): boolean {
  const idx = (world.energyContracts ?? []).findIndex((c) => c.id === contractId);
  if (idx === -1) return false;
  const [removed] = world.energyContracts.splice(idx, 1);
  recalcPowerGrid(world);
  world.council.projectQueue = computeCouncilProjectQueue(world);
  pushChat(world, {
    channel: "civic",
    senderId: null,
    senderName: "Grid Dispatch",
    senderRole: "Contract Cancelled",
    floor: 1,
    text: `Terminated ${removed.name} (+${removed.kwSupplied} kW) early to save Treasury fees.`,
    isAiGenerated: false,
    source: "system",
  });
  return true;
}

export function selectActiveResearch(
  world: WorldState,
  techId: TechId
): { ok: boolean; reason?: string } {
  const node = TECH_TREE.find((t) => t.id === techId);
  if (!node) return { ok: false, reason: "Unknown technology." };
  if (world.research.completedTechIds.includes(techId)) {
    return { ok: false, reason: "Already researched." };
  }
  const missing = node.prerequisites.filter(
    (p) => !world.research.completedTechIds.includes(p)
  );
  if (missing.length > 0) {
    return { ok: false, reason: `Requires prerequisite tech first.` };
  }

  world.research.activeTechId = techId;
  world.research.userDirected = true;
  appendResearchLog(
    world,
    techId,
    `Directive: Prioritized ${node.name}`,
    `Research teams redirected benches and Data Center compute cycles to ${node.name}.`,
    "Tower Director"
  );
  return { ok: true };
}

export function fundResearchProject(
  world: WorldState,
  techId: TechId,
  credits = 60,
  materials = 2
): { ok: boolean; rpAdded?: number; reason?: string } {
  const node = TECH_TREE.find((t) => t.id === techId);
  if (!node) return { ok: false, reason: "Unknown technology." };
  if (world.research.completedTechIds.includes(techId)) {
    return { ok: false, reason: "Technology is already complete." };
  }
  const missing = node.prerequisites.filter(
    (p) => !world.research.completedTechIds.includes(p)
  );
  if (missing.length > 0) {
    return { ok: false, reason: "Unlock prerequisite technology first." };
  }
  if (world.treasuryCredits < credits) {
    return { ok: false, reason: `Needs ₡${credits} in Treasury (has ₡${Math.round(world.treasuryCredits)}).` };
  }
  if (world.treasury.materials < materials) {
    return { ok: false, reason: `Needs ${materials} Materials in Treasury (has ${Math.floor(world.treasury.materials)}).` };
  }

  world.treasuryCredits -= credits;
  world.treasury.materials = Number((world.treasury.materials - materials).toFixed(1));
  world.treasury.today.researchOut += credits;
  syncLedgerNet(world.treasury.today);

  world.research.activeTechId = techId;
  world.research.userDirected = true;
  const rpAdded = 22;
  appendResearchLog(
    world,
    techId,
    `Prototype Grant (+${rpAdded} RP)`,
    `Allocated ₡${credits} & ${materials} Materials from Treasury to accelerate ${node.name}.`,
    "Treasury R&D Grant"
  );
  advanceResearchProgress(world, rpAdded, "Treasury R&D Grant");
  return { ok: true, rpAdded };
}

export function upgradeRoomSystem(
  world: WorldState,
  roomId: string
): { ok: boolean; room?: Room; reason?: string } {
  const room = world.rooms.find((r) => r.id === roomId);
  if (!room || room.developmentState !== "operational") {
    return { ok: false, reason: "Room must be operational before upgrading." };
  }
  const spec = getRoomUpgradeSpec(room.kind, room.upgradeLevel ?? 1);
  if (!spec) {
    return { ok: false, reason: "System is already at maximum tier (Mk III)." };
  }
  if (!hasTech(world, spec.requiredTech)) {
    const reqNode = TECH_TREE.find((t) => t.id === spec.requiredTech);
    return {
      ok: false,
      reason: `Requires ${reqNode?.name ?? spec.requiredTech} technology first.`,
    };
  }
  if (world.treasuryCredits < spec.creditsCost) {
    return {
      ok: false,
      reason: `Needs ₡${spec.creditsCost} Treasury credits (has ₡${Math.round(world.treasuryCredits)}).`,
    };
  }
  if (world.treasury.materials < spec.materialsCost) {
    return {
      ok: false,
      reason: `Needs ${spec.materialsCost} Treasury materials (has ${Math.floor(world.treasury.materials)}).`,
    };
  }
  const totalAvailCells =
    (world.treasury.energyCells ?? 0) + (world.powerGrid.storedEnergyCells ?? 0);
  if (totalAvailCells < spec.energyCellsCost) {
    return {
      ok: false,
      reason: `Needs ${spec.energyCellsCost} Energy Cells across Treasury/Grid Bank (has ${Math.floor(totalAvailCells)}).`,
    };
  }

  // Deduct credits, materials, and energy cells cleanly
  world.treasuryCredits -= spec.creditsCost;
  world.treasury.today.constructionOut += spec.creditsCost;
  syncLedgerNet(world.treasury.today);
  world.treasury.materials = Number((world.treasury.materials - spec.materialsCost).toFixed(1));

  let cellsLeft = spec.energyCellsCost;
  const fromTreasury = Math.min(cellsLeft, world.treasury.energyCells);
  world.treasury.energyCells = Number((world.treasury.energyCells - fromTreasury).toFixed(1));
  cellsLeft -= fromTreasury;
  if (cellsLeft > 0) {
    world.powerGrid.storedEnergyCells = Math.max(
      0,
      Number((world.powerGrid.storedEnergyCells - cellsLeft).toFixed(2))
    );
  }

  room.upgradeLevel = spec.targetLevel;
  room.powerGenerationKw = Math.max(0, room.powerGenerationKw + spec.powerGenDeltaKw);
  room.powerDrawKw = Math.max(0, room.powerDrawKw + spec.powerDrawDeltaKw);
  room.housingBeds = Math.max(0, room.housingBeds + spec.housingBedsDelta);

  recalcPowerGrid(world);
  recalcOccupancy(world);
  world.council.projectQueue = computeCouncilProjectQueue(world);

  addFloatingEffect(
    world,
    room.x + room.width / 2,
    room.floor,
    `Upgraded: Mk ${spec.targetLevel === 2 ? "II" : "III"}!`,
    "#10B981"
  );
  pushChat(world, {
    channel: "civic",
    senderId: null,
    senderName: "Engineering Corps",
    senderRole: `${formatFloorShort(room.floor)} Upgrade`,
    floor: room.floor,
    text: `Upgraded ${room.name} to ${spec.label}: ${spec.description}`,
    isAiGenerated: false,
    source: "system",
  });

  return { ok: true, room };
}

export function spawnLuminary(
  world: WorldState,
  preferredArchetypeId?: LuminaryArchetypeId
): Agent | null {
  if (world.agents.length >= MAX_POPULATION) return null;

  const activeIds = new Set(
    world.agents.filter((a) => a.luminary).map((a) => a.luminary!.archetypeId)
  );
  let candidates = LUMINARY_ARCHETYPES.filter((a) => !activeIds.has(a.id));
  if (candidates.length === 0) return null;

  let chosen = preferredArchetypeId
    ? candidates.find((c) => c.id === preferredArchetypeId)
    : undefined;

  if (!chosen) {
    // Meridian Fellowship Endowment strongly tilts toward beneficial Luminaries
    if (hasTech(world, "luminary_fellowship") && Math.random() < 0.78) {
      const beneficial = candidates.filter((c) => c.alignment === "beneficial");
      if (beneficial.length > 0) candidates = beneficial;
    }
    chosen = pick(candidates);
  }

  const names = new Set(world.agents.map((a) => a.name));
  const agent = createAgent(world.rooms, names, {
    name: chosen.name,
    gender: chosen.gender,
    role: chosen.role,
    traits: { ...chosen.traits },
    bio: chosen.bio,
    startingCredits: chosen.startingCredits,
  });

  agent.luminary = {
    archetypeId: chosen.id,
    title: chosen.title,
    alignment: chosen.alignment,
    impactSummary: chosen.impactSummary,
    auraColor: chosen.auraColor,
    arrivedDay: world.day,
  };
  agent.civicContribution = 28;
  agent.morale = chosen.alignment === "beneficial" ? 90 : 78;

  world.agents.push(agent);
  recalcPowerGrid(world);
  recalcSocialClasses(world);

  addFloatingEffect(world, agent.x, agent.floor, `★ ${chosen.title}`, chosen.auraColor);
  pushChat(world, {
    channel: "event",
    senderId: agent.id,
    senderName: agent.name,
    senderRole: `Luminary · ${chosen.title}`,
    floor: agent.floor,
    text: `A once-in-a-generation citizen arrived at Meridian Tower: ${agent.name} (${chosen.title}). ${chosen.impactSummary}`,
    isAiGenerated: false,
    source: "system",
  });

  return agent;
}

export function saveWorld(world: WorldState): void {
  try {
    const slim: WorldState = {
      ...world,
      floatingEffects: [],
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(slim));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export function loadWorld(): WorldState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorldState;
    if (
      !parsed ||
      !Array.isArray(parsed.agents) ||
      !Array.isArray(parsed.rooms) ||
      !parsed.powerGrid ||
      !parsed.council
    ) {
      return null;
    }

    // Backwards-compatible migration for saved worlds from earlier versions
    const defaultRooms = createInitialRooms();
    for (const defRoom of defaultRooms) {
      if (!parsed.rooms.some((r) => r.id === defRoom.id)) {
        parsed.rooms.push(defRoom);
      }
    }
    for (const r of parsed.rooms) {
      if (typeof r.upgradeLevel !== "number") r.upgradeLevel = 1;
    }

    if (typeof parsed.powerGrid.storedEnergyCells !== "number") {
      parsed.powerGrid.storedEnergyCells = 8;
    }
    if (!parsed.powerGrid.cellBankMode) {
      parsed.powerGrid.cellBankMode = "peak_shaving";
    }
    if (typeof parsed.powerGrid.cellDischargeKw !== "number") {
      parsed.powerGrid.cellDischargeKw = 0;
    }
    if (typeof parsed.powerGrid.contractedKw !== "number") {
      parsed.powerGrid.contractedKw = 0;
    }
    if (!Array.isArray(parsed.energyContracts)) {
      parsed.energyContracts = [];
    }
    if (!parsed.taxPolicy) {
      parsed.taxPolicy = {
        individualRate: clamp(parsed.taxRate ?? 0.1, 0, 0.35),
        businessRate: 0.12,
      };
    }
    if (!parsed.allocations) {
      parsed.allocations = {
        infrastructure: 25,
        research: 20,
        production: 20,
        consumerGoods: 20,
        education: 15,
      };
    }
    if (!parsed.treasury) {
      parsed.treasury = {
        materials: 20,
        provisions: 16,
        energyCells: 8,
        luxuries: 4,
        today: createEmptyLedgerDay(parsed.day || 1),
        ledgerHistory: [],
      };
    }
    if (!parsed.research) {
      parsed.research = {
        activeTechId: "high_efficiency_pv",
        userDirected: false,
        completedTechIds: [],
        progressByTech: { high_efficiency_pv: Math.min(20, parsed.researchPoints ?? 6) },
        rpRatePerDay: 24,
        rpSources: { labs: 18, dataCenter: 0, allocation: 6, luminary: 0 },
        labLog: [],
      };
    }

    parsed.floatingEffects = [];
    recalcPowerGrid(parsed);
    recalcOccupancy(parsed);
    parsed.council.projectQueue = computeCouncilProjectQueue(parsed);
    return parsed;
  } catch {
    return null;
  }
}

export function clearSavedWorld(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
