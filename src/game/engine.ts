import mapJson from "@/data/boulder-foothills.json";
import { CONFIG } from "./config";
import { energyBlocksSend, regenEnergy } from "./energy";
import {
  createFog,
  exploredRatio,
  fogAt,
  revealCircle,
  tickFog,
  type FogField,
} from "./fog";
import { buildGraph, type WalkGraph } from "./graph";
import { findPath, pathLength } from "./pathfind";
import type { Camera, Climber, CompactMap, HudTab, Pulse, Sparkle, Vec } from "./types";

export const MAP = mapJson as CompactMap;

export type GameSnapshot = {
  coins: number;
  gems: number;
  energy: number;
  rangeName: string;
  peaksClaimed: number;
  peakCount: number;
  explored: number;
  climberName: string;
  walking: boolean;
  etaSec: number;
  tab: HudTab;
  hint: string;
};

export class GameEngine {
  readonly map = MAP;
  readonly graph: WalkGraph;
  readonly fog: FogField;
  camera: Camera;
  climber: Climber;
  pulses: Pulse[] = [];
  sparkles: Sparkle[] = [];
  clouds: Array<{ x: number; y: number; s: number; v: number }> = [];
  tab: HudTab = "map";
  playMs = 0;
  energy: number = CONFIG.energy.start;
  coins = 0;
  gems = 0;
  hint = "Tap fog to scout. Tap a trail or peak to send Wren.";
  width = 390;
  height = 700;
  private last = 0;
  private fogCanvas: HTMLCanvasElement | null = null;
  private terrain: HTMLCanvasElement | null = null;

  constructor() {
    this.graph = buildGraph(this.map);
    this.fog = createFog(this.map.widthM, this.map.heightM);
    const start = this.map.startIndex;
    this.climber = {
      id: "wren",
      name: "Wren",
      x: this.graph.x[start],
      y: this.graph.y[start],
      node: start,
      path: [],
      pathI: 0,
      walking: false,
      facing: 1,
      reactUntil: 0,
      lookX: 0,
      lookY: 0,
    };
    revealCircle(this.fog, this.climber.x, this.climber.y, CONFIG.fog.climberRadiusM * 1.4);
    tickFog(this.fog, 1000);
    this.camera = {
      x: this.climber.x,
      y: this.climber.y,
      zoom: CONFIG.camera.startZoom,
    };
    for (let i = 0; i < 7; i++) {
      this.clouds.push({
        x: Math.random() * this.map.widthM,
        y: Math.random() * this.map.heightM,
        s: 3 + Math.random() * 3,
        v: 6 + Math.random() * 10,
      });
    }
  }

  snapshot(): GameSnapshot {
    return {
      coins: this.coins,
      gems: this.gems,
      energy: Math.floor(this.energy),
      rangeName: this.map.name,
      peaksClaimed: 0,
      peakCount: this.map.peaks.length,
      explored: exploredRatio(this.fog),
      climberName: this.climber.name,
      walking: this.climber.walking,
      etaSec: this.etaSec(),
      tab: this.tab,
      hint: this.hint,
    };
  }

