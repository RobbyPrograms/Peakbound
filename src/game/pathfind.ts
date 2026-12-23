import type { WalkGraph } from "./graph";

class MinHeap {
  private ids: number[] = [];
  private scores: number[] = [];

  get size() {
    return this.ids.length;
  }

  push(id: number, score: number) {
    this.ids.push(id);
    this.scores.push(score);
    this.bubbleUp(this.ids.length - 1);
  }

  pop(): number {
    const id = this.ids[0];
    const lastId = this.ids.pop()!;
    const lastScore = this.scores.pop()!;
    if (this.ids.length) {
      this.ids[0] = lastId;
      this.scores[0] = lastScore;
      this.sink(0);
    }
    return id;
  }

  private bubbleUp(i: number) {
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.scores[p] <= this.scores[i]) break;
      this.swap(i, p);
      i = p;
    }
  }

  private sink(i: number) {
    for (;;) {
      const l = i * 2 + 1;
      const r = l + 1;
      let s = i;
      if (l < this.ids.length && this.scores[l] < this.scores[s]) s = l;
      if (r < this.ids.length && this.scores[r] < this.scores[s]) s = r;
      if (s === i) break;
      this.swap(i, s);
      i = s;
    }
  }

  private swap(a: number, b: number) {
    [this.ids[a], this.ids[b]] = [this.ids[b], this.ids[a]];
    [this.scores[a], this.scores[b]] = [this.scores[b], this.scores[a]];
  }
}

export function findPath(graph: WalkGraph, start: number, goal: number): number[] | null {
  if (start === goal) return [start];
  const came = new Int32Array(graph.count).fill(-1);
  const gScore = new Float32Array(graph.count).fill(Infinity);
  const closed = new Uint8Array(graph.count);
  gScore[start] = 0;
  const open = new MinHeap();
  const h = (i: number) => graph.dist(i, goal);
  open.push(start, h(start));

  while (open.size) {
    const current = open.pop();
    if (closed[current]) continue;
    closed[current] = 1;
    if (current === goal) {
      const path = [current];
      let c = current;
      while (c !== start) {
        c = came[c];
        path.push(c);
      }
      path.reverse();
      return path;
    }
    for (const next of graph.adj[current]) {
      if (closed[next]) continue;
      const tentative = gScore[current] + graph.dist(current, next);
      if (tentative < gScore[next]) {
        came[next] = current;
        gScore[next] = tentative;
        open.push(next, tentative + h(next));
      }
    }
  }
  return null;
}

export function pathLength(graph: WalkGraph, path: number[]): number {
  let len = 0;
  for (let i = 1; i < path.length; i++) len += graph.dist(path[i - 1], path[i]);
  return len;
}
