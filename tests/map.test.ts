import { describe, expect, it } from "vitest";
import map from "../src/data/boulder-foothills.json";
import { CONFIG } from "../src/game/config";
import { energyBlocksSend } from "../src/game/energy";
import { createFog, exploredRatio, revealCircle } from "../src/game/fog";
import { buildGraph } from "../src/game/graph";
import { findPath, pathLength } from "../src/game/pathfind";
import type { CompactMap } from "../src/game/types";

const data = map as CompactMap;

describe("Boulder foothills map", () => {
  it("includes the five starting peaks from OSM", () => {
    expect(data.peaks.map((p) => p.name)).toEqual([
      "Mount Sanitas",
      "Flagstaff Mountain",
      "Green Mountain",
      "Bear Peak",
      "South Boulder Peak",
    ]);
    expect(data.attribution).toMatch(/OpenStreetMap/);
  });

  it("keeps Flagstaff on its OSM summit, about 26 m from the nearest path", () => {
    const flag = data.peaks.find((p) => p.id === "flagstaff-mountain");
    expect(flag?.nearestTrailM).toBeGreaterThan(25);
    expect(flag?.nearestTrailM).toBeLessThan(27);
  });

  it("routes from the Sanitas start to every peak on mapped ways", () => {
    const graph = buildGraph(data);
    for (const peak of data.peaks) {
      const path = findPath(graph, data.startIndex, peak.trailIndex);
      expect(path, peak.name).toBeTruthy();
      expect(path!.length).toBeGreaterThan(1);
    }
  });

  it("can reach Mount Sanitas within the first-summit time budget", () => {
    const graph = buildGraph(data);
    const sanitas = data.peaks[0];
    const path = findPath(graph, data.startIndex, sanitas.trailIndex)!;
    const seconds = pathLength(graph, path) / CONFIG.walk.metersPerSecond;
    expect(seconds).toBeLessThan(CONFIG.balance.firstSummitSeconds);
  });
});

describe("fog and energy", () => {
  it("clears fog around a scout pulse", () => {
    const fog = createFog(400, 400);
    expect(exploredRatio(fog)).toBe(0);
    revealCircle(fog, 200, 200, 80);
    expect(fog.target.some((v) => v > 0)).toBe(true);
  });

  it("never lets energy block play in the first 10 minutes", () => {
    expect(energyBlocksSend(0, 0)).toBe(false);
    expect(energyBlocksSend(CONFIG.energy.unblockedMs - 1, 0)).toBe(false);
    expect(energyBlocksSend(CONFIG.energy.unblockedMs, 0)).toBe(true);
  });
});
