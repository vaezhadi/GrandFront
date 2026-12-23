// Which regions touch, and which are linked over the sea.
import { type MapTerrain } from "./files";
import { type NamedCrossing } from "./seeds";

/** Water this many tiles across, about 100 km, is a strait. */
const MAX_STRAIT_TILES = 10;
/** Regions this few land borders apart don't need a strait as well. */
const MIN_DETOUR = 3;

export interface RegionLinks {
  /** By region number, as in the grid; index 0 is unused. */
  neighbors: Set<number>[];
  seaCrossings: Set<number>[];
}

/** A stretch of sea between two regions, `a` < `b`. */
interface SeaLane {
  a: number;
  b: number;
  tiles: number;
}

export function linkRegions(
  terrain: MapTerrain,
  regions: Uint16Array,
  ids: readonly string[],
  named: readonly NamedCrossing[],
): RegionLinks {
  const neighbors = touchingRegions(terrain, regions, ids.length);
  const seaCrossings = ids.map(() => new Set<number>());
  seaCrossings.push(new Set());
  const cross = (a: number, b: number) => {
    seaCrossings[a].add(b);
    seaCrossings[b].add(a);
  };

  const numberOf = new Map(ids.map((id, i) => [id, i + 1]));
  for (const { name, links } of named) {
    for (const link of links) {
      const [a, b] = link.map((id) => {
        const number = numberOf.get(id);
        if (number === undefined) throw new Error(`${name}: no region ${id}`);
        return number;
      });
      if (seaCrossings[a].has(b)) {
        throw new Error(`${name}: ${link.join("-")} is listed twice`);
      }
      cross(a, b);
      neighbors[a].delete(b);
      neighbors[b].delete(a);
    }
  }

  const lanes = seaLanes(terrain, regions);
  for (const { a, b, tiles } of lanes) {
    if (tiles > MAX_STRAIT_TILES || seaCrossings[a].has(b)) continue;
    if (stepsApart(neighbors, a, b, MIN_DETOUR) < MIN_DETOUR) continue;
    cross(a, b);
  }

  // Whatever is still cut off gets the shortest lanes that connect it.
  const group = ids.map((_, i) => i + 1);
  group.unshift(0);
  const find = (region: number): number => {
    while (group[region] !== region) region = group[region];
    return region;
  };
  ids.forEach((_, i) => {
    for (const b of [...neighbors[i + 1], ...seaCrossings[i + 1]]) {
      group[find(b)] = find(i + 1);
    }
  });
  for (const { a, b } of lanes) {
    if (find(a) === find(b)) continue;
    cross(a, b);
    group[find(b)] = find(a);
  }
  return { neighbors, seaCrossings };
}

function touchingRegions(
  { width }: MapTerrain,
  regions: Uint16Array,
  count: number,
): Set<number>[] {
  const touching = Array.from({ length: count + 1 }, () => new Set<number>());
  const touch = (a: number, b: number) => {
    if (a === b || a === 0 || b === 0) return;
    touching[a].add(b);
    touching[b].add(a);
  };
  for (let i = 0; i < regions.length; i++) {
    if (i % width !== width - 1) touch(regions[i], regions[i + 1]);
    if (i + width < regions.length) touch(regions[i], regions[i + width]);
  }
  return touching;
}

/** Land borders to cross from `a` to `b`, or `limit` if at least that many. */
function stepsApart(
  neighbors: readonly Set<number>[],
  a: number,
  b: number,
  limit: number,
): number {
  let edge = new Set([a]);
  const seen = new Set(edge);
  for (let steps = 1; steps < limit; steps++) {
    const next = new Set<number>();
    for (const region of edge) {
      for (const other of neighbors[region]) {
        if (other === b) return steps;
        if (!seen.has(other)) next.add(other);
        seen.add(other);
      }
    }
    edge = next;
  }
  return limit;
}

/**
 * The shortest way over the sea between any two regions whose waters meet,
 * shortest first. The sea is shared out by which region's coast is closest.
 */
function seaLanes(
  { width, bytes }: MapTerrain,
  regions: Uint16Array,
): SeaLane[] {
  const water = (tile: number) => (bytes[tile] & 0x80) === 0;
  const closest = Uint16Array.from(regions);
  const distance = new Uint16Array(regions.length);
  let edge: number[] = [];
  for (let i = 0; i < regions.length; i++) if (regions[i] !== 0) edge.push(i);
  const around = (tile: number) => {
    const x = tile % width;
    return [
      x > 0 ? tile - 1 : -1,
      x < width - 1 ? tile + 1 : -1,
      tile - width,
      tile + width < regions.length ? tile + width : -1,
    ];
  };
  while (edge.length > 0) {
    const next: number[] = [];
    for (const tile of edge) {
      for (const other of around(tile)) {
        if (other < 0 || closest[other] !== 0 || !water(other)) continue;
        closest[other] = closest[tile];
        distance[other] = distance[tile] + 1;
        next.push(other);
      }
    }
    edge = next;
  }

  const shortest = new Map<number, number>();
  const meet = (i: number, j: number) => {
    const [a, b] = [closest[i], closest[j]].sort((p, q) => p - q);
    if (a === b || a === 0) return;
    const tiles = distance[i] + distance[j];
    if (tiles === 0) return; // They touch on land.
    const key = a * 65536 + b;
    if (tiles < (shortest.get(key) ?? Infinity)) shortest.set(key, tiles);
  };
  for (let i = 0; i < closest.length; i++) {
    if (i % width !== width - 1) meet(i, i + 1);
    if (i + width < closest.length) meet(i, i + width);
  }
  return [...shortest]
    .map(([key, tiles]) => ({
      a: Math.floor(key / 65536),
      b: key % 65536,
      tiles,
    }))
    .sort((p, q) => p.tiles - q.tiles || p.a - q.a || p.b - q.b);
}
