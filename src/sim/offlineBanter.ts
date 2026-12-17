import { formatFloorShort } from "./buildingLayout";
import { RESOURCE_LABELS, SOCIAL_STRUCTURES, SUB_BASEMENT_BLUEPRINTS } from "./presets";
import type {
  Agent,
  DistributionPolicy,
  SocialStructureType,
  WorldState,
} from "./types";

export interface OfflineMessageItem {
  agentId: string;
  channel: "trade" | "social" | "civic" | "event";
  text: string;
}

export interface OfflineDeliberationResult {
  policy: DistributionPolicy;
  recommendedStructure: SocialStructureType;
  recommendedProjectId?: string;
  summary: string;
  quotes: Array<{ agentId: string; text: string }>;
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function dominantTrait(
  agent: Agent
): "ambition" | "altruism" | "sociability" | "risk" | "diligence" {
  const entries: Array<
    ["ambition" | "altruism" | "sociability" | "risk" | "diligence", number]
  > = [
    ["ambition", agent.traits.ambition],
    ["altruism", agent.traits.altruism],
    ["sociability", agent.traits.sociability],
    ["risk", agent.traits.riskAppetite],
    ["diligence", agent.traits.conscientiousness],
  ];
  entries.sort((a, b) => b[1] - a[1]);
  return entries[0][0];
}

function buildLineForAgent(
  agent: Agent,
  world: WorldState,
  triggerContext?: string
): OfflineMessageItem {
  const room = world.rooms.find((r) => r.id === agent.currentRoomId);
  const partner = agent.partnerId
    ? world.agents.find((a) => a.id === agent.partnerId) ?? null
    : null;
  const child =
    agent.childrenIds.length > 0
      ? world.agents.find((a) => a.id === agent.childrenIds[0]) ?? null
      : null;
  const activeBuild = world.rooms.find(
    (r) => r.developmentState === "under_construction" && r.construction
  );
  const hasSchool = world.rooms.some(
    (r) => r.kind === "school" && r.developmentState === "operational"
  );
  const hasLab = world.rooms.some(
    (r) => r.kind === "research_lab" && r.developmentState === "operational"
  );
  const hasDataCenter = world.rooms.some(
    (r) => r.kind === "data_center" && r.developmentState === "operational"
  );
  const hasMicroPower = world.rooms.some(
    (r) => r.kind === "micro_power" && r.developmentState === "operational"
  );
  const activeEvent = world.activeEvents[0] ?? null;
  const trait = dominantTrait(agent);
  const prices = world.marketPrices;
  const grid = world.powerGrid;

  // 1. Direct reaction to explicit trigger context
  if (triggerContext) {
    const lower = triggerContext.toLowerCase();
    if (lower.includes("drop point") || lower.includes("supply crate")) {
      const lines =
        trait === "altruism"
          ? [
              `Let's split the Floor 1 crate fairly—our builders need steady supplies to finish the upper floors.`,
              `Heading to the Drop Point so everyone gets a fair cut of this delivery.`,
            ]
          : trait === "ambition"
            ? [
                `Open distribution at Floor 1 keeps materials flowing to the fastest crews.`,
                `A fresh shipment at the atrium—good timing for our next build phase.`,
              ]
            : [
                `Saw the crate land at Floor 1—curious how ${world.socialStructure} handles this split.`,
                `Fresh Drop Point supplies right when we needed materials for fit-out.`,
              ];
      return { agentId: agent.id, channel: "civic", text: pick(lines) };
    }

    if (
      lower.includes("micro-power") ||
      lower.includes("construction") ||
      lower.includes("sub-basement") ||
      lower.includes("data center") ||
      lower.includes("research lab") ||
      lower.includes("school")
    ) {
      const lines =
        grid.availableHeadroomKw < 20
          ? [
              `Grid headroom is only ${Math.max(0, grid.availableHeadroomKw)} kW—getting power online first unlocks the whole tower.`,
              `Once the new power bus is energized, we can light up upper floors and plan the Data Center.`,
            ]
          : [
              `Watching raw concrete bays turn into working rooms makes Meridian Tower feel alive.`,
              `Count me in for a construction shift—every finished floor brings new neighbors.`,
            ];
      return { agentId: agent.id, channel: "civic", text: pick(lines) };
    }

    if (
      activeEvent &&
      (lower.includes("global economic") || lower.includes(activeEvent.title.toLowerCase()))
    ) {
      const lines =
        activeEvent.severity === "crisis"
          ? [
              `${activeEvent.title} is straining our grid (${grid.totalDemandKw}/${grid.totalCapacityKw} kW) and pushing energy to ₡${prices.energy.toFixed(0)}.`,
              `Tightening our budget until ${activeEvent.title} passes (${activeEvent.daysRemaining}d left).`,
            ]
          : [
              `${activeEvent.title} is a welcome tailwind—great window to fund the Council's next build.`,
              `Good timing on ${activeEvent.title}. Let's push construction and stock up.`,
            ];
      return { agentId: agent.id, channel: "event", text: pick(lines) };
    }

    if (lower.includes("direct personal gift")) {
      const lines =
        trait === "altruism"
          ? [
              `Grateful for the grant—I'll put part of it toward our next floor build.`,
              `Unexpected windfall! Sharing extra supplies with my crew on ${formatFloorShort(agent.floor)}.`,
            ]
          : [
              `That direct grant is a big boost—straight into savings and project materials.`,
              `Word travels fast in the elevator when someone gets a sudden boost!`,
            ];
      return { agentId: agent.id, channel: "social", text: pick(lines) };
    }
  }

  // 2. Children & growing youth voices
  if (agent.lifeStage !== "adult") {
    const childLines = hasSchool
      ? [
          `We learned how the B1 power grid lights up the elevators at School today!`,
          `Riding the elevator down to B1 class is my favorite part of the morning.`,
        ]
      : [
          `Watching builders weld beams on the unfinished floors!`,
          `Hope the Council prioritizes a B1 School soon so we can have real classes.`,
        ];
    return { agentId: agent.id, channel: "social", text: pick(childLines) };
  }

  // 3. Context-grounded everyday tower banter
  const pool: OfflineMessageItem[] = [];

  if (grid.gridStatus === "brownout") {
    pool.push({
      agentId: agent.id,
      channel: "civic",
      text: `Lights are flickering—grid load (${grid.totalDemandKw} kW) exceeded capacity (${grid.totalCapacityKw} kW). Council needs another generator!`,
    });
  } else if (!hasMicroPower) {
    pool.push({
      agentId: agent.id,
      channel: "civic",
      text: `Running the whole building off a ${grid.totalCapacityKw} kW street tie-in is tight—the B1 Micro-Power Unit can't finish soon enough.`,
    });
  } else if (!hasDataCenter && grid.availableHeadroomKw < 45) {
    pool.push({
      agentId: agent.id,
      channel: "civic",
      text: `We have ${grid.availableHeadroomKw} kW free on the bus—need 45 kW headroom before the Council can greenlight the B1 Data Center.`,
    });
  }

  if (activeBuild && activeBuild.construction) {
    const label = activeBuild.construction.targetFacility
      ? SUB_BASEMENT_BLUEPRINTS[activeBuild.construction.targetFacility].label
      : activeBuild.name;
    pool.push({
      agentId: agent.id,
      channel: "civic",
      text: `${label} on ${formatFloorShort(activeBuild.floor)} is at ${Math.round(activeBuild.construction.progress)}%—hauling spare materials over after this shift.`,
    });
  }

  if (world.occupancyPhase === "pre_occupancy") {
    pool.push({
      agentId: agent.id,
      channel: "social",
      text: `Once we finish power, provisions, and our first Floor 6 flats, we can open the doors for new citizens to move in!`,
    });
  } else if (world.council.isFoundingCharter) {
    pool.push({
      agentId: agent.id,
      channel: "civic",
      text: `Now that Meridian Tower is open for occupancy, looking forward to voting in our first citizen Council election on Day ${world.council.nextElectionDay}.`,
    });
  }

  if (hasLab && (agent.role === "Researcher" || agent.role === "Artisan")) {
    const activeTech = world.research?.activeTechId;
    pool.push({
      agentId: agent.id,
      channel: "civic",
      text: activeTech
        ? `Logging bench telemetry for ${activeTech.replace(/_/g, " ")} (${Math.round(world.research.rpRatePerDay)} RP/day tower output).`
        : `The B1 Research Lab is humming (${Math.round(world.researchPoints)} pts logged) on clean power.`,
    });
  }

  if (world.rooms.some((r) => r.kind === "rooftop_solar" && r.developmentState === "operational")) {
    pool.push({
      agentId: agent.id,
      channel: "civic",
      text: `The Rooftop Solar arrays above Floor 8 are feeding clean kW straight into the bus—huge relief for the grid.`,
    });
  }

  if ((grid.cellDischargeKw ?? 0) > 0) {
    pool.push({
      agentId: agent.id,
      channel: "civic",
      text: `Energy Cell Bank is discharging +${grid.cellDischargeKw} kW right now (${(grid.storedEnergyCells ?? 0).toFixed(1)} cells remaining) to keep the tower steady.`,
    });
  }

  if (hasDataCenter && (agent.role === "Broker" || agent.role === "Office Worker" || agent.role === "Researcher")) {
    pool.push({
      agentId: agent.id,
      channel: "trade",
      text: `The B1 Data Center logged ₡${Math.round(world.computeYieldToday)} in compute yields today while assisting active lab research.`,
    });
  }

  const luminary = world.agents.find((a) => a.luminary && a.id !== agent.id);
  if (luminary?.luminary && Math.random() < 0.25) {
    pool.push({
      agentId: agent.id,
      channel: "social",
      text:
        luminary.luminary.alignment === "beneficial"
          ? `Having ${luminary.name} (${luminary.luminary.title}) in Meridian Tower has energized the whole building.`
          : `${luminary.name} (${luminary.luminary.title}) is stirring up every floor—half the tower cheers, half worries.`,
    });
  }

  if (world.taxPolicy && (world.taxPolicy.individualRate >= 0.2 || world.taxPolicy.businessRate >= 0.24)) {
    pool.push({
      agentId: agent.id,
      channel: "civic",
      text: `Taxes are steep right now (${Math.round(world.taxPolicy.individualRate * 100)}% personal / ${Math.round(world.taxPolicy.businessRate * 100)}% business)—hope the Treasury puts it into upgrades.`,
    });
  }

  if (partner) {
    pool.push({
      agentId: agent.id,
      channel: "social",
      text: child
        ? `${partner.name} and I can't believe how fast ${child.name} is growing—already a ${child.lifeStage}!`
        : `Living with ${partner.name} has made saving credits so much easier.`,
    });
  }

  if (agent.rest < 38) {
    pool.push({
      agentId: agent.id,
      channel: "social",
      text: `Long shift in ${room?.name ?? "the tower"}—counting the minutes till I can catch some sleep.`,
    });
  }

  if (pool.length === 0 || Math.random() < 0.35) {
    pool.push({
      agentId: agent.id,
      channel: trait === "ambition" ? "trade" : "social",
      text: `Grid steady at ${grid.totalDemandKw}/${grid.totalCapacityKw} kW · Treasury ₡${Math.round(world.treasuryCredits)} · ${world.agents.length}/${world.housingCapacity} beds occupied.`,
    });
  }

  return pick(pool);
}

export function generateOfflineConversation(
  world: WorldState,
  participants: Agent[],
  triggerContext?: string
): OfflineMessageItem[] {
  const awake = participants.filter((a) => a.state !== "sleeping");
  const speakers = (awake.length > 0 ? awake : participants).slice(0, 2);
  return speakers.map((agent) => buildLineForAgent(agent, world, triggerContext));
}

export function generateOfflineDeliberation(
  world: WorldState,
  participants: Agent[],
  purpose: "drop_point" | "governance" | "planning" | "election",
  dropPointInventory?: Record<string, number>
): OfflineDeliberationResult {
  const avgAltruism =
    participants.reduce((s, a) => s + a.traits.altruism, 0) / Math.max(1, participants.length);
  const avgAmbition =
    participants.reduce((s, a) => s + a.traits.ambition, 0) / Math.max(1, participants.length);
  const avgMorale =
    world.agents.reduce((s, a) => s + a.morale, 0) / Math.max(1, world.agents.length);

  let policy: DistributionPolicy = SOCIAL_STRUCTURES[world.socialStructure].defaultPolicy;
  if (avgAltruism >= 68) policy = "need_based";
  else if (avgAltruism >= 56) policy = "equal_ration";
  else if (avgAmbition >= 74) policy = "elite_claim";
  else if (
    participants.some((p) => p.role === "Merchant" || p.role === "Broker") &&
    avgAmbition >= 58
  ) {
    policy = "guild_priority";
  } else {
    policy = "market_auction";
  }

  let recommendedStructure: SocialStructureType = world.socialStructure;
  if (avgAltruism >= 66 || avgMorale < 54) recommendedStructure = "Mutual Aid Cooperative";
  else if (avgAmbition >= 74 && avgAltruism < 44) recommendedStructure = "Penthouse Oligarchy";
  else if (world.tradeCountToday > world.agents.length * 1.2 && avgAmbition >= 56) {
    recommendedStructure = "Merchant Syndicate";
  } else if (avgMorale >= 68 && avgAltruism >= 52) {
    recommendedStructure = "Civic Assembly";
  } else {
    recommendedStructure = "Open Market Commons";
  }

  const nextUnblocked = world.council.projectQueue.find(
    (q) => q.status === "queued" && !q.blockedByPower
  );
  const blockedDc = world.council.projectQueue.find(
    (q) => q.targetFacility === "data_center" && q.blockedByPower
  );
  const grid = world.powerGrid;

  if (purpose === "planning") {
    const summary = nextUnblocked
      ? `Council prioritized ${nextUnblocked.roomName} (${nextUnblocked.reason}) with ${Math.max(0, grid.availableHeadroomKw)} kW grid headroom.${
          blockedDc ? " Data Center remains queued until 45 kW free power is built." : ""
        }`
      : `Council reviewed active construction and power load (${grid.totalDemandKw}/${grid.totalCapacityKw} kW).`;

    const quotes = participants.slice(0, 2).map((p, idx) => ({
      agentId: p.id,
      text:
        idx === 0 && nextUnblocked
          ? `Let's put crews on ${nextUnblocked.roomName} next—${nextUnblocked.reason.toLowerCase()}.`
          : blockedDc
            ? `Keep expanding power capacity first; we need 45 kW free before wiring the Data Center.`
            : `Our grid sits at ${grid.totalDemandKw}/${grid.totalCapacityKw} kW—good discipline keeps every floor lit.`,
    }));

    return {
      policy,
      recommendedStructure,
      recommendedProjectId: nextUnblocked?.roomId,
      summary,
      quotes,
    };
  }

  if (purpose === "election") {
    const summary = `Citizens cast ballots for Term ${world.council.termNumber + 1} (${world.council.seatLimit} council seats) across ${world.agents.length} residents.`;
    const quotes = participants.slice(0, 2).map((p, idx) => ({
      agentId: p.id,
      text:
        idx === 0
          ? `Honored to represent the tower—I'll keep power capacity and new apartments on schedule.`
          : `Every floor deserves a voice on the Council as Meridian Tower grows.`,
    }));
    return { policy, recommendedStructure, summary, quotes };
  }

  const itemSummary = dropPointInventory
    ? Object.entries(dropPointInventory)
        .map(([k, v]) => `${v} ${k}`)
        .join(", ")
    : "tower supplies";

  const summary =
    purpose === "drop_point"
      ? `Delegates voted for ${policy.replace("_", " ")} distribution of ${itemSummary} under ${world.socialStructure}.`
      : `Council representatives backed ${recommendedStructure} based on Day ${world.day} morale (${Math.round(avgMorale)}%) and delegate consensus.`;

  const quotes = participants.slice(0, 2).map((p) => {
    const t = dominantTrait(p);
    if (purpose === "drop_point") {
      return {
        agentId: p.id,
        text:
          t === "altruism"
            ? `Every household deserves a share of ${itemSummary}—fairness keeps the tower stable.`
            : `Channeling ${itemSummary} through ${policy.replace("_", " ")} keeps trade and builds moving.`,
      };
    }
    return {
      agentId: p.id,
      text:
        t === "altruism"
          ? `With morale at ${Math.round(avgMorale)}%, ${recommendedStructure} gives working floors breathing room.`
          : `${recommendedStructure} balances building dues with incentives for expansion.`,
    };
  });

  void RESOURCE_LABELS;
  return { policy, recommendedStructure, summary, quotes };
}
