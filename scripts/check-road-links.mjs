const RANGE = { south: 39.928, west: -105.325, north: 40.05, east: -105.248 };
const query = `
[out:json][timeout:120];
way["highway"~"^(primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|cycleway|service|road)$"](${RANGE.south},${RANGE.west},${RANGE.north},${RANGE.east});
out body;
>;
out skel qt;
`.trim();

const urls = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

async function overpass() {
  let last;
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "User-Agent": "PeakboundMapExtract/0.1 (local build; OSM ODbL)",
        },
        body: `data=${encodeURIComponent(query)}`,
      });
      if (!res.ok) {
        last = new Error(`${url} ${res.status}`);
        continue;
      }
      return await res.json();
    } catch (err) {
      last = err;
    }
  }
  throw last;
}

function merge(raw) {
  const nodes = new Map();
  const ways = new Map();
  for (const el of raw.elements) {
    if (el.type === "node") {
      const prev = nodes.get(el.id);
      nodes.set(
        el.id,
        prev
          ? { ...prev, ...el, tags: el.tags ?? prev.tags, lat: el.lat ?? prev.lat, lon: el.lon ?? prev.lon }
          : el,
      );
    } else if (el.type === "way") {
      const prev = ways.get(el.id);
      ways.set(
        el.id,
        prev
          ? { ...prev, ...el, tags: el.tags ?? prev.tags, nodes: el.nodes ?? prev.nodes }
          : el,
      );
    }
  }
  return { nodes, ways };
}

function add(adj, a, b) {
  if (!adj.has(a)) adj.set(a, new Set());
  if (!adj.has(b)) adj.set(b, new Set());
  adj.get(a).add(b);
  adj.get(b).add(a);
}

function nearest(adj, nodes, lat, lon) {
  let best = null;
  let bd = Infinity;
  for (const id of adj.keys()) {
    const n = nodes.get(id);
    if (!n || n.lat == null) continue;
    const d = Math.hypot((n.lat - lat) * 111320, (n.lon - lon) * 85200);
    if (d < bd) {
      bd = d;
      best = id;
    }
  }
  return { id: best, m: bd };
}

function connected(adj, a, b) {
  const seen = new Set([a]);
  const stack = [a];
  while (stack.length) {
    const id = stack.pop();
    if (id === b) return true;
    for (const n of adj.get(id) ?? []) {
      if (!seen.has(n)) {
        seen.add(n);
        stack.push(n);
      }
    }
  }
  return false;
}

const peaks = {
  "Mount Sanitas": [40.0343681, -105.3052847],
  "Flagstaff Mountain": [40.0016525, -105.3074913],
  "Green Mountain": [39.9821525, -105.301699],
  "Bear Peak": [39.9602372, -105.2952191],
  "South Boulder Peak": [39.9537471, -105.2994582],
};

const trailsRaw = JSON.parse(
  await (await import("node:fs/promises")).readFile("data/raw/boulder-foothills.json", "utf8"),
);
const trail = merge(trailsRaw);
const roadsRaw = await overpass();
await (await import("node:fs/promises")).writeFile(
  "data/raw/boulder-foothills-roads.json",
  JSON.stringify(roadsRaw),
);
const roads = merge(roadsRaw);

function isTrail(w) {
  const t = w.tags ?? {};
  const h = t.highway;
  if (h === "path" || h === "steps" || h === "bridleway") return t.footway !== "sidewalk";
  if (h === "track") return Boolean(t.name);
  if (h === "footway") {
    const k = t.footway;
    if (k === "sidewalk" || k === "crossing" || k === "traffic_island" || k === "access_aisle") return false;
    return true;
  }
  return false;
}

const adj = new Map();
const nodes = new Map([...trail.nodes, ...roads.nodes]);
for (const w of trail.ways.values()) {
  if (!isTrail(w)) continue;
  const ids = w.nodes ?? [];
  for (let i = 1; i < ids.length; i++) add(adj, ids[i - 1], ids[i]);
}
for (const w of roads.ways.values()) {
  const ids = w.nodes ?? [];
  for (let i = 1; i < ids.length; i++) add(adj, ids[i - 1], ids[i]);
}

const ids = {};
for (const [name, ll] of Object.entries(peaks)) {
  ids[name] = nearest(adj, nodes, ll[0], ll[1]);
}
console.log("nearest", ids);
const start = ids["Mount Sanitas"].id;
for (const [name, info] of Object.entries(ids)) {
  console.log(name, "reachable", connected(adj, start, info.id), "snapM", info.m.toFixed(1));
}
console.log("road ways", roads.ways.size, "combined nodes", adj.size);
