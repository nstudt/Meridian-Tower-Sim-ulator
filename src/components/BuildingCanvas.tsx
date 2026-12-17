import React, { useEffect, useRef, useState } from "react";
import { Maximize2, ZoomIn, ZoomOut, Package, Crosshair, Layers, Sun } from "lucide-react";
import {
  BUILDING_WIDTH,
  ELEVATOR_SHAFTS,
  FLOOR_COUNT,
  FLOOR_HEIGHT,
  FOUNDATION_HEIGHT,
  MIN_FLOOR,
  ROOF_HEIGHT,
  SHAFT_HALF_WIDTH,
  TOTAL_LEVELS,
  floorToCanvasY,
  formatFloorShort,
} from "../sim/buildingLayout";
import { hasTech } from "../sim/engine";
import { RESOURCE_LABELS, SUB_BASEMENT_BLUEPRINTS } from "../sim/presets";
import type { Agent, Room, WorldState } from "../sim/types";

const ROOF_DECK_TOP = 20;
const ROOF_DECK_HEIGHT = ROOF_HEIGHT - 30; // y=20..102 sitting flush above F8 slab

function getRoomRect(room: Room): { y: number; h: number } {
  if (room.isRooftop) {
    return { y: ROOF_DECK_TOP, h: ROOF_DECK_HEIGHT };
  }
  return { y: floorToCanvasY(room.floor), h: FLOOR_HEIGHT };
}

function getAgentBaseY(agent: Agent, rooms: Room[]): number {
  const curRoom = rooms.find((r) => r.id === agent.currentRoomId);
  if (curRoom?.isRooftop) {
    return ROOF_DECK_TOP + ROOF_DECK_HEIGHT - 4;
  }
  return floorToCanvasY(agent.floor) + FLOOR_HEIGHT - 8;
}

interface BuildingCanvasProps {
  worldRef: React.MutableRefObject<WorldState>;
  selectedAgentId: string | null;
  selectedRoomId: string | null;
  followSelected: boolean;
  onSelectAgent: (agentId: string) => void;
  onSelectRoom: (roomId: string) => void;
  onOpenQuickDrop: () => void;
  onToggleFollow: () => void;
}

const WORLD_TOTAL_HEIGHT = ROOF_HEIGHT + TOTAL_LEVELS * FLOOR_HEIGHT + FOUNDATION_HEIGHT;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpHex(c1: string, c2: string, t: number): string {
  const n1 = parseInt(c1.slice(1), 16);
  const n2 = parseInt(c2.slice(1), 16);
  const r = Math.round(lerp((n1 >> 16) & 255, (n2 >> 16) & 255, t));
  const g = Math.round(lerp((n1 >> 8) & 255, (n2 >> 8) & 255, t));
  const b = Math.round(lerp(n1 & 255, n2 & 255, t));
  return `rgb(${r}, ${g}, ${b})`;
}

function getSkyPalette(hour: number): { top: string; bottom: string; nightFactor: number } {
  if (hour < 5) {
    return { top: "#070B14", bottom: "#111A2E", nightFactor: 1 };
  }
  if (hour < 7.5) {
    const t = (hour - 5) / 2.5;
    return {
      top: lerpHex("#070B14", "#1A2B48", t),
      bottom: lerpHex("#111A2E", "#5A3F3A", t),
      nightFactor: 1 - t * 0.75,
    };
  }
  if (hour < 16.5) {
    return { top: "#152236", bottom: "#263952", nightFactor: 0.12 };
  }
  if (hour < 19.5) {
    const t = (hour - 16.5) / 3;
    return {
      top: lerpHex("#152236", "#0D1526", t),
      bottom: lerpHex("#263952", "#472F2E", t),
      nightFactor: 0.12 + t * 0.7,
    };
  }
  const t = Math.min(1, (hour - 19.5) / 2);
  return {
    top: lerpHex("#0D1526", "#070B14", t),
    bottom: lerpHex("#472F2E", "#111A2E", t),
    nightFactor: 0.82 + t * 0.18,
  };
}

function getRoomBaseColor(room: Room, isDark: boolean): string {
  if (room.developmentState === "raw_shell") {
    return "#10141C";
  }
  if (room.developmentState === "under_construction") {
    return "#1A1D22";
  }
  switch (room.kind) {
    case "basement_plot":
      return "#12161E";
    case "micro_power":
      return "#221A10";
    case "staging_quarters":
      return "#1C222C";
    case "research_lab":
      return "#102127";
    case "data_center":
      return "#0E1929";
    case "school":
      return "#231E18";
    case "drop_point":
      return isDark ? "#231E18" : "#26211B";
    case "lobby":
      return "#1B222C";
    case "shop":
      return isDark ? "#211E1D" : "#242120";
    case "office":
      return isDark ? "#17202C" : "#1C2736";
    case "apartment":
      return isDark ? "#1E1D23" : "#232128";
    case "penthouse":
      return "#242029";
    case "civic":
      return "#1E222E";
    default:
      return "#181E27";
  }
}

