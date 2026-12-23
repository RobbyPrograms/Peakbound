/**
 * Shrink the packed OSM map for the phone bundle.
 * Geometry is stored once on the walk graph; trails and roads
 * keep node index lists instead of duplicate point arrays.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(ROOT, "src", "data", "boulder-foothills.json");

const map = JSON.parse(await readFile(src, "utf8"));
const idToIndex = new Map();
const xy = [];
map.graph.nodes.forEach((node, i) => {
  idToIndex.set(node.id, i);
  xy.push(Math.round(node.x), Math.round(node.y));
});

function wayNodes(way) {
  return way.nodeIds.map((id) => {
    const idx = idToIndex.get(id);
    if (idx == null) throw new Error(`Missing node ${id} on way ${way.id}`);
    return idx;
  });
}

const compact = {
  id: map.id,
  name: map.name,
  attribution: map.attribution,
  license: map.license,
  source: map.source,
  bbox: map.bbox,
  origin: map.origin,
  widthM: Math.round(map.widthM),
  heightM: Math.round(map.heightM),
  startIndex: idToIndex.get(map.startNodeId),
  peaks: map.peaks.map((p) => ({
    id: p.id,
    name: p.name,
    ele: p.ele,
    x: Math.round(p.x),
    y: Math.round(p.y),
    trailIndex: idToIndex.get(p.nearestTrailNodeId),
    nearestTrailM: p.nearestTrailM,
  })),
  trailheads: map.trailheads.map((t) => ({
    name: t.name,
    x: Math.round(t.x),
    y: Math.round(t.y),
  })),
  xy,
  trails: map.graph.ways
    .filter((w) => w.kind === "trail")
    .map((w) => {
      const meta = map.trails.find((t) => t.id === w.id);
      return { name: meta?.name ?? null, n: wayNodes(w) };
    }),
  roads: map.graph.ways
    .filter((w) => w.kind === "road")
    .map((w) => ({ n: wayNodes(w) })),
  rivers: map.rivers.map((r) => ({
    p: r.points.flatMap(([x, y]) => [Math.round(x), Math.round(y)]),
  })),
  waters: map.waters.map((w) => ({
    rings: w.rings.map((ring) => ring.flatMap(([x, y]) => [Math.round(x), Math.round(y)])),
  })),
  forests: map.forests.map((w) => ({
    rings: w.rings.map((ring) => ring.flatMap(([x, y]) => [Math.round(x), Math.round(y)])),
  })),
};

await writeFile(src, JSON.stringify(compact));
const out = await readFile(src);
console.log("compact bytes", out.length, "nodes", xy.length / 2, "start", compact.startIndex);
