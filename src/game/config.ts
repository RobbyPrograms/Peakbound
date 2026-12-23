/** Every tunable number for Peakbound lives here. */
export const CONFIG = {
  saveKey: "peakbound-save-v1",
  rangeId: "boulder-foothills",

  map: {
    metersPerPixel: 12,
    trailWidthPx: 1.4,
    roadWidthPx: 0.8,
    riverWidthPx: 1.2,
  },

  camera: {
    minZoom: 0.35,
    maxZoom: 3.2,
    startZoom: 1.35,
    tapSlopPx: 12,
    pinchMinDist: 24,
  },

  fog: {
    cellM: 28,
    climberRadiusM: 96,
    scoutPulseRadiusM: 140,
    scoutPulseMs: 720,
    ditherEdge: 0.42,
  },

  walk: {
    /** Game meters per second. Real trail length is compressed so the first summit fits the 2 minute target. */
    metersPerSecond: 42,
    arriveM: 10,
  },

  scout: {
    reactMs: 520,
    sparkleMs: 640,
    sparkleCount: 7,
  },

  energy: {
    max: 40,
    start: 40,
    costPerSend: 1,
    regenPerMinute: 3,
    /** Energy never blocks sending during this opening window. */
    unblockedMs: 10 * 60 * 1000,
  },

  climbers: {
    count: 3,
    startUnlocked: 1,
  },

  offline: {
    capMs: 8 * 60 * 60 * 1000,
  },

  balance: {
    firstChestSeconds: 30,
    firstSummitSeconds: 120,
  },

  colors: {
    cream: "#f3e6c8",
    creamDark: "#e4d2a8",
    sage: "#7f9a72",
    sageDark: "#5f7a58",
    turquoise: "#4fb3b0",
    turquoiseDark: "#2f8684",
    lavender: "#b7a4d4",
    lavenderDark: "#8d78b0",
    road: "#d7c4a0",
    fog: "#9aa0a8",
    fogDeep: "#7d848e",
    navy: "#1c2740",
    coral: "#e06a55",
    ink: "#243049",
    panel: "#f7eed8",
    sparkle: "#fff6d8",
  },
} as const;

export type GameConfig = typeof CONFIG;
