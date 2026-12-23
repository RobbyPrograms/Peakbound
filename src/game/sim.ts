import { CONFIG } from "./config";
import { energyBlocksSend, regenEnergy } from "./energy";
import { createFog, exploredRatio, fogAt, packFog, revealCircle, tickFog, unpackFog, type FogField } from "./fog";
import { buildGraph, type WalkGraph } from "./graph";
import { findPath, pathLength } from "./pathfind";
import type { Chest, CompactMap, ItemId, SaveData, UpgradeId, Walker } from "./types";

export type AwayNote = { title: string; lines: string[] };

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function walker(id: string, name: string, hat: string, graph: WalkGraph, node: number): Walker {
  return {
    id,
    name,
    hat,
    x: graph.x[node],
    y: graph.y[node],
    node,
    path: [],
    pathI: 0,
    walking: false,
    facing: 1,
    reactUntil: 0,
  };
}

export function placeChests(map: CompactMap, graph: WalkGraph): Chest[] {
  const sanitas = map.peaks[0];
  const route = findPath(graph, map.startIndex, sanitas.trailIndex) ?? [map.startIndex];
  let walked = 0;
  const target = CONFIG.walk.metersPerSecond * CONFIG.chest.firstSeconds;
  let first = route[Math.min(1, route.length - 1)];
  for (let i = 1; i < route.length; i++) {
    walked += graph.dist(route[i - 1], route[i]);
    first = route[i];
    if (walked >= target) break;
  }
  const chests: Chest[] = [
    { id: 0, node: first, x: graph.x[first], y: graph.y[first], starter: true },
  ];
  const rand = mulberry(CONFIG.chest.seed);
  const used = new Set<number>([first]);
  const pool: number[] = [];
  for (const trail of map.trails) {
    if (!trail.name) continue;
    const mid = trail.n[Math.floor(trail.n.length / 2)];
    if (mid != null) pool.push(mid);
  }
  while (chests.length < CONFIG.chest.count && pool.length) {
    const pick = pool[Math.floor(rand() * pool.length)];
    pool.splice(pool.indexOf(pick), 1);
    if (used.has(pick)) continue;
    let near = false;
    for (const chest of chests) {
      if (graph.dist(chest.node, pick) < 280) near = true;
    }
    if (near) continue;
    used.add(pick);
    chests.push({
      id: chests.length,
      node: pick,
      x: graph.x[pick],
      y: graph.y[pick],
      starter: false,
    });
  }
  return chests;
}

export class Sim {
  readonly map: CompactMap;
  readonly graph: WalkGraph;
  readonly fog: FogField;
  readonly chests: Chest[];
  climbers: Walker[];
  pet: Walker;
  coins = 0;
  gems = 0;
  energy: number = CONFIG.energy.start;
  playMs = 0;
  boots = 0;
  lantern = 0;
  pack = 0;
  petRank = 0;
  claimed = new Set<string>();
  opened = new Set<number>();
  bag: Record<ItemId, number> = { snack: 0, scrap: 0, charm: 0 };
  selected = 0;
  mute = false;
  tutorial = 0;
  hint = "Tap fog to scout. Tap a peak to send someone.";
  stampName = "";
  stampUntil = 0;
  away: AwayNote | null = null;
  sounds: string[] = [];
  private lastSeen = Date.now();

  constructor(map: CompactMap) {
    this.map = map;
    this.graph = buildGraph(map);
    this.fog = createFog(map.widthM, map.heightM);
    this.chests = placeChests(map, this.graph);
    const start = map.startIndex;
    this.climbers = CONFIG.climbers.map((c) => walker(c.id, c.name, c.hat, this.graph, start));
    this.pet = walker("pip", CONFIG.pet.name, CONFIG.colors.sageDark, this.graph, start);
    revealCircle(this.fog, this.graph.x[start], this.graph.y[start], this.lightRadius() * 1.3);
    tickFog(this.fog, 1000);
  }

  lightRadius() {
    return CONFIG.fog.climberRadiusM + this.lantern * CONFIG.upgrades.lantern.perLevel;
  }

  walkSpeed() {
    return CONFIG.walk.metersPerSecond * (1 + this.boots * CONFIG.upgrades.boots.perLevel);
  }

  petRadius() {
    return CONFIG.pet.radiusM + this.petRank * CONFIG.pet.radiusPerRank;
  }

  upgradeCost(id: UpgradeId) {
    const spec = CONFIG.upgrades[id];
    const level = this[id];
    return Math.round(spec.baseCost * spec.growth ** level);
  }