  setTab(tab: HudTab) {
    this.tab = tab;
  }

  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
  }

  screenToWorld(sx: number, sy: number): Vec {
    return {
      x: this.camera.x + (sx - this.width / 2) / this.camera.zoom,
      y: this.camera.y + (sy - this.height / 2) / this.camera.zoom,
    };
  }

  worldToScreen(x: number, y: number): Vec {
    return {
      x: (x - this.camera.x) * this.camera.zoom + this.width / 2,
      y: (y - this.camera.y) * this.camera.zoom + this.height / 2,
    };
  }

  pan(dx: number, dy: number) {
    this.camera.x -= dx / this.camera.zoom;
    this.camera.y -= dy / this.camera.zoom;
    this.clampCamera();
  }

  zoomAt(sx: number, sy: number, factor: number) {
    const before = this.screenToWorld(sx, sy);
    this.camera.zoom = Math.min(
      CONFIG.camera.maxZoom,
      Math.max(CONFIG.camera.minZoom, this.camera.zoom * factor),
    );
    const after = this.screenToWorld(sx, sy);
    this.camera.x += before.x - after.x;
    this.camera.y += before.y - after.y;
    this.clampCamera();
  }

  tap(sx: number, sy: number, now: number) {
    const world = this.screenToWorld(sx, sy);
    const peak = this.peakAt(world.x, world.y);
    const fogged = fogAt(this.fog, world.x, world.y) < 0.55;
    this.reactScout(world.x, world.y, now);
    this.pulseFog(world.x, world.y, now);

    if (peak) {
      this.sendTo(peak.trailIndex, `Wren is heading for ${peak.name}.`);
      return;
    }
    if (fogged) {
      const node = this.graph.nearest(world.x, world.y);
      this.sendTo(node, "Wren is scouting that fog.");
      return;
    }
    const node = this.graph.nearest(world.x, world.y);
    this.sendTo(node, "Wren is walking that trail.");
  }

  tick(now: number) {
    if (!this.last) this.last = now;
    const dt = Math.min(50, now - this.last);
    this.last = now;
    this.playMs += dt;
    this.energy = regenEnergy(this.energy, dt);
    this.walk(dt);
    revealCircle(this.fog, this.climber.x, this.climber.y, CONFIG.fog.climberRadiusM);
    this.applyPulses(now);
    tickFog(this.fog, dt);
    this.sparkles = this.sparkles.filter((s) => now - s.born < s.life);
    this.pulses = this.pulses.filter((p) => now - p.born < CONFIG.fog.scoutPulseMs);
    for (const cloud of this.clouds) {
      cloud.x += (cloud.v * dt) / 1000;
      if (cloud.x > this.map.widthM + 40) cloud.x = -40;
    }
    if (!this.climber.walking) {
      this.camera.x += (this.climber.x - this.camera.x) * 0.02;
      this.camera.y += (this.climber.y - this.camera.y) * 0.02;
    }
  }

  terrainCanvas(): HTMLCanvasElement {
    if (this.terrain) return this.terrain;
    const mpp = CONFIG.map.metersPerPixel;
    const w = Math.ceil(this.map.widthM / mpp);
    const h = Math.ceil(this.map.heightM / mpp);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = CONFIG.colors.cream;
    ctx.fillRect(0, 0, w, h);

    const toPx = (x: number, y: number) => [x / mpp, y / mpp] as const;
    const fillRings = (rings: number[][], color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const ring of rings) {
        if (ring.length < 6) continue;
        ctx.moveTo(ring[0] / mpp, ring[1] / mpp);
        for (let i = 2; i < ring.length; i += 2) ctx.lineTo(ring[i] / mpp, ring[i + 1] / mpp);
        ctx.closePath();
      }
      ctx.fill("evenodd");
    };

    for (const forest of this.map.forests) fillRings(forest.rings, CONFIG.colors.sage);
    for (const water of this.map.waters) fillRings(water.rings, CONFIG.colors.turquoise);

    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = CONFIG.colors.turquoiseDark;
    ctx.lineWidth = CONFIG.map.riverWidthPx;
    for (const river of this.map.rivers) {
      if (river.p.length < 4) continue;
      ctx.beginPath();
      ctx.moveTo(river.p[0] / mpp, river.p[1] / mpp);
      for (let i = 2; i < river.p.length; i += 2) ctx.lineTo(river.p[i] / mpp, river.p[i + 1] / mpp);
      ctx.stroke();
    }

    ctx.strokeStyle = CONFIG.colors.road;
    ctx.lineWidth = CONFIG.map.roadWidthPx;
    for (const road of this.map.roads) this.strokeWay(ctx, road.n, mpp);

    ctx.strokeStyle = CONFIG.colors.lavenderDark;
    ctx.lineWidth = CONFIG.map.trailWidthPx + 0.8;
    for (const trail of this.map.trails) this.strokeWay(ctx, trail.n, mpp);
    ctx.strokeStyle = CONFIG.colors.lavender;
    ctx.lineWidth = CONFIG.map.trailWidthPx;
    for (const trail of this.map.trails) this.strokeWay(ctx, trail.n, mpp);

    void toPx;
    this.terrain = canvas;
    return canvas;
  }

  fogCanvasNow(): HTMLCanvasElement {
    const fog = this.fog;
    if (!this.fogCanvas) {
      this.fogCanvas = document.createElement("canvas");
      this.fogCanvas.width = fog.cols;
      this.fogCanvas.height = fog.rows;
    }
    const ctx = this.fogCanvas.getContext("2d")!;
    const img = ctx.createImageData(fog.cols, fog.rows);
    const data = img.data;
    for (let r = 0; r < fog.rows; r++) {
      for (let c = 0; c < fog.cols; c++) {
        const remain = 1 - fog.revealed[r * fog.cols + c];
        const i = (r * fog.cols + c) * 4;
        if (remain <= 0.02) {
          data[i + 3] = 0;
          continue;
        }
        const dither = ((c * 13 + r * 7) & 3) / 10;
        const a = Math.max(0, Math.min(1, remain * 0.98 + dither * 0.04));
        data[i] = 154;
        data[i + 1] = 160;
        data[i + 2] = 168;
        data[i + 3] = Math.round(a * 248);
      }
    }
    ctx.putImageData(img, 0, 0);
    return this.fogCanvas;
  }

  private strokeWay(ctx: CanvasRenderingContext2D, nodes: number[], mpp: number) {
    if (nodes.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(this.graph.x[nodes[0]] / mpp, this.graph.y[nodes[0]] / mpp);
    for (let i = 1; i < nodes.length; i++) {
      ctx.lineTo(this.graph.x[nodes[i]] / mpp, this.graph.y[nodes[i]] / mpp);
    }
    ctx.stroke();
  }

  private peakAt(x: number, y: number) {
    let best = null;
    let bestD = 48;
    for (const peak of this.map.peaks) {
      const d = Math.hypot(peak.x - x, peak.y - y);
      if (d < bestD) {
        bestD = d;
        best = peak;
      }
    }
    return best;
  }

  private sendTo(goal: number, hint: string) {
    if (energyBlocksSend(this.playMs, this.energy)) {
      this.hint = "Need a little energy. It comes back soon.";
      return;
    }
    const path = findPath(this.graph, this.climber.node, goal);
    if (!path) {
      this.hint = "No mapped trail or road reaches that spot.";
      return;
    }
    if (this.playMs >= CONFIG.energy.unblockedMs) {
      this.energy -= CONFIG.energy.costPerSend;
    }
    this.climber.path = path;
    this.climber.pathI = 0;
    this.climber.walking = path.length > 1;
    this.hint = hint;
  }

  private walk(dt: number) {
    const c = this.climber;
    if (!c.walking) return;
    let remain = (CONFIG.walk.metersPerSecond * dt) / 1000;
    while (remain > 0 && c.pathI < c.path.length - 1) {
      const next = c.path[c.pathI + 1];
      const tx = this.graph.x[next];
      const ty = this.graph.y[next];
      const dx = tx - c.x;
      const dy = ty - c.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      if (dx !== 0) c.facing = dx >= 0 ? 1 : -1;
      if (dist <= remain) {
        c.x = tx;
        c.y = ty;
        c.node = next;
        c.pathI += 1;
        remain -= dist;
      } else {
        c.x += (dx / dist) * remain;
        c.y += (dy / dist) * remain;
        remain = 0;
      }
    }
    if (c.pathI >= c.path.length - 1) {
      c.walking = false;
      c.path = [];
      this.hint = "Tap fog to scout. Tap a trail or peak to send Wren.";
    }
  }

  private etaSec() {
    if (!this.climber.walking) return 0;
    const rest = this.climber.path.slice(this.climber.pathI);
    if (!rest.length) return 0;
    let len = Math.hypot(
      this.graph.x[rest[0]] - this.climber.x,
      this.graph.y[rest[0]] - this.climber.y,
    );
    len += pathLength(this.graph, rest);
    return Math.max(1, Math.round(len / CONFIG.walk.metersPerSecond));
  }

  private reactScout(x: number, y: number, now: number) {
    this.climber.reactUntil = now + CONFIG.scout.reactMs;
    this.climber.lookX = x;
    this.climber.lookY = y;
    if (x !== this.climber.x) this.climber.facing = x >= this.climber.x ? 1 : -1;
    for (let i = 0; i < CONFIG.scout.sparkleCount; i++) {
      this.sparkles.push({
        x: x + (Math.random() - 0.5) * 36,
        y: y + (Math.random() - 0.5) * 36,
        born: now,
        life: CONFIG.scout.sparkleMs,
        drift: 8 + Math.random() * 16,
      });
    }
  }

  private pulseFog(x: number, y: number, now: number) {
    this.pulses.push({ x, y, born: now, radius: CONFIG.fog.scoutPulseRadiusM });
    revealCircle(this.fog, x, y, CONFIG.fog.scoutPulseRadiusM);
  }

  private applyPulses(now: number) {
    for (const pulse of this.pulses) {
      const t = Math.min(1, (now - pulse.born) / CONFIG.fog.scoutPulseMs);
      revealCircle(this.fog, pulse.x, pulse.y, pulse.radius * (0.45 + 0.55 * t));
    }
  }

  private clampCamera() {
    this.camera.x = Math.min(this.map.widthM, Math.max(0, this.camera.x));
    this.camera.y = Math.min(this.map.heightM, Math.max(0, this.camera.y));
  }
}