export const BuildingCanvas: React.FC<BuildingCanvasProps> = ({
  worldRef,
  selectedAgentId,
  selectedRoomId,
  followSelected,
  onSelectAgent,
  onSelectRoom,
  onOpenQuickDrop,
  onToggleFollow,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const cameraRef = useRef({
    scale: 0.78,
    offsetX: 0,
    offsetY: 0,
    initialized: false,
  });

  const dragRef = useRef({
    dragging: false,
    moved: false,
    startX: 0,
    startY: 0,
    startOffsetX: 0,
    startOffsetY: 0,
  });

  const hoverInfoRef = useRef<{ agent: Agent | null; room: Room | null; sx: number; sy: number }>({
    agent: null,
    room: null,
    sx: 0,
    sy: 0,
  });

  const [zoomPct, setZoomPct] = useState(78);
  const [hoverLabel, setHoverLabel] = useState<{
    title: string;
    detail: string;
    x: number;
    y: number;
  } | null>(null);

  const fitToContainer = () => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const padX = 56;
    const padY = 44;
    const scaleX = (rect.width - padX) / BUILDING_WIDTH;
    const scaleY = (rect.height - padY) / WORLD_TOTAL_HEIGHT;
    const scale = Math.max(0.42, Math.min(1.15, Math.min(scaleX, scaleY)));
    cameraRef.current = {
      scale,
      offsetX: (rect.width - BUILDING_WIDTH * scale) / 2,
      offsetY: (rect.height - WORLD_TOTAL_HEIGHT * scale) / 2,
      initialized: true,
    };
    setZoomPct(Math.round(scale * 100));
  };

  const focusSubBasement = () => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const scale = Math.max(0.85, Math.min(1.15, (rect.width - 72) / BUILDING_WIDTH));
    const b1CenterY = floorToCanvasY(0) + FLOOR_HEIGHT * 0.5;
    cameraRef.current = {
      scale,
      offsetX: (rect.width - BUILDING_WIDTH * scale) / 2,
      offsetY: rect.height * 0.56 - b1CenterY * scale,
      initialized: true,
    };
    setZoomPct(Math.round(scale * 100));
  };

  const focusRooftop = () => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const scale = Math.max(0.85, Math.min(1.15, (rect.width - 72) / BUILDING_WIDTH));
    const roofCenterY = ROOF_DECK_TOP + ROOF_DECK_HEIGHT * 0.6;
    cameraRef.current = {
      scale,
      offsetX: (rect.width - BUILDING_WIDTH * scale) / 2,
      offsetY: rect.height * 0.28 - roofCenterY * scale,
      initialized: true,
    };
    setZoomPct(Math.round(scale * 100));
  };

  const adjustZoom = (factor: number) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const cam = cameraRef.current;
    const nextScale = Math.max(0.42, Math.min(2.2, cam.scale * factor));
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const worldX = (cx - cam.offsetX) / cam.scale;
    const worldY = (cy - cam.offsetY) / cam.scale;
    cam.scale = nextScale;
    cam.offsetX = cx - worldX * nextScale;
    cam.offsetY = cy - worldY * nextScale;
    setZoomPct(Math.round(nextScale * 100));
  };

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { wx: 0, wy: 0, lx: 0, ly: 0 };
    const rect = canvas.getBoundingClientRect();
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;
    const cam = cameraRef.current;
    return {
      wx: (lx - cam.offsetX) / cam.scale,
      wy: (ly - cam.offsetY) / cam.scale,
      lx,
      ly,
    };
  };

  const findHit = (wx: number, wy: number) => {
    const world = worldRef.current;
    let closestAgent: Agent | null = null;
    let bestDist = 18;
    for (const ag of world.agents) {
      if (ag.elevatorId !== null) continue;
      const isSleepingHere =
        ag.state === "sleeping" &&
        ag.currentRoomId === ag.homeRoomId &&
        Math.abs(ag.x - ag.targetX) <= 4 &&
        ag.floor === ag.targetFloor;
      const baseY = getAgentBaseY(ag, world.rooms);
      const ay = isSleepingHere
        ? baseY - 6
        : baseY - 14 * ag.growthScale - 2;
      const dist = Math.hypot(wx - ag.x, wy - ay);
      if (dist < bestDist) {
        bestDist = dist;
        closestAgent = ag;
      }
    }
    if (closestAgent) {
      return { agent: closestAgent, room: null };
    }

    for (const room of world.rooms) {
      const { y: ry, h: rh } = getRoomRect(room);
      if (wx >= room.x && wx <= room.x + room.width && wy >= ry && wy <= ry + rh) {
        return { agent: null, room };
      }
    }
    return { agent: null, room: null };
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    fitToContainer();

    const ro = new ResizeObserver(() => {
      if (!cameraRef.current.initialized) {
        fitToContainer();
      }
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let rafId = 0;

    const render = (nowMs: number) => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) {
        rafId = requestAnimationFrame(render);
        return;
      }

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      if (cw <= 0 || ch <= 0) {
        rafId = requestAnimationFrame(render);
        return;
      }

      if (canvas.width !== Math.floor(cw * dpr) || canvas.height !== Math.floor(ch * dpr)) {
        canvas.width = Math.floor(cw * dpr);
        canvas.height = Math.floor(ch * dpr);
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        rafId = requestAnimationFrame(render);
        return;
      }

      const world = worldRef.current;
      const cam = cameraRef.current;
      const tSec = nowMs * 0.001;

      if (followSelected && selectedAgentId && !dragRef.current.dragging) {
        const target = world.agents.find((a) => a.id === selectedAgentId);
        if (target) {
          const targetWorldY = getAgentBaseY(target, world.rooms) - 20;
          const desiredOffsetX = cw / 2 - target.x * cam.scale;
          const desiredOffsetY = ch / 2 - targetWorldY * cam.scale;
          cam.offsetX = lerp(cam.offsetX, desiredOffsetX, 0.1);
          cam.offsetY = lerp(cam.offsetY, desiredOffsetY, 0.1);
        }
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Dynamic time-of-day sky backdrop
      const hour = world.minutesOfDay / 60;
      const sky = getSkyPalette(hour);
      const grad = ctx.createLinearGradient(0, 0, 0, ch);
      grad.addColorStop(0, sky.top);
      grad.addColorStop(1, sky.bottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, cw, ch);

      // Subtle architectural blueprint grid
      ctx.strokeStyle = "rgba(148, 163, 184, 0.04)";
      ctx.lineWidth = 1;
      for (let gx = 0; gx < cw; gx += 48) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, ch);
        ctx.stroke();
      }

      // Apply camera transform
      ctx.translate(cam.offsetX, cam.offsetY);
      ctx.scale(cam.scale, cam.scale);

      const isNight = sky.nightFactor > 0.55;
      const energyCrunch = world.activeEvents.some((e) => e.title.toLowerCase().includes("energy"));

      const groundSurfaceY = floorToCanvasY(1) + FLOOR_HEIGHT;
      const basementBottomY = floorToCanvasY(0) + FLOOR_HEIGHT;

      // Distant city silhouette resting on ground surface
      ctx.fillStyle = "rgba(9, 13, 22, 0.42)";
      const cityBlocks = [
        [-220, 90, 290],
        [-115, 85, 380],
        [1230, 95, 340],
        [1340, 110, 250],
      ];
      for (const [bx, bw, bh] of cityBlocks) {
        ctx.fillRect(bx, groundSurfaceY - bh, bw, bh);
      }

      // Subterranean Earth & Bedrock Strata beneath Ground Line (surrounding B1 Sub-Basement)
      ctx.fillStyle = "#090D14";
      ctx.fillRect(-1600, groundSurfaceY, BUILDING_WIDTH + 3200, 1200);

      // Subtle layered soil & bedrock striations left/right of the Sub-Basement
      ctx.fillStyle = "#0E141E";
      ctx.fillRect(-1600, groundSurfaceY + 8, BUILDING_WIDTH + 3200, 28);
      ctx.fillStyle = "#0B1018";
      ctx.fillRect(-1600, groundSurfaceY + 42, BUILDING_WIDTH + 3200, 44);
      ctx.strokeStyle = "#243041";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-1600, groundSurfaceY);
      ctx.lineTo(BUILDING_WIDTH + 1600, groundSurfaceY);
      ctx.stroke();

      // 2. Building Exterior Shell, Roof Crown & Reinforced Sub-Basement Retaining Wall
      ctx.fillStyle = "#11161F";
      ctx.fillRect(8, ROOF_HEIGHT - 10, BUILDING_WIDTH - 16, FLOOR_COUNT * FLOOR_HEIGHT + 16);

      // Sub-Basement reinforced concrete retaining envelope
      ctx.fillStyle = "#0D131D";
      ctx.fillRect(2, groundSurfaceY, BUILDING_WIDTH - 4, FLOOR_HEIGHT + 12);
      ctx.strokeStyle = "#2E3C50";
      ctx.lineWidth = 2;
      ctx.strokeRect(2, groundSurfaceY, BUILDING_WIDTH - 4, FLOOR_HEIGHT + 8);

      // Architectural roof deck slab & central crown tower (flanked by West & East Solar Decks)
      ctx.fillStyle = "#18202C";
      ctx.fillRect(14, ROOF_HEIGHT - 12, BUILDING_WIDTH - 28, 12);
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 1;
      ctx.strokeRect(14, ROOF_HEIGHT - 12, BUILDING_WIDTH - 28, 12);

      // Central Crown Tower between x=466..734
      ctx.fillStyle = "#1C2534";
      ctx.fillRect(466, ROOF_DECK_TOP + 12, 268, ROOF_DECK_HEIGHT - 12);
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(466, ROOF_DECK_TOP + 12, 268, ROOF_DECK_HEIGHT - 12);

      // Roof Spire / Comms Mast
      ctx.strokeStyle = "#64748B";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(600, ROOF_DECK_TOP + 12);
      ctx.lineTo(600, 4);
      ctx.stroke();

      ctx.fillStyle = "#CBD5E1";
      ctx.font = '600 12px "Bricolage Grotesque", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText("MERIDIAN TOWER", BUILDING_WIDTH / 2, ROOF_DECK_TOP + 34);

      // Rooftop deck label on exterior left
      ctx.fillStyle = "#F59E0B";
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      ctx.textAlign = "right";
      ctx.fillText("RF", -2, ROOF_DECK_TOP + ROOF_DECK_HEIGHT / 2 + 4);

      // Deep foundation footing beneath Sub-Basement B1
      ctx.fillStyle = "#0D121B";
      ctx.fillRect(-10, basementBottomY + 4, BUILDING_WIDTH + 20, FOUNDATION_HEIGHT - 4);
      ctx.strokeStyle = "#243042";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-10, basementBottomY + 4, BUILDING_WIDTH + 20, FOUNDATION_HEIGHT - 4);
      ctx.fillStyle = "#475569";
      ctx.font = '500 10px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      ctx.fillText("SUB-BASEMENT BEDROCK FOUNDATION · B1 EXPANSION ZONE", BUILDING_WIDTH / 2, basementBottomY + 26);

      // 3. Draw Rooms by Floor (B1 through F8 + Rooftop Solar Deck)
      const throttledIds = new Set(
        world.powerGrid.components.filter((c) => c.throttled).map((c) => c.componentId)
      );
      const powerCompById = new Map(world.powerGrid.components.map((c) => [c.componentId, c]));
      const hasSolidState = hasTech(world, "solid_state_storage");

      for (const room of world.rooms) {
        const { y: ry, h: rh } = getRoomRect(room);
        const isSelected = room.id === selectedRoomId;
        const isHovered = hoverInfoRef.current.room?.id === room.id;
        const isRaw = room.developmentState === "raw_shell";
        const isBuilding = room.developmentState === "under_construction" && Boolean(room.construction);
        const isThrottled = !isRaw && !isBuilding && throttledIds.has(room.id);
        const occupants = world.agents.filter(
          (a) => a.currentRoomId === room.id && a.elevatorId === null
        ).length;
        const liveComp = powerCompById.get(room.id);

        if (room.isRooftop) {
          // Sunlit Rooftop Solar Deck Bay
          const bayTop = ry + 4;
          const bayH = rh - 4;
          ctx.fillStyle = isRaw
            ? "rgba(15, 23, 42, 0.42)"
            : isBuilding
              ? "rgba(30, 41, 59, 0.56)"
              : isNight
                ? "rgba(15, 23, 42, 0.65)"
                : "rgba(30, 58, 138, 0.24)";
          ctx.fillRect(room.x, bayTop, room.width, bayH);

          if (isRaw) {
            ctx.save();
            ctx.setLineDash([6, 4]);
            ctx.strokeStyle = isSelected ? "#F59E0B" : "rgba(251, 191, 36, 0.36)";
            ctx.lineWidth = isSelected ? 2 : 1.2;
            ctx.strokeRect(room.x + 2, bayTop + 2, room.width - 4, bayH - 4);
            ctx.restore();

            // Concrete mounting footings
            ctx.fillStyle = "#334155";
            for (let p = 0; p < 5; p++) {
              ctx.fillRect(room.x + 32 + p * 82, bayTop + bayH - 7, 24, 5);
            }

            ctx.fillStyle = "#CBD5E1";
            ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
            ctx.textAlign = "left";
            ctx.fillText(room.name, room.x + 12, bayTop + 18);

            ctx.fillStyle = "#F59E0B";
            ctx.font = '600 10px "IBM Plex Mono", monospace';
            ctx.textAlign = "right";
            ctx.fillText(`+${room.powerGenerationKw} kW · Roof Deck`, room.x + room.width - 12, bayTop + 18);

            ctx.fillStyle = "#94A3B8";
            ctx.font = '500 10px "Plus Jakarta Sans", sans-serif';
            ctx.textAlign = "center";
            ctx.fillText(
              "Sunlit Rooftop Solar Bay · Click to commission",
              room.x + room.width / 2,
              bayTop + bayH / 2 + 6
            );
          } else if (isBuilding && room.construction) {
            ctx.strokeStyle = isSelected ? "#F59E0B" : "rgba(245, 158, 11, 0.65)";
            ctx.lineWidth = isSelected ? 2 : 1.2;
            ctx.strokeRect(room.x + 1, bayTop + 1, room.width - 2, bayH - 2);

            // Racking struts under assembly
            ctx.strokeStyle = "#64748B";
            ctx.lineWidth = 1.5;
            for (let p = 0; p < 5; p++) {
              const sx = room.x + 38 + p * 78;
              ctx.beginPath();
              ctx.moveTo(sx, bayTop + bayH - 4);
              ctx.lineTo(sx + 18, bayTop + 34);
              ctx.lineTo(sx + 54, bayTop + 26);
              ctx.stroke();
            }

            const barW = room.width - 44;
            const barX = room.x + 22;
            const barY = bayTop + 34;
            ctx.fillStyle = "#0F172A";
            ctx.fillRect(barX, barY, barW, 8);
            ctx.fillStyle = "#F59E0B";
            ctx.fillRect(barX, barY, barW * (room.construction.progress / 100), 8);

            ctx.fillStyle = "#FEF3C7";
            ctx.font = '600 10.5px "Plus Jakarta Sans", sans-serif';
            ctx.textAlign = "left";
            ctx.fillText(room.name, room.x + 12, bayTop + 18);

            ctx.fillStyle = "#F59E0B";
            ctx.font = '600 10px "IBM Plex Mono", monospace';
            ctx.textAlign = "right";
            ctx.fillText(
              `Installing ${Math.round(room.construction.progress)}%`,
              room.x + room.width - 12,
              bayTop + 18
            );

            if (occupants > 0) {
              for (let sp = 0; sp < 4; sp++) {
                const phase = (tSec * 3.8 + sp * 0.27 + room.x * 0.01) % 1;
                const sx = room.x + 48 + ((sp * 69) % Math.max(40, room.width - 96));
                const sy = bayTop + bayH - 18 - phase * 16;
                ctx.fillStyle = sp % 2 === 0 ? `rgba(253, 224, 71, ${1 - phase})` : `rgba(56, 189, 248, ${1 - phase})`;
                ctx.fillRect(sx, sy, 2.5, 2.5);
              }
            }
          } else {
            // Operational Tilted Photovoltaic Solar Arrays!
            const panelCount = 5;
            const panelGap = 10;
            const totalPad = 24;
            const panelW = (room.width - totalPad * 2 - panelGap * (panelCount - 1)) / panelCount;
            const sunFactor = Math.max(0, 1 - sky.nightFactor);

            for (let p = 0; p < panelCount; p++) {
              const px = room.x + totalPad + p * (panelW + panelGap);
              const pyBottom = bayTop + bayH - 6;

              // Aluminum mounting struts
              ctx.strokeStyle = "#64748B";
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(px + 10, pyBottom);
              ctx.lineTo(px + 10, pyBottom - 16);
              ctx.moveTo(px + panelW - 10, pyBottom);
              ctx.lineTo(px + panelW - 10, pyBottom - 34);
              ctx.stroke();

              // Angled PV panel parallelogram
              ctx.beginPath();
              ctx.moveTo(px, pyBottom - 15);
              ctx.lineTo(px + panelW, pyBottom - 36);
              ctx.lineTo(px + panelW - 4, pyBottom - 44);
              ctx.lineTo(px - 4, pyBottom - 23);
              ctx.closePath();

              const pvGrad = ctx.createLinearGradient(px, pyBottom - 44, px + panelW, pyBottom - 15);
              if (sunFactor > 0.25) {
                pvGrad.addColorStop(0, "#1D4ED8");
                pvGrad.addColorStop(0.55, "#0F2F6B");
                pvGrad.addColorStop(1, "#0EA5E9");
              } else if (hasSolidState) {
                pvGrad.addColorStop(0, "#1E293B");
                pvGrad.addColorStop(0.5, "#312E81");
                pvGrad.addColorStop(1, "#451A03");
              } else {
                pvGrad.addColorStop(0, "#0F172A");
                pvGrad.addColorStop(1, "#1E293B");
              }
              ctx.fillStyle = pvGrad;
              ctx.fill();

              ctx.strokeStyle = sunFactor > 0.25 ? "#60A5FA" : hasSolidState ? "#F59E0B" : "#475569";
              ctx.lineWidth = 1.2;
              ctx.stroke();

              // Subtle animated daylight glint on PV glass
              if (sunFactor > 0.3) {
                const glint = 0.14 + 0.14 * Math.sin(tSec * 2 + p * 0.9);
                ctx.fillStyle = `rgba(253, 224, 71, ${glint * sunFactor})`;
                ctx.fillRect(px + 8, pyBottom - 30, panelW * 0.45, 3);
              }
            }

            // Border & header strip
            ctx.strokeStyle = isSelected ? "#F59E0B" : isHovered ? "#60A5FA" : "rgba(56, 189, 248, 0.32)";
            ctx.lineWidth = isSelected ? 2 : 1;
            ctx.strokeRect(room.x, bayTop, room.width, bayH);

            const tierSuffix = room.upgradeLevel > 1 ? ` · Mk ${room.upgradeLevel === 2 ? "II" : "III"}` : "";
            ctx.fillStyle = isSelected ? "#FDE68A" : "#E2E8F0";
            ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
            ctx.textAlign = "left";
            ctx.fillText(`${room.name}${tierSuffix}`, room.x + 12, bayTop + 17);

            const liveKw = liveComp?.generationKw ?? room.powerGenerationKw;
            ctx.fillStyle = liveKw > 0 ? "#FBBF24" : "#64748B";
            ctx.font = '600 10px "IBM Plex Mono", monospace';
            ctx.textAlign = "right";
            ctx.fillText(
              `+${liveKw} kW${isNight ? (hasSolidState ? " (Stored)" : " (Night)") : " (Solar)"}`,
              room.x + room.width - 12,
              bayTop + 17
            );
          }
          continue;
        }

        ctx.fillStyle = getRoomBaseColor(room, isNight);
        ctx.fillRect(room.x, ry + 6, room.width, FLOOR_HEIGHT - 10);

        // Interior lighting wash
        const lampGrad = ctx.createLinearGradient(room.x, ry + 8, room.x, ry + FLOOR_HEIGHT - 8);
        if (isRaw) {
          lampGrad.addColorStop(0, "rgba(100, 116, 139, 0.05)");
          lampGrad.addColorStop(1, "rgba(0,0,0,0)");
        } else if (isBuilding) {
          lampGrad.addColorStop(0, "rgba(245, 158, 11, 0.14)");
          lampGrad.addColorStop(1, "rgba(0,0,0,0)");
        } else if (room.kind === "micro_power") {
          lampGrad.addColorStop(0, "rgba(245, 158, 11, 0.24)");
          lampGrad.addColorStop(1, "rgba(0,0,0,0)");
        } else if (room.kind === "research_lab") {
          lampGrad.addColorStop(0, "rgba(20, 184, 166, 0.2)");
          lampGrad.addColorStop(1, "rgba(0,0,0,0)");
        } else if (room.kind === "data_center") {
          lampGrad.addColorStop(0, "rgba(56, 189, 248, 0.18)");
          lampGrad.addColorStop(1, "rgba(0,0,0,0)");
        } else if (room.kind === "school") {
          lampGrad.addColorStop(0, "rgba(251, 146, 60, 0.16)");
          lampGrad.addColorStop(1, "rgba(0,0,0,0)");
        } else {
          const dimFactor = isThrottled ? 0.25 : 1;
          const warmIntensity =
            (room.kind === "drop_point" || room.kind === "staging_quarters"
              ? 0.14
              : room.kind === "shop" || room.kind === "office"
                ? isNight
                  ? energyCrunch
                    ? 0.04
                    : 0.1
                  : 0.07
                : isNight
                  ? 0.08
                  : 0.03) * dimFactor;
          lampGrad.addColorStop(
            0,
            room.kind === "office"
              ? `rgba(148, 197, 255, ${warmIntensity})`
              : `rgba(251, 191, 36, ${warmIntensity})`
          );
          lampGrad.addColorStop(1, "rgba(0,0,0,0)");
        }
        ctx.fillStyle = lampGrad;
        ctx.fillRect(room.x + 2, ry + 8, room.width - 4, FLOOR_HEIGHT - 14);

        // Architectural Interior Furniture, Raw Shell Framing & Construction Scaffolding
        if (isRaw) {
          // Raw concrete columns & steel cross-bracing
          ctx.fillStyle = "#18202B";
          ctx.fillRect(room.x + 6, ry + 28, 5, FLOOR_HEIGHT - 36);
          ctx.fillRect(room.x + room.width - 11, ry + 28, 5, FLOOR_HEIGHT - 36);

          ctx.save();
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
          ctx.lineWidth = 1;
          ctx.strokeRect(room.x + 16, ry + 32, room.width - 32, FLOOR_HEIGHT - 46);
          ctx.restore();

          ctx.strokeStyle = "rgba(71, 85, 105, 0.2)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(room.x + 16, ry + FLOOR_HEIGHT - 14);
          ctx.lineTo(room.x + room.width - 16, ry + 32);
          ctx.stroke();

          ctx.fillStyle = "#64748B";
          ctx.font = '500 10px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = "center";
          const shellHint =
            room.kind === "basement_plot"
              ? "Raw Vault · Power, Lab, Data, or School"
              : room.subtitle;
          ctx.fillText(
            shellHint.length > 36 ? `${shellHint.slice(0, 35)}…` : shellHint,
            room.x + room.width / 2,
            ry + FLOOR_HEIGHT / 2 + 4
          );

          const specParts: string[] = [];
          if (room.powerGenerationKw > 0) specParts.push(`+${room.powerGenerationKw} kW`);
          else if (room.powerDrawKw > 0) specParts.push(`${room.powerDrawKw} kW`);
          if (room.housingBeds > 0) specParts.push(`+${room.housingBeds} beds`);
          if (specParts.length > 0) {
            ctx.fillStyle = room.powerGenerationKw > 0 ? "#F59E0B" : "#475569";
            ctx.font = '600 9.5px "IBM Plex Mono", monospace';
            ctx.fillText(specParts.join(" · "), room.x + room.width / 2, ry + FLOOR_HEIGHT / 2 + 19);
          }
        } else if (isBuilding && room.construction) {
          const bp = room.construction.targetFacility
            ? SUB_BASEMENT_BLUEPRINTS[room.construction.targetFacility]
            : null;
          const accent = bp?.accentColor ?? (room.powerGenerationKw > 0 ? "#F59E0B" : "#38BDF8");
          const buildTitle = bp ? bp.label : room.name;

          // Concrete ribs & scaffolding X-bracing
          ctx.fillStyle = "#1E2530";
          ctx.fillRect(room.x + 6, ry + 28, 6, FLOOR_HEIGHT - 36);
          ctx.fillRect(room.x + room.width - 12, ry + 28, 6, FLOOR_HEIGHT - 36);

          ctx.strokeStyle = "rgba(245, 158, 11, 0.42)";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(room.x + 18, ry + 34, room.width - 36, FLOOR_HEIGHT - 46);
          ctx.beginPath();
          ctx.moveTo(room.x + 18, ry + 34);
          ctx.lineTo(room.x + room.width - 18, ry + FLOOR_HEIGHT - 12);
          ctx.moveTo(room.x + room.width - 18, ry + 34);
          ctx.lineTo(room.x + 18, ry + FLOOR_HEIGHT - 12);
          ctx.stroke();

          // Progress bar inside construction bay
          const barW = room.width - 44;
          const barX = room.x + 22;
          const barY = ry + 42;
          ctx.fillStyle = "#0F172A";
          ctx.fillRect(barX, barY, barW, 8);
          ctx.fillStyle = accent;
          ctx.fillRect(barX, barY, barW * (room.construction.progress / 100), 8);

          ctx.fillStyle = "#E2E8F0";
          ctx.font = '600 10px "IBM Plex Mono", monospace';
          ctx.textAlign = "left";
          const progressText = `Building ${buildTitle} · ${Math.round(room.construction.progress)}%`;
          ctx.fillText(
            progressText.length > 34 ? `${progressText.slice(0, 33)}…` : progressText,
            barX,
            barY + 21
          );

          // Animated welding sparks when crew is actively on site
          if (occupants > 0) {
            for (let sp = 0; sp < 4; sp++) {
              const phase = (tSec * 3.8 + sp * 0.27 + room.x * 0.01) % 1;
              const sx = room.x + 36 + ((sp * 53) % Math.max(40, room.width - 72)) + Math.sin(phase * 12) * 5;
              const sy = ry + FLOOR_HEIGHT - 28 - phase * 18;
              ctx.fillStyle = sp % 2 === 0 ? `rgba(253, 224, 71, ${1 - phase})` : `rgba(249, 115, 22, ${1 - phase})`;
              ctx.fillRect(sx, sy, 2.5, 2.5);
            }
          }
        } else if (room.kind === "micro_power") {
          // Micro-Power Unit turbine housings, animated coils & amber copper busbars
          const unitCount = Math.max(2, Math.floor((room.width - 48) / 76));
          for (let i = 0; i < unitCount; i++) {
            const gx = room.x + 20 + i * 74;
            ctx.fillStyle = "#2A2117";
            ctx.fillRect(gx, ry + 40, 56, FLOOR_HEIGHT - 50);
            ctx.strokeStyle = "#B45309";
            ctx.lineWidth = 1.5;
            ctx.strokeRect(gx, ry + 40, 56, FLOOR_HEIGHT - 50);

            // Spinning micro-turbine rotor
            const cx = gx + 20;
            const cy = ry + 68;
            ctx.strokeStyle = "#F59E0B";
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(cx, cy, 12, 0, Math.PI * 2);
            ctx.stroke();

            const angle = tSec * 3.2 + i * 1.1;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(angle) * 10, cy + Math.sin(angle) * 10);
            ctx.lineTo(cx - Math.cos(angle) * 10, cy - Math.sin(angle) * 10);
            ctx.moveTo(cx + Math.cos(angle + Math.PI / 2) * 10, cy + Math.sin(angle + Math.PI / 2) * 10);
            ctx.lineTo(cx - Math.cos(angle + Math.PI / 2) * 10, cy - Math.sin(angle + Math.PI / 2) * 10);
            ctx.stroke();

            // Live bus output bars
            const glow = 0.6 + 0.3 * Math.sin(tSec * 4 + i);
            ctx.fillStyle = `rgba(251, 191, 36, ${glow})`;
            ctx.fillRect(gx + 39, ry + 48, 10, 4);
            ctx.fillStyle = "#10B981";
            ctx.fillRect(gx + 39, ry + 56, 10, 4);
            ctx.fillStyle = "#F59E0B";
            ctx.fillRect(gx + 39, ry + 64, 10, 14);
          }
        } else if (room.kind === "staging_quarters") {
          // Founding bunk beds + blueprint planning table
          for (let b = 0; b < 2; b++) {
            const bx = room.x + 18 + b * 54;
            const by = ry + FLOOR_HEIGHT - 20;
            ctx.fillStyle = "#475569";
            ctx.fillRect(bx, by + 5, 42, 5);
            ctx.fillRect(bx, by - 12, 3, 21);
            ctx.fillRect(bx + 39, by - 12, 3, 21);
            ctx.fillStyle = "#334155";
            ctx.fillRect(bx + 3, by, 36, 5);
            ctx.fillRect(bx + 3, by - 10, 36, 4);
            ctx.fillStyle = "#CBD5E1";
            ctx.fillRect(bx + 5, by - 2, 8, 3);
          }
          // Council drafting table on right side
          const tx = room.x + room.width - 116;
          ctx.fillStyle = "#2F3A4A";
          ctx.fillRect(tx, ry + FLOOR_HEIGHT - 24, 94, 12);
          ctx.fillStyle = "rgba(56, 189, 248, 0.35)";
          ctx.fillRect(tx + 10, ry + FLOOR_HEIGHT - 26, 74, 3);
        } else if (room.kind === "research_lab") {
          const tubeCount = Math.max(2, Math.floor((room.width - 48) / 68));
          for (let i = 0; i < tubeCount; i++) {
            const lx = room.x + 22 + i * 64;
            ctx.fillStyle = "#1B333B";
            ctx.fillRect(lx, ry + FLOOR_HEIGHT - 24, 46, 12);
            const glow = 0.45 + 0.2 * Math.sin(tSec * 2.4 + i);
            ctx.fillStyle = `rgba(20, 184, 166, ${glow})`;
            ctx.fillRect(lx + 8, ry + 42, 10, 34);
            ctx.strokeStyle = "rgba(153, 246, 228, 0.5)";
            ctx.lineWidth = 1;
            ctx.strokeRect(lx + 8, ry + 42, 10, 34);
            ctx.fillStyle = "#0F2933";
            ctx.fillRect(lx + 24, ry + 54, 18, 16);
            ctx.fillStyle = "#2DD4BF";
            ctx.fillRect(lx + 27, ry + 58, 12, 3);
          }
        } else if (room.kind === "data_center") {
          const rackCount = Math.max(3, Math.floor((room.width - 36) / 38));
          for (let r = 0; r < rackCount; r++) {
            const rx = room.x + 18 + r * 36;
            ctx.fillStyle = "#111C2D";
            ctx.fillRect(rx, ry + 34, 26, FLOOR_HEIGHT - 44);
            ctx.strokeStyle = "#1E3A5F";
            ctx.lineWidth = 1;
            ctx.strokeRect(rx, ry + 34, 26, FLOOR_HEIGHT - 44);

            for (let row = 0; row < 5; row++) {
              const ly = ry + 42 + row * 12;
              const blink = !isThrottled && Math.sin(tSec * 4.5 + r * 1.7 + row * 2.3) > -0.25;
              ctx.fillStyle = blink ? (row % 2 === 0 ? "#38BDF8" : "#10B981") : "#1E293B";
              ctx.fillRect(rx + 5, ly, 4, 2.5);
              ctx.fillStyle = "#26384F";
              ctx.fillRect(rx + 12, ly, 10, 2.5);
            }
          }
        } else if (room.kind === "school") {
          ctx.fillStyle = "#163329";
          ctx.fillRect(room.x + 18, ry + 34, Math.min(110, room.width * 0.44), 34);
          ctx.strokeStyle = "#92633B";
          ctx.lineWidth = 2;
          ctx.strokeRect(room.x + 18, ry + 34, Math.min(110, room.width * 0.44), 34);
          ctx.fillStyle = "rgba(226, 232, 240, 0.4)";
          ctx.fillRect(room.x + 26, ry + 44, 48, 2);
          ctx.fillRect(room.x + 26, ry + 51, 32, 2);
          ctx.fillRect(room.x + 26, ry + 58, 56, 2);

          const deskCount = Math.max(2, Math.floor((room.width - 42) / 56));
          for (let d = 0; d < deskCount; d++) {
            const dx = room.x + 20 + d * 54;
            ctx.fillStyle = "#5C4028";
            ctx.fillRect(dx, ry + FLOOR_HEIGHT - 22, 34, 10);
          }
        } else if (room.kind === "drop_point") {
          ctx.fillStyle = "#2A241C";
          ctx.fillRect(room.x + 12, ry + FLOOR_HEIGHT - 16, room.width - 24, 12);
          ctx.strokeStyle = "rgba(245, 158, 11, 0.35)";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(room.x + 18, ry + 14, room.width - 36, FLOOR_HEIGHT - 24);
          ctx.fillStyle = "#3B3328";
          ctx.fillRect(room.x + 24, ry + 18, room.width - 48, 5);
        } else if (room.kind === "shop") {
          ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
          ctx.fillRect(room.x + 14, ry + 42, room.width - 28, 10);
          ctx.fillStyle = "#332B24";
          ctx.fillRect(room.x + 18, ry + FLOOR_HEIGHT - 26, room.width * 0.42, 16);
          ctx.fillStyle = "rgba(245, 158, 11, 0.25)";
          ctx.fillRect(room.x + 18, ry + FLOOR_HEIGHT - 28, room.width * 0.42, 2);
        } else if (room.kind === "office") {
          const deskCount = Math.max(2, Math.floor((room.width - 40) / 72));
          for (let d = 0; d < deskCount; d++) {
            const dx = room.x + 22 + d * 70;
            ctx.fillStyle = "#253142";
            ctx.fillRect(dx, ry + FLOOR_HEIGHT - 24, 44, 12);
            ctx.fillStyle =
              room.powerGenerationKw > 0
                ? "rgba(245, 158, 11, 0.42)"
                : isNight
                  ? "rgba(56, 189, 248, 0.3)"
                  : "rgba(148, 163, 184, 0.28)";
            ctx.fillRect(dx + 14, ry + FLOOR_HEIGHT - 33, 14, 9);
          }
        } else if (room.kind === "apartment" || room.kind === "penthouse") {
          const winCount = room.kind === "penthouse" ? 2 : 3;
          const winW = (room.width - 48) / winCount - 8;
          for (let w = 0; w < winCount; w++) {
            const wx = room.x + 24 + w * (winW + 10);
            ctx.fillStyle = isNight ? "rgba(15, 23, 42, 0.8)" : "rgba(71, 107, 148, 0.35)";
            ctx.fillRect(wx, ry + 32, winW, 30);
            ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
            ctx.lineWidth = 1;
            ctx.strokeRect(wx, ry + 32, winW, 30);
          }
          const bedCount = room.width > 250 ? 2 : 1;
          for (let b = 0; b < bedCount; b++) {
            const bx = room.x + 22 + b * 66;
            const by = ry + FLOOR_HEIGHT - 19;
            ctx.fillStyle = "#4A3628";
            ctx.fillRect(bx, by + 5, 42, 5);
            ctx.fillRect(bx, by - 3, 4, 12);
            ctx.fillStyle = room.kind === "penthouse" ? "#6D28D9" : "#334155";
            ctx.fillRect(bx + 4, by, 36, 6);
            ctx.fillStyle = "#CBD5E1";
            ctx.fillRect(bx + 5, by - 2, 9, 4);
          }
          ctx.fillStyle = room.kind === "penthouse" ? "#3B2F26" : "#2D2722";
          ctx.fillRect(room.x + 2, ry + FLOOR_HEIGHT - 10, room.width - 4, 6);
        } else if (room.kind === "civic") {
          ctx.fillStyle = "#262D3D";
          ctx.fillRect(room.x + room.width / 2 - 64, ry + FLOOR_HEIGHT - 24, 128, 14);
          ctx.fillStyle = "rgba(245, 158, 11, 0.35)";
          ctx.fillRect(room.x + room.width / 2 - 44, ry + FLOOR_HEIGHT - 26, 88, 2);
        }

        // Brownout dimming & explicit text marker
        if (isThrottled) {
          ctx.fillStyle = "rgba(7, 10, 18, 0.48)";
          ctx.fillRect(room.x + 1, ry + 7, room.width - 2, FLOOR_HEIGHT - 12);
          ctx.fillStyle = "#FB7185";
          ctx.font = '600 9px "IBM Plex Mono", monospace';
          ctx.textAlign = "right";
          ctx.fillText("BROWNOUT", room.x + room.width - 10, ry + FLOOR_HEIGHT - 14);
        }

        // Room ceiling & border
        ctx.strokeStyle = isSelected
          ? "#F59E0B"
          : isHovered
            ? "#64748B"
            : isRaw
              ? "#1E293B"
              : room.floor === 0
                ? "#29384D"
                : "#242F3F";
        ctx.lineWidth = isSelected ? 2 : 1;
        ctx.strokeRect(room.x, ry + 6, room.width, FLOOR_HEIGHT - 10);

        // Room title label (with Mk II / Mk III tier indicator when upgraded)
        ctx.fillStyle = isSelected ? "#FDE68A" : isRaw ? "#64748B" : "#CBD5E1";
        ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = "left";
        const mkTag =
          !isRaw && !isBuilding && room.upgradeLevel > 1
            ? ` · Mk ${room.upgradeLevel === 2 ? "II" : "III"}`
            : "";
        ctx.fillText(`${room.name}${mkTag}`, room.x + 10, ry + 22);

        ctx.fillStyle =
          isRaw
            ? "#475569"
            : room.powerGenerationKw > 0 && !isBuilding
              ? "#F59E0B"
              : "#64748B";
        ctx.font = '500 10px "IBM Plex Mono", monospace';
        ctx.textAlign = "right";
        const rightMeta = isRaw
          ? "Shell"
          : isBuilding && room.construction
            ? `${occupants} · ${Math.round(room.construction.progress)}%`
            : room.powerGenerationKw > 0
              ? `${occupants} · +${liveComp?.generationKw ?? room.powerGenerationKw}kW`
              : room.kind === "shop"
                ? `${occupants} · stk ${room.stock}`
                : room.kind === "data_center"
                  ? `${occupants} · ₡${Math.round(room.revenueToday)}`
                  : `${occupants} · ${liveComp?.drawKw ?? room.powerDrawKw}kW`;
        ctx.fillText(rightMeta, room.x + room.width - 10, ry + 22);
      }

      // Floor slabs & exterior floor badges (B1 + F1..F8)
      for (let f = MIN_FLOOR; f <= FLOOR_COUNT; f++) {
        const fy = floorToCanvasY(f);
        ctx.fillStyle = f === 0 ? "#243145" : "#1E2736";
        ctx.fillRect(8, fy + FLOOR_HEIGHT - 4, BUILDING_WIDTH - 16, 6);

        ctx.fillStyle = f === 0 ? "#38BDF8" : "#94A3B8";
        ctx.font = '600 10px "IBM Plex Mono", monospace';
        ctx.textAlign = "right";
        ctx.fillText(formatFloorShort(f), -2, fy + FLOOR_HEIGHT / 2 + 4);
      }

      // 4. Twin Elevator Shafts, Vertical Power Bus & Animated Cars (extending into B1 Sub-Basement!)
      const gridStatus = world.powerGrid.gridStatus;
      const busColor =
        gridStatus === "brownout"
          ? Math.sin(tSec * 6) > 0
            ? "#F43F5E"
            : "#881337"
          : gridStatus === "tight"
            ? "#F59E0B"
            : "#10B981";

      for (const shaftX of ELEVATOR_SHAFTS) {
        const topY = ROOF_HEIGHT;
        const shaftH = TOTAL_LEVELS * FLOOR_HEIGHT;
        ctx.fillStyle = "#0D121A";
        ctx.fillRect(shaftX - SHAFT_HALF_WIDTH, topY, SHAFT_HALF_WIDTH * 2, shaftH);

        ctx.strokeStyle = "#1F2937";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(shaftX - 5, topY);
        ctx.lineTo(shaftX - 5, topY + shaftH);
        ctx.moveTo(shaftX + 5, topY);
        ctx.lineTo(shaftX + 5, topY + shaftH);
        ctx.stroke();

        ctx.strokeStyle = "#2A3547";
        ctx.strokeRect(shaftX - SHAFT_HALF_WIDTH, topY, SHAFT_HALF_WIDTH * 2, shaftH);

        // Vertical Power Conduit Bus running along shaft edge
        const busX = shaftX - SHAFT_HALF_WIDTH - 2.5;
        ctx.strokeStyle = busColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(busX, topY + 6);
        ctx.lineTo(busX, topY + shaftH - 4);
        ctx.stroke();
      }

      // Live Grid readout etched onto central roof crown
      ctx.fillStyle = busColor;
      ctx.font = '600 9.5px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      const gridText = `GRID ${world.powerGrid.totalDemandKw}/${world.powerGrid.totalCapacityKw} kW · ${gridStatus.toUpperCase()}`;
      ctx.fillText(gridText, BUILDING_WIDTH / 2, ROOF_DECK_TOP + 52);

      // Auxiliary Cell Bank / Import readout line on crown
      const auxParts: string[] = [];
      if (world.powerGrid.cellDischargeKw > 0) {
        auxParts.push(`CELLS +${world.powerGrid.cellDischargeKw}kW`);
      } else if (world.powerGrid.storedEnergyCells > 0) {
        auxParts.push(`BANK ${world.powerGrid.storedEnergyCells}c`);
      }
      if (world.powerGrid.contractedKw > 0) {
        auxParts.push(`IMPORT +${world.powerGrid.contractedKw}kW`);
      }
      if (auxParts.length > 0) {
        ctx.fillStyle = "#38BDF8";
        ctx.font = '500 9px "IBM Plex Mono", monospace';
        ctx.fillText(auxParts.join(" · "), BUILDING_WIDTH / 2, ROOF_DECK_TOP + 68);
      }

      for (const car of world.elevators) {
        const carY = ROOF_HEIGHT + (FLOOR_COUNT - car.currentFloor) * FLOOR_HEIGHT + 24;
        const carW = SHAFT_HALF_WIDTH * 2 - 8;
        const carH = FLOOR_HEIGHT - 32;
        const carX = car.shaftX - carW / 2;

        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(car.shaftX, ROOF_HEIGHT);
        ctx.lineTo(car.shaftX, carY);
        ctx.stroke();

        ctx.fillStyle = "#1E293B";
        ctx.fillRect(carX, carY, carW, carH);
        ctx.strokeStyle = car.passengers.length > 0 ? "#F59E0B" : "#475569";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(carX, carY, carW, carH);

        ctx.fillStyle = "rgba(251, 191, 36, 0.14)";
        ctx.fillRect(carX + 4, carY + 8, carW - 8, carH - 18);

        if (car.passengers.length > 0) {
          ctx.fillStyle = "#FDE68A";
          ctx.font = '600 10px "IBM Plex Mono", monospace';
          ctx.textAlign = "center";
          ctx.fillText(`${car.passengers.length}`, car.shaftX, carY + carH / 2 + 4);
        }
      }

      // 5. Drop Point Supply Crates (Floor 1)
      for (const crate of world.dropPointCrates) {
        const cy = floorToCanvasY(1) + FLOOR_HEIGHT - 36;
        ctx.fillStyle = "rgba(245, 158, 11, 0.18)";
        ctx.fillRect(crate.x - 24, cy - 8, 48, 34);

        ctx.fillStyle = "#B45309";
        ctx.fillRect(crate.x - 16, cy, 32, 24);
        ctx.strokeStyle = "#FBBF24";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(crate.x - 16, cy, 32, 24);
        ctx.beginPath();
        ctx.moveTo(crate.x - 16, cy + 12);
        ctx.lineTo(crate.x + 16, cy + 12);
        ctx.moveTo(crate.x, cy);
        ctx.lineTo(crate.x, cy + 24);
        ctx.stroke();

        const pct = Math.max(0, Math.min(1, crate.countdown / 10));
        ctx.fillStyle = "#111827";
        ctx.fillRect(crate.x - 22, cy - 11, 44, 5);
        ctx.fillStyle = "#F59E0B";
        ctx.fillRect(crate.x - 22, cy - 11, 44 * pct, 5);

        ctx.fillStyle = "#FEF3C7";
        ctx.font = '600 9px "IBM Plex Mono", monospace';
        ctx.textAlign = "center";
        ctx.fillText(
          `${crate.quantity} ${RESOURCE_LABELS[crate.resource].slice(0, 4)}`,
          crate.x,
          cy - 15
        );
      }

      // 6. Residents (scaled by growthScale, gendered hair silhouettes, reclining sleepers with animated 'z', Luminary crests)
      for (let idx = 0; idx < world.agents.length; idx++) {
        const agent = world.agents[idx];
        if (agent.elevatorId !== null) continue;

        const baseY = getAgentBaseY(agent, world.rooms);
        const isSelected = agent.id === selectedAgentId;
        const isHovered = hoverInfoRef.current.agent?.id === agent.id;
        const isMoving = Math.abs(agent.x - agent.targetX) > 4 || agent.floor !== agent.targetFloor;
        const s = agent.growthScale;
        const isSleepingHere =
          agent.state === "sleeping" && !isMoving && agent.currentRoomId === agent.homeRoomId;

        if (isSleepingHere) {
          // Selection halo around reclining sleeper
          if (isSelected || isHovered) {
            ctx.strokeStyle = isSelected ? "#F59E0B" : "rgba(241, 245, 249, 0.7)";
            ctx.lineWidth = isSelected ? 2 : 1.2;
            ctx.beginPath();
            ctx.ellipse(agent.x, baseY - 6, 15 * s, 9 * s, 0, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Small sleeping mat / blanket under figure
          ctx.fillStyle = "rgba(15, 23, 42, 0.55)";
          ctx.beginPath();
          ctx.ellipse(agent.x, baseY - 2, 11 * s, 3 * s, 0, 0, Math.PI * 2);
          ctx.fill();

          // Reclining torso (horizontal)
          ctx.fillStyle = agent.coatColor;
          ctx.beginPath();
          ctx.roundRect(agent.x - 4 * s, baseY - 8.5 * s, 12.5 * s, 6.2 * s, 2.5 * s);
          ctx.fill();

          // Accent blanket trim
          ctx.fillStyle = agent.accentColor;
          ctx.fillRect(agent.x - 2 * s, baseY - 8 * s, 3 * s, 5.2 * s);

          // Head resting on left side
          const hx = agent.x - 7.5 * s;
          const hy = baseY - 6.2 * s;
          ctx.fillStyle = agent.skinTone;
          ctx.beginPath();
          ctx.arc(hx, hy, 3.4 * s, 0, Math.PI * 2);
          ctx.fill();

          // Hair cap on sleeping head
          ctx.fillStyle = agent.hairColor;
          ctx.beginPath();
          ctx.arc(hx - 0.8 * s, hy - 0.8 * s, 2.8 * s, Math.PI * 0.7, Math.PI * 2.1);
          ctx.fill();

          // Animated floating little 'z' markers rising gently above the sleeper!
          for (let z = 0; z < 3; z++) {
            const phase = (tSec * 0.55 + idx * 0.37 + z * 0.33) % 1;
            const zx = hx + 2 + Math.sin(phase * Math.PI * 2 + z) * 3.5 + z * 2.2;
            const zy = hy - 7 - phase * 22;
            const alpha = phase < 0.2 ? phase / 0.2 : phase > 0.75 ? (1 - phase) / 0.25 : 1;
            const fontSize = Math.round((8.5 + phase * 3.5) * Math.max(0.85, s));
            ctx.save();
            ctx.globalAlpha = Math.max(0, Math.min(0.95, alpha * 0.9));
            ctx.fillStyle = "#93C5FD";
            ctx.font = `700 ${fontSize}px "IBM Plex Mono", monospace`;
            ctx.textAlign = "center";
            ctx.fillText(z === 2 ? "Z" : "z", zx, zy);
            ctx.restore();
          }
        } else {
          // Upright / walking resident scaled by growthScale
          const bob = isMoving ? Math.abs(Math.sin(agent.walkPhase)) * 2.2 * s : 0;

          if (isSelected || isHovered) {
            ctx.strokeStyle = isSelected ? "#F59E0B" : "rgba(241, 245, 249, 0.7)";
            ctx.lineWidth = isSelected ? 2 : 1.2;
            ctx.beginPath();
            ctx.arc(agent.x, baseY - 14 * s, 12.5 * Math.max(0.7, s), 0, Math.PI * 2);
            ctx.stroke();
          }

          // Ground shadow
          ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
          ctx.beginPath();
          ctx.ellipse(agent.x, baseY, 5.2 * s, 2 * s, 0, 0, Math.PI * 2);
          ctx.fill();

          // Legs
          const stride = isMoving ? Math.sin(agent.walkPhase) * 2.6 * s : 0;
          ctx.strokeStyle = "#0F172A";
          ctx.lineWidth = Math.max(1.3, 2 * s);
          ctx.beginPath();
          ctx.moveTo(agent.x - 1.5 * s, baseY - 8 * s - bob);
          ctx.lineTo(agent.x - 1.5 * s - stride, baseY - 1);
          ctx.moveTo(agent.x + 1.5 * s, baseY - 8 * s - bob);
          ctx.lineTo(agent.x + 1.5 * s + stride, baseY - 1);
          ctx.stroke();

          // Coat / Torso (subtle silhouette distinction)
          const torsoW = (agent.gender === "Male" ? 8.8 : agent.gender === "Female" ? 7.8 : 8.2) * s;
          const torsoH = 12 * s;
          ctx.fillStyle = agent.coatColor;
          ctx.beginPath();
          ctx.roundRect(agent.x - torsoW / 2, baseY - 19 * s - bob, torsoW, torsoH, 2.4 * s);
          ctx.fill();

          // Subtle collar / bib accent
          ctx.fillStyle = agent.accentColor;
          ctx.fillRect(agent.x - 2 * s, baseY - 18.5 * s - bob, 4 * s, 2 * s);

          // Head
          const headY = baseY - 23.5 * s - bob;
          const headR = 3.6 * s;

          // Back hair for Female silhouette (longer swept locks behind head)
          if (agent.gender === "Female") {
            ctx.fillStyle = agent.hairColor;
            ctx.beginPath();
            ctx.roundRect(agent.x - 4.1 * s, headY - 1.2 * s, 8.2 * s, 6.8 * s, 2.4 * s);
            ctx.fill();
          }

          ctx.fillStyle = agent.skinTone;
          ctx.beginPath();
          ctx.arc(agent.x, headY, headR, 0, Math.PI * 2);
          ctx.fill();

          // Top hair crown (gender-specific silhouette) or construction hard hat on any active site!
          if (agent.state === "building") {
            ctx.fillStyle = "#F59E0B";
            ctx.beginPath();
            ctx.arc(agent.x, headY - 1.1 * s, headR * 1.12, Math.PI, Math.PI * 2);
            ctx.fill();
            ctx.fillRect(agent.x - headR * 1.35, headY - 1.3 * s, headR * 2.7, 1.4 * s);
          } else {
            ctx.fillStyle = agent.hairColor;
            if (agent.gender === "Male") {
              ctx.beginPath();
              ctx.arc(agent.x, headY - 0.8 * s, headR * 1.02, Math.PI * 1.05, Math.PI * 1.95);
              ctx.fill();
            } else if (agent.gender === "Female") {
              ctx.beginPath();
              ctx.arc(agent.x, headY - 0.6 * s, headR * 1.08, Math.PI * 0.9, Math.PI * 2.1);
              ctx.fill();
            } else {
              // Non-Binary textured asymmetrical crop
              ctx.beginPath();
              ctx.arc(agent.x + 0.5 * s, headY - 1.0 * s, headR * 1.08, Math.PI * 0.95, Math.PI * 2.05);
              ctx.fill();
            }
          }
        }

        // Luminary star crest above rare once-in-a-generation citizens
        if (agent.luminary && !isSleepingHere) {
          const crestY = baseY - Math.round(33 * s) - (isMoving ? Math.abs(Math.sin(agent.walkPhase)) * 2.2 * s : 0);
          const pulse = 0.78 + 0.22 * Math.sin(tSec * 3.5 + idx);
          ctx.save();
          ctx.translate(agent.x, crestY);
          ctx.fillStyle = agent.luminary.auraColor;
          ctx.globalAlpha = pulse;
          ctx.beginPath();
          ctx.moveTo(0, -5);
          ctx.lineTo(2, -1.6);
          ctx.lineTo(5.2, 0);
          ctx.lineTo(2, 1.6);
          ctx.lineTo(0, 5);
          ctx.lineTo(-2, 1.6);
          ctx.lineTo(-5.2, 0);
          ctx.lineTo(-2, -1.6);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // Selected nameplate
        if (isSelected) {
          const topOffset = isSleepingHere ? 26 : Math.round(36 * s + (agent.luminary ? 16 : 10));
          ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
          const label = agent.luminary
            ? `★ ${agent.name} · ${agent.luminary.title}`
            : agent.lifeStage !== "adult"
              ? `${agent.name} (${agent.lifeStage})`
              : agent.name;
          const tw = ctx.measureText(label).width;
          ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
          ctx.fillRect(agent.x - tw / 2 - 5, baseY - topOffset - 12, tw + 10, 15);
          ctx.strokeStyle = agent.luminary ? agent.luminary.auraColor : "#F59E0B";
          ctx.lineWidth = 1;
          ctx.strokeRect(agent.x - tw / 2 - 5, baseY - topOffset - 12, tw + 10, 15);
          ctx.fillStyle = "#FEF3C7";
          ctx.textAlign = "center";
          ctx.fillText(label, agent.x, baseY - topOffset - 1);
        }

        // Speech bubble
        if (agent.speechText && agent.speechTimer > 0 && !isSleepingHere) {
          const shortText =
            agent.speechText.length > 34
              ? `${agent.speechText.slice(0, 33)}…`
              : agent.speechText;
          ctx.font = '500 10px "Plus Jakarta Sans", sans-serif';
          const bw = ctx.measureText(shortText).width + 12;
          const bx = Math.max(20, Math.min(BUILDING_WIDTH - bw - 20, agent.x - bw / 2));
          const by = baseY - (isSelected ? 64 : 48);
          ctx.globalAlpha = Math.min(1, agent.speechTimer * 0.8);
          ctx.fillStyle = "#0F172A";
          ctx.fillRect(bx, by, bw, 18);
          ctx.strokeStyle = "#475569";
          ctx.lineWidth = 1;
          ctx.strokeRect(bx, by, bw, 18);
          ctx.fillStyle = "#F1F5F9";
          ctx.textAlign = "left";
          ctx.fillText(shortText, bx + 6, by + 12);
          ctx.globalAlpha = 1;
        }
      }

      // 7. Floating economic & life-event particles
      for (const fx of world.floatingEffects) {
        const fy = floorToCanvasY(fx.floor) + FLOOR_HEIGHT - 36 - (1 - fx.life) * 28;
        ctx.globalAlpha = Math.max(0, Math.min(1, fx.life));
        ctx.font = '600 11px "IBM Plex Mono", monospace';
        ctx.textAlign = "center";
        ctx.fillStyle = fx.color;
        ctx.fillText(fx.text, fx.x, fy);
        ctx.globalAlpha = 1;
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [worldRef, selectedAgentId, selectedRoomId, followSelected]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      dragging: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      startOffsetX: cameraRef.current.offsetX,
      startOffsetY: cameraRef.current.offsetY,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (d.dragging) {
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (Math.hypot(dx, dy) > 4) {
        d.moved = true;
      }
      cameraRef.current.offsetX = d.startOffsetX + dx;
      cameraRef.current.offsetY = d.startOffsetY + dy;
      setHoverLabel(null);
      return;
    }

    const { wx, wy, lx, ly } = screenToWorld(e.clientX, e.clientY);
    const hit = findHit(wx, wy);
    hoverInfoRef.current = { agent: hit.agent, room: hit.room, sx: lx, sy: ly };
    if (hit.agent) {
      const stateLabel =
        hit.agent.state === "sleeping"
          ? "Sleeping (zZz)"
          : hit.agent.state.replace("_", " ");
      const stagePrefix =
        hit.agent.lifeStage !== "adult" ? `${hit.agent.lifeStage} · ` : "";
      const councilSuffix = hit.agent.councilRole ? ` · ${hit.agent.councilRole}` : "";
      const luminarySuffix = hit.agent.luminary ? ` · ★ ${hit.agent.luminary.title}` : "";
      setHoverLabel({
        title: `${hit.agent.luminary ? "★ " : ""}${hit.agent.name} (${hit.agent.gender})`,
        detail: `${stagePrefix}${hit.agent.role}${councilSuffix}${luminarySuffix} · ₡${Math.round(hit.agent.credits)} · ${stateLabel}`,
        x: lx,
        y: ly,
      });
    } else if (hit.room) {
      const r = hit.room;
      const tierLabel = r.upgradeLevel > 1 ? ` · Mk ${r.upgradeLevel === 2 ? "II" : "III"}` : "";
      const powerText =
        r.powerGenerationKw > 0
          ? `+${r.powerGenerationKw} kW`
          : r.powerDrawKw > 0
            ? `${r.powerDrawKw} kW`
            : "";
      const extra =
        r.developmentState === "under_construction" && r.construction
          ? `Building ${
              r.construction.targetFacility
                ? SUB_BASEMENT_BLUEPRINTS[r.construction.targetFacility].label
                : r.name
            } (${Math.round(r.construction.progress)}%)`
          : r.developmentState === "raw_shell"
            ? `Raw Shell${powerText ? ` · ${powerText}` : ""} · Click to commission`
            : `${powerText ? `${powerText} · ` : ""}${r.subtitle}`;
      setHoverLabel({
        title: `${r.name}${tierLabel}`,
        detail: `${r.isRooftop ? "Roof Deck" : formatFloorShort(r.floor)} · ${extra}`,
        x: lx,
        y: ly,
      });
    } else {
      setHoverLabel(null);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.dragging = false;
    e.currentTarget.releasePointerCapture(e.pointerId);

    if (!wasMoved) {
      const { wx, wy } = screenToWorld(e.clientX, e.clientY);
      const hit = findHit(wx, wy);
      if (hit.agent) {
        onSelectAgent(hit.agent.id);
      } else if (hit.room) {
        onSelectRoom(hit.room.id);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    const { lx, ly } = screenToWorld(e.clientX, e.clientY);
    const cam = cameraRef.current;
    const nextScale = Math.max(0.42, Math.min(2.2, cam.scale * factor));
    const worldX = (lx - cam.offsetX) / cam.scale;
    const worldY = (ly - cam.offsetY) / cam.scale;
    cam.scale = nextScale;
    cam.offsetX = lx - worldX * nextScale;
    cam.offsetY = ly - worldY * nextScale;
    setZoomPct(Math.round(nextScale * 100));
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden bg-[#0A0F18] select-none"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          dragRef.current.dragging = false;
          setHoverLabel(null);
        }}
        onWheel={handleWheel}
        className="block w-full h-full cursor-grab active:cursor-grabbing"
      />

      {/* Hover Tooltip */}
      {hoverLabel && (
        <div
          className="pointer-events-none absolute z-20 px-3 py-1.5 bg-[#0D1117]/95 border border-slate-700/80 rounded-md shadow-lg max-w-xs"
          style={{
            left: Math.min(hoverLabel.x + 14, (containerRef.current?.clientWidth ?? 800) - 250),
            top: Math.max(12, hoverLabel.y - 44),
          }}
        >
          <div className="text-xs font-semibold text-slate-100 truncate">{hoverLabel.title}</div>
          <div className="text-[11px] text-slate-400 font-mono tabular-nums truncate">
            {hoverLabel.detail}
          </div>
        </div>
      )}

      {/* Bottom-Left Canvas Controls */}
      <div className="absolute bottom-4 left-4 z-10 flex items-center gap-1.5 bg-[#111822]/90 border border-slate-800 rounded-lg p-1 backdrop-blur-sm">
        <button
          type="button"
          onClick={() => adjustZoom(1.18)}
          title="Zoom in"
          className="p-2 text-slate-300 hover:text-white hover:bg-slate-800 rounded-md transition-colors"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <span className="px-1.5 text-xs font-mono tabular-nums text-slate-400">{zoomPct}%</span>
        <button
          type="button"
          onClick={() => adjustZoom(0.84)}
          title="Zoom out"
          className="p-2 text-slate-300 hover:text-white hover:bg-slate-800 rounded-md transition-colors"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <div className="w-px h-5 bg-slate-800 mx-0.5" />
        <button
          type="button"
          onClick={fitToContainer}
          title="Fit whole building"
          className="p-2 text-slate-300 hover:text-white hover:bg-slate-800 rounded-md transition-colors"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={focusRooftop}
          title="Jump to Rooftop Solar Deck"
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-amber-300 hover:text-white hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <Sun className="w-3.5 h-3.5" />
          Rooftop
        </button>
        <button
          type="button"
          onClick={focusSubBasement}
          title="Jump to Sub-Basement B1"
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-sky-300 hover:text-white hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <Layers className="w-3.5 h-3.5" />
          Sub-Basement
        </button>
        {selectedAgentId && (
          <button
            type="button"
            onClick={onToggleFollow}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              followSelected
                ? "bg-amber-500/20 text-amber-300"
                : "text-slate-300 hover:text-white hover:bg-slate-800"
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            {followSelected ? "Following" : "Follow"}
          </button>
        )}
      </div>

      {/* Bottom-Right Quick Drop Point Shortcut */}
      <div className="absolute bottom-4 right-4 z-10">
        <button
          type="button"
          onClick={onOpenQuickDrop}
          className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg shadow-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Package className="w-4 h-4" />
          Drop Resources
        </button>
      </div>
    </div>
  );
};
