import type { CompactMap, Vec } from "./types";

export type WalkGraph = {
  count: number;
  x: Float32Array;
  y: Float32Array;
  adj: number[][];
  nearest: (x: number, y: number) => number;
  dist: (a: number, b: number) => number;
};

export function nodePos(graph: WalkGraph, i: number): Vec {
  return { x: graph.x[i], y: graph.y[i] };
}

export function buildGraph(map: CompactMap): WalkGraph {
  const count = map.xy.length / 2;
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    x[i] = map.xy[i * 2];
    y[i] = map.xy[i * 2 + 1];
  }

  const adj: number[][] = Array.from({ length: count }, () => []);
  const link = (a: number, b: number) => {
    if (a === b) return;
    adj[a].push(b);
    adj[b].push(a);
  };
  for (const way of map.trails) {
    for (let i = 1; i < way.n.length; i++) link(way.n[i - 1], way.n[i]);
  }
  for (const way of map.roads) {
    for (let i = 1; i < way.n.length; i++) link(way.n[i - 1], way.n[i]);
  }

  const cell = 80;
  const buckets = new Map<string, number[]>();
  const key = (cx: number, cy: number) => `${cx},${cy}`;
  for (let i = 0; i < count; i++) {
    const cx = Math.floor(x[i] / cell);
    const cy = Math.floor(y[i] / cell);
    const k = key(cx, cy);
    const list = buckets.get(k);
    if (list) list.push(i);
    else buckets.set(k, [i]);
  }

  const nearest = (px: number, py: number) => {
    const cx = Math.floor(px / cell);
    const cy = Math.floor(py / cell);
    let best = 0;
    let bestD = Infinity;
    for (let r = 0; r < 40; r++) {
      for (let iy = cy - r; iy <= cy + r; iy++) {
        for (let ix = cx - r; ix <= cx + r; ix++) {
          if (r > 0 && ix !== cx - r && ix !== cx + r && iy !== cy - r && iy !== cy + r) {
            continue;
          }
          const list = buckets.get(key(ix, iy));
          if (!list) continue;
          for (const i of list) {
            const dx = x[i] - px;
            const dy = y[i] - py;
            const d = dx * dx + dy * dy;
            if (d < bestD) {
              bestD = d;
              best = i;
            }
          }
        }
      }
      if (bestD < Infinity && r >= 1) break;
    }
    return best;
  };

  const dist = (a: number, b: number) => Math.hypot(x[a] - x[b], y[a] - y[b]);

  return { count, x, y, adj, nearest, dist };
}
