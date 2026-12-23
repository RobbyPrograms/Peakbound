/**
 * One-time OpenStreetMap extract for Peakbound.
 * Fetches Overpass data, projects it, and writes src/data/*.json.
 * Does not invent trails: peaks stay at OSM coordinates and only
 * record how far they sit from the nearest mapped path.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const OUT_DIR = path.join(ROOT, "src", "data");
const RAW_DIR = path.join(ROOT, "data", "raw");

const OVERPASS_URLS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

const RANGE = {
  id: "boulder-foothills",
  name: "Boulder Foothills",
  south: 39.928,
  west: -105.325,
  north: 40.05,
  east: -105.248,
};

const PEAK_NAMES = [
  "Mount Sanitas",
  "Flagstaff Mountain",
  "Green Mountain",
  "Bear Peak",
  "South Boulder Peak",
];

const TRAILHEAD_NAMES = [
  "Mount Sanitas Trailhead",
  "Sanitas Trailhead",
  "Gregory Canyon Trailhead",
  "Chautauqua Trailhead",
  "South Mesa Trailhead",
  "Realization Point",
  "Flagstaff Summit",
];

const METERS_PER_DEG_LAT = 111_320;

function metersPerDegLon(lat) {
  return METERS_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180);
}

function project(lat, lon, originLat, originLon) {
  return {
    x: (lon - originLon) * metersPerDegLon(originLat),
    y: (originLat - lat) * METERS_PER_DEG_LAT,
  };
}

function dist(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function simplify(points, epsilon) {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop();
    let maxD = 0;
    let idx = start;
    const a = points[start];
    const b = points[end];
    const vx = b.x - a.x;
    const vy = b.y - a.y;
    const mag = Math.hypot(vx, vy) || 1;
    for (let i = start + 1; i < end; i++) {
      const p = points[i];
      const d = Math.abs((p.x - a.x) * vy - (p.y - a.y) * vx) / mag;
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > epsilon) {
      keep[idx] = 1;
      stack.push([start, idx], [idx, end]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function roundPoint(p) {
  return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10];
}

async function overpass(query) {
  let lastError;
  for (const url of OVERPASS_URLS) {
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
        lastError = new Error(`${url} HTTP ${res.status}`);
        continue;
      }
      return await res.json();
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError ?? new Error("Overpass request failed");
}

function bboxClause() {
  const { south, west, north, east } = RANGE;
  return `${south},${west},${north},${east}`;
}

function buildQuery() {
  const bb = bboxClause();
  return `
[out:json][timeout:180];
(
  node["natural"="peak"](${bb});
  node["tourism"="information"]["information"="trailhead"](${bb});
  node["amenity"="trailhead"](${bb});
  node["highway"="trailhead"](${bb});
  way["highway"="path"](${bb});
  way["highway"="steps"](${bb});
  way["highway"="bridleway"](${bb});
  way["highway"="footway"]["footway"!~"sidewalk|crossing|traffic_island|access_aisle"](${bb});
  way["highway"="track"]["name"](${bb});
  way["waterway"~"^(river|stream|canal)$"](${bb});
  way["natural"="water"](${bb});
  relation["natural"="water"](${bb});
  way["waterway"="riverbank"](${bb});
  way["landuse"="forest"](${bb});
  way["natural"="wood"](${bb});
  relation["landuse"="forest"](${bb});
  relation["natural"="wood"](${bb});
  way["leisure"="nature_reserve"](${bb});
  relation["leisure"="nature_reserve"](${bb});
);
out body;
>;
out skel qt;
`.trim();
}

function buildRoadQuery() {
  const bb = bboxClause();
  return `
[out:json][timeout:180];
way["highway"~"^(primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|cycleway|service|road)$"](${bb});
out body;
>;
out skel qt;
`.trim();
}

function isRoad(way) {
  return [
    "primary",
    "secondary",
    "tertiary",
    "unclassified",
    "residential",
    "living_street",
    "pedestrian",
    "cycleway",
    "service",
    "road",
  ].includes(way.tags?.highway);
}

function indexElements(elements) {
  const nodes = new Map();
  const ways = new Map();
  const relations = [];
  for (const el of elements) {
    if (el.type === "node") {
      const prev = nodes.get(el.id);
      if (!prev) nodes.set(el.id, el);
      else {
        nodes.set(el.id, {
          ...prev,
          ...el,
          tags: el.tags ?? prev.tags,
          lat: el.lat ?? prev.lat,
          lon: el.lon ?? prev.lon,
        });
      }
    } else if (el.type === "way") {
      const prev = ways.get(el.id);
      if (!prev) ways.set(el.id, el);
      else {
        ways.set(el.id, {
          ...prev,
          ...el,
          tags: el.tags ?? prev.tags,
          nodes: el.nodes ?? prev.nodes,
        });
      }
    } else if (el.type === "relation") relations.push(el);
  }
  return { nodes, ways, relations };
}

function wayPoints(way, nodes, originLat, originLon) {
  const pts = [];
  for (const id of way.nodes ?? []) {
    const n = nodes.get(id);
    if (!n) continue;
    pts.push({ ...project(n.lat, n.lon, originLat, originLon), id });
  }
  return pts;
}

function stitchRings(memberWays, nodes, originLat, originLon) {
  const unused = memberWays
    .map((way) => wayPoints(way, nodes, originLat, originLon))
    .filter((pts) => pts.length >= 2);
  const rings = [];
  while (unused.length) {
    let ring = unused.pop();
    let grew = true;
    while (grew) {
      grew = false;
      const start = ring[0];
      const end = ring[ring.length - 1];
      if (dist(start, end) < 1.5 && ring.length >= 4) break;
      for (let i = 0; i < unused.length; i++) {
        const cand = unused[i];
        const cStart = cand[0];
        const cEnd = cand[cand.length - 1];
        if (dist(end, cStart) < 2) {
          ring = ring.concat(cand.slice(1));
        } else if (dist(end, cEnd) < 2) {
          ring = ring.concat(cand.slice(0, -1).reverse());
        } else if (dist(start, cEnd) < 2) {
          ring = cand.slice(0, -1).concat(ring);
        } else if (dist(start, cStart) < 2) {
          ring = cand.slice(1).reverse().concat(ring);
        } else {
          continue;
        }
        unused.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (ring.length >= 4) rings.push(ring);
  }
  return rings;
}

function nearestTrail(point, trailNodes) {
  let best = null;
  let bestD = Infinity;
  for (const n of trailNodes) {
    const d = dist(point, n);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return { node: best, meters: bestD };
}

function isWalkableTrail(way) {
  const tags = way.tags ?? {};
  const highway = tags.highway;
  if (highway === "path" || highway === "steps" || highway === "bridleway") {
    return tags.footway !== "sidewalk";
  }
  if (highway === "track") return Boolean(tags.name);
  if (highway === "footway") {
    const kind = tags.footway;
    if (kind === "sidewalk" || kind === "crossing" || kind === "traffic_island" || kind === "access_aisle") {
      return false;
    }
    return true;
  }
  return false;
}

function polylineLength(points) {
  let len = 0;
  for (let i = 1; i < points.length; i++) len += dist(points[i - 1], points[i]);
  return len;
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  await mkdir(RAW_DIR, { recursive: true });

  const rawPath = path.join(RAW_DIR, `${RANGE.id}.json`);
  const roadPath = path.join(RAW_DIR, `${RANGE.id}-roads.json`);
  const fromRaw = process.argv.includes("--from-raw");
  let raw;
  let roadsRaw;
  if (fromRaw) {
    console.log("Processing cached Overpass extract");
    raw = JSON.parse(await readFile(rawPath, "utf8"));
    roadsRaw = JSON.parse(await readFile(roadPath, "utf8"));
  } else {
    console.log("Querying Overpass for", RANGE.name);
    raw = await overpass(buildQuery());
    await writeFile(rawPath, JSON.stringify(raw));
    console.log("Querying Overpass for connecting roads");
    roadsRaw = await overpass(buildRoadQuery());
    await writeFile(roadPath, JSON.stringify(roadsRaw));
  }

  const originLat = RANGE.north;
  const originLon = RANGE.west;
  const southEast = project(RANGE.south, RANGE.east, originLat, originLon);
  const widthM = southEast.x;
  const heightM = southEast.y;

  const { nodes, ways, relations } = indexElements(raw.elements ?? []);
  const roadIndex = indexElements(roadsRaw.elements ?? []);
  for (const [id, node] of roadIndex.nodes) {
    if (!nodes.has(id)) nodes.set(id, node);
  }

  const peakNodes = [...nodes.values()].filter(
    (n) => n.tags?.natural === "peak" && PEAK_NAMES.includes(n.tags?.name),
  );

  const trailWays = [...ways.values()].filter((w) => isWalkableTrail(w));

  const riverWays = [...ways.values()].filter((w) =>
    ["river", "stream", "canal"].includes(w.tags?.waterway),
  );

  const trailheads = [...nodes.values()].filter((n) => {
    const tags = n.tags ?? {};
    const named = TRAILHEAD_NAMES.includes(tags.name);
    const tagged =
      tags.information === "trailhead" ||
      tags.amenity === "trailhead" ||
      tags.highway === "trailhead";
    return named || tagged;
  });

  const graphNodes = new Map();
  const trails = [];
  for (const way of trailWays) {
    const pts = wayPoints(way, nodes, originLat, originLon);
    if (pts.length < 2) continue;
    for (const p of pts) {
      if (!graphNodes.has(p.id)) {
        graphNodes.set(p.id, { id: p.id, x: p.x, y: p.y });
      }
    }
    const simplified = simplify(pts, 8).map(roundPoint);
    trails.push({
      id: way.id,
      name: way.tags?.name ?? null,
      highway: way.tags?.highway,
      lengthM: Math.round(polylineLength(pts)),
      points: simplified,
      nodeIds: pts.map((p) => p.id),
    });
  }

  const packedTrailNodes = [...graphNodes.values()];

  const roads = [];
  for (const way of roadIndex.ways.values()) {
    if (!isRoad(way)) continue;
    const pts = wayPoints(way, nodes, originLat, originLon);
    if (pts.length < 2) continue;
    for (const p of pts) {
      if (!graphNodes.has(p.id)) {
        graphNodes.set(p.id, { id: p.id, x: p.x, y: p.y });
      }
    }
    roads.push({
      id: way.id,
      name: way.tags?.name ?? null,
      highway: way.tags?.highway,
      points: simplify(pts, 14).map(roundPoint),
      nodeIds: pts.map((p) => p.id),
    });
  }

  const trailNodeList = packedTrailNodes;

  const peaks = [];
  const peakReport = [];
  for (const name of PEAK_NAMES) {
    const matches = peakNodes.filter((n) => n.tags.name === name);
    if (matches.length === 0) {
      peakReport.push({ name, status: "missing", detail: "No OSM peak node with this name in the bbox." });
      continue;
    }
    const node = matches[0];
    const xy = project(node.lat, node.lon, originLat, originLon);
    const near = nearestTrail(xy, trailNodeList);
    const snap = Math.round(near.meters * 10) / 10;
    let status = "ok";
    let detail = `Nearest trail node ${snap} m away.`;
    if (!near.node) {
      status = "no-trails";
      detail = "No trail nodes in extract.";
    } else if (snap > 80) {
      status = "far-from-trail";
      detail = `Peak is ${snap} m from the nearest mapped path. No connecting trail was added.`;
    } else if (snap > 25) {
      status = "near-trail";
      detail = `Peak is ${snap} m from the nearest mapped path. Climbers stop at the trail, not a made-up spur.`;
    }
    if (matches.length > 1) {
      detail += ` ${matches.length} OSM nodes share this name; used id ${node.id}.`;
      if (status === "ok") status = "duplicate-name";
    }
    peaks.push({
      id: name.toLowerCase().replace(/\s+/g, "-"),
      name,
      osmId: node.id,
      ele: node.tags.ele ? Number(node.tags.ele) : null,
      lat: node.lat,
      lon: node.lon,
      x: Math.round(xy.x * 10) / 10,
      y: Math.round(xy.y * 10) / 10,
      nearestTrailNodeId: near.node?.id ?? null,
      nearestTrailM: snap,
    });
    peakReport.push({ name, status, detail, osmId: node.id, lat: node.lat, lon: node.lon });
  }

  const rivers = riverWays
    .map((way) => {
      const pts = wayPoints(way, nodes, originLat, originLon);
      if (pts.length < 2) return null;
      return {
        id: way.id,
        name: way.tags?.name ?? null,
        points: simplify(pts, 10).map(roundPoint),
      };
    })
    .filter(Boolean);

  function polygonsFrom(filterWay, filterRel) {
    const polys = [];
    for (const way of ways.values()) {
      if (!filterWay(way)) continue;
      const pts = wayPoints(way, nodes, originLat, originLon);
      if (pts.length < 4) continue;
      polys.push({
        id: `w${way.id}`,
        name: way.tags?.name ?? null,
        rings: [simplify(pts, 12).map(roundPoint)],
      });
    }
    for (const rel of relations) {
      if (!filterRel(rel)) continue;
      const outers = [];
      const inners = [];
      for (const m of rel.members ?? []) {
        if (m.type !== "way") continue;
        const way = ways.get(m.ref);
        if (!way) continue;
        if (m.role === "inner") inners.push(way);
        else outers.push(way);
      }
      const outerRings = stitchRings(outers, nodes, originLat, originLon);
      const innerRings = stitchRings(inners, nodes, originLat, originLon);
      if (!outerRings.length) continue;
      polys.push({
        id: `r${rel.id}`,
        name: rel.tags?.name ?? null,
        rings: [
          ...outerRings.map((r) => simplify(r, 12).map(roundPoint)),
          ...innerRings.map((r) => simplify(r, 12).map(roundPoint)),
        ],
      });
    }
    return polys;
  }

  const waters = polygonsFrom(
    (w) => w.tags?.natural === "water" || w.tags?.waterway === "riverbank",
    (r) => r.tags?.natural === "water",
  );
  const forests = polygonsFrom(
    (w) => w.tags?.landuse === "forest" || w.tags?.natural === "wood",
    (r) => r.tags?.landuse === "forest" || r.tags?.natural === "wood",
  );
  const reserves = polygonsFrom(
    (w) => w.tags?.leisure === "nature_reserve",
    (r) => r.tags?.leisure === "nature_reserve",
  );

  const packedTrailheads = trailheads.map((n) => {
    const xy = project(n.lat, n.lon, originLat, originLon);
    const near = nearestTrail(xy, trailNodeList);
    return {
      id: n.id,
      name: n.tags?.name ?? "Trailhead",
      lat: n.lat,
      lon: n.lon,
      x: Math.round(xy.x * 10) / 10,
      y: Math.round(xy.y * 10) / 10,
      nearestTrailNodeId: near.node?.id ?? null,
      nearestTrailM: Math.round(near.meters * 10) / 10,
    };
  });

  const namedTrails = trails.filter((t) => t.name);
  const unnamedTrails = trails.filter((t) => !t.name);

  const trailAdj = new Map();
  const walkAdj = new Map();
  function link(adj, a, b) {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a).push(b);
    adj.get(b).push(a);
  }
  for (const way of trails) {
    const ids = way.nodeIds;
    for (let i = 1; i < ids.length; i++) {
      link(trailAdj, ids[i - 1], ids[i]);
      link(walkAdj, ids[i - 1], ids[i]);
    }
  }
  for (const way of roads) {
    const ids = way.nodeIds;
    for (let i = 1; i < ids.length; i++) link(walkAdj, ids[i - 1], ids[i]);
  }

  function componentOf(adj, startId) {
    const seen = new Set();
    if (startId == null) return seen;
    const stack = [startId];
    seen.add(startId);
    while (stack.length) {
      const id = stack.pop();
      for (const nxt of adj.get(id) ?? []) {
        if (!seen.has(nxt)) {
          seen.add(nxt);
          stack.push(nxt);
        }
      }
    }
    return seen;
  }

  const sanitas = peaks.find((p) => p.id === "mount-sanitas");
  const trailComponent = componentOf(trailAdj, sanitas?.nearestTrailNodeId);
  const walkComponent = componentOf(walkAdj, sanitas?.nearestTrailNodeId);
  const connectivity = peaks.map((p) => ({
    name: p.name,
    nearestTrailM: p.nearestTrailM,
    reachableOnTrailsOnly:
      p.nearestTrailNodeId != null && trailComponent.has(p.nearestTrailNodeId),
    reachableWithOsmRoads:
      p.nearestTrailNodeId != null && walkComponent.has(p.nearestTrailNodeId),
    trailComponentSize:
      p.nearestTrailNodeId != null ? componentOf(trailAdj, p.nearestTrailNodeId).size : 0,
  }));

  const sanitasTrail = trails.find((t) => t.name === "Mount Sanitas Trail");
  let startNodeId = sanitas?.nearestTrailNodeId ?? null;
  if (sanitasTrail) {
    let best = null;
    for (const id of sanitasTrail.nodeIds) {
      const node = graphNodes.get(id);
      if (!node) continue;
      if (!best || node.x > best.x) best = node;
    }
    if (best) startNodeId = best.id;
  }

  const map = {
    id: RANGE.id,
    name: RANGE.name,
    attribution: "© OpenStreetMap contributors",
    license: "ODbL",
    source: "OpenStreetMap via Overpass API",
    bbox: {
      south: RANGE.south,
      west: RANGE.west,
      north: RANGE.north,
      east: RANGE.east,
    },
    origin: { lat: originLat, lon: originLon },
    widthM: Math.round(widthM * 10) / 10,
    heightM: Math.round(heightM * 10) / 10,
    peaks,
    trailheads: packedTrailheads,
    startNodeId,
    trails: trails.map((trail) => ({
      id: trail.id,
      name: trail.name,
      highway: trail.highway,
      lengthM: trail.lengthM,
      points: trail.points,
    })),
    roads: roads.map((road) => ({
      id: road.id,
      name: road.name,
      highway: road.highway,
      points: road.points,
    })),
    graph: {
      nodes: [...graphNodes.values()].map((n) => ({
        id: n.id,
        x: Math.round(n.x * 10) / 10,
        y: Math.round(n.y * 10) / 10,
      })),
      ways: [
        ...trails.map((t) => ({ id: t.id, kind: "trail", nodeIds: t.nodeIds })),
        ...roads.map((t) => ({ id: t.id, kind: "road", nodeIds: t.nodeIds })),
      ],
    },
    rivers,
    waters,
    forests,
    reserves,
  };

  const report = {
    fetchedAt: new Date().toISOString(),
    range: RANGE,
    counts: {
      elements: raw.elements?.length ?? 0,
      peaksFound: peaks.length,
      peaksWanted: PEAK_NAMES.length,
      trailWays: trails.length,
      namedTrails: namedTrails.length,
      unnamedTrails: unnamedTrails.length,
      graphNodes: packedTrailNodes.length,
      walkGraphNodes: graphNodes.size,
      rivers: rivers.length,
      waters: waters.length,
      forests: forests.length,
      reserves: reserves.length,
      trailheads: packedTrailheads.length,
      roadWays: roads.length,
    },
    peaks: peakReport,
    trailheads: packedTrailheads.map((t) => ({
      name: t.name,
      nearestTrailM: t.nearestTrailM,
    })),
    namedTrailSample: [...new Set(namedTrails.map((t) => t.name))].sort(),
    connectivity,
    notes: [
      "Mount Sanitas trails do not share OSM nodes with the Flagstaff / Green / Bear / South Boulder Peak trail network.",
      "Walk routing uses OSM roads as real connectors. No straight-line trails were added.",
      "Flagstaff Mountain sits about 26 m from the nearest mapped path; the peak marker stays on the OSM summit node.",
      "No OSM node named Mount Sanitas Trailhead was in the extract; start uses the eastern end of Mount Sanitas Trail.",
    ],
  };

  await writeFile(
    path.join(OUT_DIR, `${RANGE.id}.json`),
    JSON.stringify(map),
  );
  await writeFile(
    path.join(RAW_DIR, `${RANGE.id}-report.json`),
    JSON.stringify(report, null, 2),
  );

  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
