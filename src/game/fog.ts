import { CONFIG } from "./config";

export type FogField = {
  cols: number;
  rows: number;
  cellM: number;
  revealed: Float32Array;
  target: Float32Array;
  version: number;
};

export function createFog(widthM: number, heightM: number): FogField {
  const cellM = CONFIG.fog.cellM;
  const cols = Math.ceil(widthM / cellM);
  const rows = Math.ceil(heightM / cellM);
  return {
    cols,
    rows,
    cellM,
    revealed: new Float32Array(cols * rows),
    target: new Float32Array(cols * rows),
    version: 0,
  };
}

function idx(fog: FogField, c: number, r: number) {
  return r * fog.cols + c;
}

export function revealCircle(fog: FogField, x: number, y: number, radiusM: number) {
  const rCells = Math.ceil(radiusM / fog.cellM) + 1;
  const cc = Math.floor(x / fog.cellM);
  const cr = Math.floor(y / fog.cellM);
  const r2 = radiusM * radiusM;
  for (let r = cr - rCells; r <= cr + rCells; r++) {
    if (r < 0 || r >= fog.rows) continue;
    for (let c = cc - rCells; c <= cc + rCells; c++) {
      if (c < 0 || c >= fog.cols) continue;
      const px = (c + 0.5) * fog.cellM;
      const py = (r + 0.5) * fog.cellM;
      const d2 = (px - x) * (px - x) + (py - y) * (py - y);
      if (d2 > r2) continue;
      const d = Math.sqrt(d2);
      const edge = Math.max(0, Math.min(1, (radiusM - d) / (fog.cellM * 1.6)));
      const i = idx(fog, c, r);
      if (edge > fog.target[i]) {
        fog.target[i] = edge;
        fog.version += 1;
      }
    }
  }
}

export function tickFog(fog: FogField, dtMs: number) {
  const k = Math.min(1, dtMs / 180);
  let changed = false;
  for (let i = 0; i < fog.revealed.length; i++) {
    const t = fog.target[i];
    const v = fog.revealed[i];
    if (v === t) continue;
    fog.revealed[i] = v + (t - v) * k;
    if (Math.abs(fog.revealed[i] - t) < 0.01) fog.revealed[i] = t;
    changed = true;
  }
  if (changed) fog.version += 1;
}

export function packFog(fog: FogField): string {
  const bytes = new Uint8Array(Math.ceil(fog.target.length / 8));
  for (let i = 0; i < fog.target.length; i++) {
    if (fog.target[i] >= 0.45) bytes[i >> 3] |= 1 << (i & 7);
  }
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export function unpackFog(fog: FogField, packed: string) {
  const bin = atob(packed);
  for (let i = 0; i < fog.target.length; i++) {
    const on = (bin.charCodeAt(i >> 3) & (1 << (i & 7))) !== 0;
    fog.target[i] = on ? 1 : 0;
    fog.revealed[i] = on ? 1 : 0;
  }
  fog.version += 1;
}

export function fogAt(fog: FogField, x: number, y: number): number {
  const c = Math.floor(x / fog.cellM);
  const r = Math.floor(y / fog.cellM);
  if (c < 0 || r < 0 || c >= fog.cols || r >= fog.rows) return 0;
  return fog.revealed[idx(fog, c, r)];
}

export function exploredRatio(fog: FogField): number {
  let sum = 0;
  for (let i = 0; i < fog.revealed.length; i++) sum += fog.revealed[i];
  return sum / fog.revealed.length;
}

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

export function ditherOn(fogRemain: number, x: number, y: number): boolean {
  if (fogRemain <= 0.02) return false;
  if (fogRemain >= 0.98) return true;
  const t = BAYER[y & 3][x & 3] / 16;
  return fogRemain > t * CONFIG.fog.ditherEdge + (1 - CONFIG.fog.ditherEdge) * 0.15;
}