  step(dt: number, offline = false) {
    if (!offline) this.playMs += dt;
    this.energy = regenEnergy(this.energy, dt);
    for (const climber of this.climbers) {
      this.move(climber, (this.walkSpeed() * dt) / 1000);
      revealCircle(this.fog, climber.x, climber.y, this.lightRadius());
      this.collectNear(climber);
    }
    this.move(this.pet, (CONFIG.pet.metersPerSecond * dt) / 1000);
    if (!this.pet.walking) this.wander(this.pet);
    revealCircle(this.fog, this.pet.x, this.pet.y, this.petRadius());
    tickFog(this.fog, dt);
    if (this.stampUntil && this.playMs > this.stampUntil) {
      this.stampName = "";
      this.stampUntil = 0;
    }
  }

  send(index: number, goal: number, label: string) {
    const climber = this.climbers[index] ?? this.climbers[this.selected];
    if (!climber) return false;
    if (energyBlocksSend(this.playMs, this.energy)) {
      this.hint = "Energy is resting. It refills on its own.";
      return false;
    }
    const path = findPath(this.graph, climber.node, goal);
    if (!path || path.length < 2) {
      if (path && path.length === 1) this.hint = `${climber.name} is already there.`;
      else this.hint = "No mapped way reaches that spot.";
      return false;
    }
    if (this.playMs >= CONFIG.energy.unblockedMs) this.energy -= CONFIG.energy.costPerSend;
    climber.path = path;
    climber.pathI = 0;
    climber.walking = true;
    this.hint = label;
    this.sounds.push("step");
    if (this.tutorial === 0) this.tutorial = 1;
    return true;
  }

  buy(id: UpgradeId) {
    const spec = CONFIG.upgrades[id];
    if (this[id] >= spec.max) return;
    const cost = this.upgradeCost(id);
    if (this.coins < cost) {
      this.hint = `Need ${cost} coins for ${spec.label}.`;
      return;
    }
    this.coins -= cost;
    this[id] += 1;
    this.hint = `${spec.label} is now level ${this[id]}.`;
    this.sounds.push("buy");
    this.persist();
  }

  trainPet() {
    if (this.petRank >= CONFIG.pet.maxRank) return;
    if (this.gems < CONFIG.pet.gemCost) {
      this.hint = `Pip needs ${CONFIG.pet.gemCost} gems.`;
      return;
    }
    this.gems -= CONFIG.pet.gemCost;
    this.petRank += 1;
    this.hint = `${CONFIG.pet.name} ranges a little farther.`;
    this.sounds.push("buy");
    this.persist();
  }

  useItem(id: ItemId) {
    if (this.bag[id] <= 0) return;
    this.bag[id] -= 1;
    const spec = CONFIG.items[id];
    if (id === "snack") this.energy = Math.min(CONFIG.energy.max, this.energy + spec.energy);
    if (id === "scrap") {
      const who = this.climbers[this.selected];
      revealCircle(this.fog, who.x, who.y, spec.radiusM);
    }
    if (id === "charm") this.coins += spec.coins;
    this.hint = `Used a ${spec.name}.`;
    this.sounds.push("open");
    this.persist();
  }

  dismissAway() {
    this.away = null;
  }

  catchUp(now: number) {
    const elapsed = Math.max(0, Math.min(CONFIG.offline.capMs, now - this.lastSeen));
    this.lastSeen = now;
    if (elapsed < 15000) return;
    const beforeClaimed = this.claimed.size;
    const beforeOpened = this.opened.size;
    const beforeCoins = this.coins;
    for (let left = elapsed; left > 0; left -= CONFIG.offline.stepMs) {
      this.step(Math.min(CONFIG.offline.stepMs, left), true);
    }
    const lines = [
      `${Math.round(elapsed / 60000)} minutes passed.`,
      `${this.coins - beforeCoins} coins found.`,
      `${this.opened.size - beforeOpened} chests opened.`,
      `${this.claimed.size - beforeClaimed} peaks stamped.`,
    ];
    this.away = { title: "While you were away", lines };
  }

  toSave(now = Date.now()): SaveData {
    const pack = (w: Walker) => ({
      node: w.node,
      x: w.x,
      y: w.y,
      path: w.path,
      pathI: w.pathI,
      walking: w.walking,
    });
    return {
      v: 1,
      coins: this.coins,
      gems: this.gems,
      energy: this.energy,
      playMs: this.playMs,
      lastSeen: now,
      boots: this.boots,
      lantern: this.lantern,
      pack: this.pack,
      petRank: this.petRank,
      claimed: [...this.claimed],
      opened: [...this.opened],
      bag: { ...this.bag },
      fog: packFog(this.fog),
      selected: this.selected,
      mute: this.mute,
      tutorial: this.tutorial,
      climbers: this.climbers.map(pack),
      pet: pack(this.pet),
    };
  }

