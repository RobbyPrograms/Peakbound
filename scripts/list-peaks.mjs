import { readFile } from "node:fs/promises";

const raw = JSON.parse(await readFile("data/raw/boulder-foothills.json", "utf8"));
const map = JSON.parse(await readFile("src/data/boulder-foothills.json", "utf8"));

const nodes = new Map();
for (const el of raw.elements) {
  if (el.type !== "node") continue;
  const prev = nodes.get(el.id);
  nodes.set(
    el.id,
    prev
      ? { ...prev, ...el, tags: el.tags ?? prev.tags, lat: el.lat ?? prev.lat, lon: el.lon ?? prev.lon }
      : el,
  );
}

const peaks = [...nodes.values()].filter((n) => n.tags?.natural === "peak" && n.tags?.name);
const originLat = map.origin.lat;
const originLon = map.origin.lon;
const mLat = 111320;
const mLon = mLat * Math.cos((originLat * Math.PI) / 180);

function project(lat, lon) {
  return { x: (lon - originLon) * mLon, y: (originLat - lat) * mLat };
}

const trailNodes = [];
for (const trail of map.trails) {
  for (const i of trail.n) trailNodes.push(i);
}

for (const peak of peaks) {
  const p = project(peak.lat, peak.lon);
  let best = Infinity;
  let bestI = -1;
  for (const i of trailNodes) {
    const dx = map.xy[i * 2] - p.x;
    const dy = map.xy[i * 2 + 1] - p.y;
    const d = Math.hypot(dx, dy);
    if (d < best) {
      best = d;
      bestI = i;
    }
  }
  console.log(
    `${peak.tags.name}\t${best.toFixed(1)}m\tele=${peak.tags.ele ?? "?"}\t${peak.lat},${peak.lon}\ttrail=${bestI}`,
  );
}
