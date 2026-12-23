export type CompactMap = {
  id: string;
  name: string;
  attribution: string;
  license: string;
  source: string;
  bbox: { south: number; west: number; north: number; east: number };
  origin: { lat: number; lon: number };
  widthM: number;
  heightM: number;
  startIndex: number;
  peaks: Array<{
    id: string;
    name: string;
    ele: number | null;
    x: number;
    y: number;
    trailIndex: number;
    nearestTrailM: number;
  }>;
  trailheads: Array<{ name: string; x: number; y: number }>;
  xy: number[];
  trails: Array<{ name: string | null; n: number[] }>;
  roads: Array<{ n: number[] }>;
  rivers: Array<{ p: number[] }>;
  waters: Array<{ rings: number[][] }>;
  forests: Array<{ rings: number[][] }>;
};

export type Vec = { x: number; y: number };

export type Walker = {
  id: string;
  name: string;
  hat: string;
  x: number;
  y: number;
  node: number;
  path: number[];
  pathI: number;
  walking: boolean;
  facing: 1 | -1;
  reactUntil: number;
};

export type Climber = Walker;

export type Chest = {
  id: number;
  node: number;
  x: number;
  y: number;
  starter: boolean;
};

export type UpgradeId = "boots" | "lantern" | "pack";
export type ItemId = "snack" | "scrap" | "charm";

export type SaveData = {
  v: 1;
  coins: number;
  gems: number;
  energy: number;
  playMs: number;
  lastSeen: number;
  boots: number;
  lantern: number;
  pack: number;
  petRank: number;
  claimed: string[];
  opened: number[];
  bag: Partial<Record<ItemId, number>>;
  fog: string;
  selected: number;
  mute: boolean;
  tutorial: number;
  climbers: Array<{ node: number; x: number; y: number; path: number[]; pathI: number; walking: boolean }>;
  pet: { node: number; x: number; y: number; path: number[]; pathI: number; walking: boolean };
};

export type Sparkle = {
  x: number;
  y: number;
  born: number;
  life: number;
  drift: number;
};

export type Pulse = {
  x: number;
  y: number;
  born: number;
  radius: number;
};

export type Camera = {
  x: number;
  y: number;
  zoom: number;
};

export type HudTab = "map" | "places" | "upgrades" | "bag";