  load(save: SaveData) {
    this.coins = save.coins;
    this.gems = save.gems;
    this.energy = save.energy;
    this.playMs = save.playMs;
    this.boots = save.boots;
    this.lantern = save.lantern;
    this.pack = save.pack;
    this.petRank = save.petRank;
    this.claimed = new Set(save.claimed);
    this.opened = new Set(save.opened);
    this.bag = { snack: 0, scrap: 0, charm: 0, ...save.bag };
    this.selected = save.selected;
    this.mute = save.mute;
    this.tutorial = save.tutorial;
    this.lastSeen = save.lastSeen;
    unpackFog(this.fog, save.fog);
    save.climbers.forEach((saved, i) => {
      const climber = this.climbers[i];
      if (!climber) return;
      Object.assign(climber, saved);
    });
    Object.assign(this.pet, save.pet);
  }

  persist() {
    this.lastSeen = Date.now();
  }

  private move(w: Walker, remain: number) {
    if (!w.walking) return;
    while (remain > 0 && w.pathI < w.path.length - 1) {
      const next = w.path[w.pathI + 1];
      const tx = this.graph.x[next];
      const ty = this.graph.y[next];
      const dx = tx - w.x;
      const dy = ty - w.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      if (dx !== 0) w.facing = dx >= 0 ? 1 : -1;
      if (dist <= remain) {
        w.x = tx;
        w.y = ty;
        w.node = next;
        w.pathI += 1;
        remain -= dist;
        this.onNode(w);
      } else {
        w.x += (dx / dist) * remain;
        w.y += (dy / dist) * remain;
        remain = 0;
      }
    }
    if (w.pathI >= w.path.length - 1) {
      w.walking = false;
      w.path = [];
    }
  }

  private onNode(w: Walker) {
    if (w.id === "pip") return;
    for (const peak of this.map.peaks) {
      if (this.claimed.has(peak.id)) continue;
      const close =
        w.node === peak.trailIndex ||
        Math.hypot(w.x - peak.x, w.y - peak.y) <= Math.max(CONFIG.claim.arriveM, peak.nearestTrailM + 8);
      if (!close || w.node !== peak.trailIndex) continue;
      this.claimed.add(peak.id);
      this.coins += CONFIG.claim.coins;
      this.gems += CONFIG.claim.gems;
      this.stampName = peak.name;
      this.stampUntil = this.playMs + CONFIG.audio.stampMs;
      this.hint = `${peak.name} is stamped.`;
      this.sounds.push("stamp");
      if (this.tutorial < 4) this.tutorial = 4;
    }
    for (const chest of this.chests) {
      if (this.opened.has(chest.id)) continue;
      if (w.node !== chest.node && this.graph.dist(w.node, chest.node) > CONFIG.chest.openM) continue;
      this.open(chest, w.name);
    }
  }

  private collectNear(w: Walker) {
    for (const chest of this.chests) {
      if (this.opened.has(chest.id)) continue;
      if (Math.hypot(w.x - chest.x, w.y - chest.y) <= CONFIG.chest.openM) this.open(chest, w.name);
    }
  }

  private open(chest: Chest, who: string) {
    if (this.opened.has(chest.id)) return;
    this.opened.add(chest.id);
    const bonus = 1 + this.pack * CONFIG.upgrades.pack.perLevel;
    const span = CONFIG.chest.coinMax - CONFIG.chest.coinMin;
    const coins = Math.round((CONFIG.chest.coinMin + (chest.id % (span + 1))) * bonus);
    this.coins += coins;
    const roll = (chest.id * 17) % 100;
    if (roll < CONFIG.chest.gemChance * 100) this.gems += 1;
    const item: ItemId = roll % 3 === 0 ? "snack" : roll % 3 === 1 ? "scrap" : "charm";
    this.bag[item] += 1;
    this.hint = `${who} opened a chest: ${coins} coins.`;
    this.sounds.push("open");
    if (this.tutorial < 3) this.tutorial = 3;
  }

  private wander(w: Walker) {
    const neighbors = this.graph.adj[w.node];
    if (!neighbors?.length) return;
    const next = neighbors[(Math.floor(this.playMs / 1000) + w.node) % neighbors.length];
    w.path = [w.node, next];
    w.pathI = 0;
    w.walking = true;
  }

  secondsTo(index: number) {
    const w = this.climbers[index];
    if (!w?.walking) return 0;
    const rest = w.path.slice(w.pathI);
    if (rest.length < 2) return 1;
    let len = Math.hypot(this.graph.x[rest[0]] - w.x, this.graph.y[rest[0]] - w.y);
    len += pathLength(this.graph, rest);
    return Math.max(1, Math.round(len / this.walkSpeed()));
  }

  explored() {
    return exploredRatio(this.fog);
  }

  chestVisible(chest: Chest) {
    return fogAt(this.fog, chest.x, chest.y) > 0.4;
  }
}

export function starterChestSeconds(sim: Sim) {
  const chest = sim.chests.find((c) => c.starter)!;
  const path = findPath(sim.graph, sim.map.startIndex, chest.node)!;
  return pathLength(sim.graph, path) / CONFIG.walk.metersPerSecond;
}
