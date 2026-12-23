// Partitions a map's playable land into regions: every seed spreads over its
// own territory, all at once, until they meet. Deterministic for a given map,
// set of seeds and random seed.
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import { type MapTerrain, isLand } from "./files";

export interface RegionSeed {
  /** For error messages. */
  name: string;
  /** Value of the seed's territory in the territory grid. */
  territory: number;
  x: number;
  y: number;
}

/** Land too small for a region of its own that another territory got. */
export interface Exclave {
  territory: number;
  tiles: number;
  region: number;
}

/** Water this narrow is a river: land goes on across it. */
const RIVER_WIDTH = 2;
/** Shorter stretches of narrow water are notches in the coast. */
const MIN_RIVER_TILES = 6;
/** Lakes up to this size belong to the regions around them. */
const MAX_POND_TILES = 80;

/** How far a seed may be off its territory's land (coasts are coarse). */
const MAX_SEED_MISS = 80;
/** Land this close to its territory over water, 350 km, is no exclave. */
const MAX_FERRY_TILES = 40;
/** Land cut off from its territory by others that is left to them. */
const MAX_EXCLAVE_TILES = 100;

// Growing one tile costs its difficulty times 10, or 14 diagonally. Rivers and
// mountains slow regions down, so their borders tend to end up there.
const PLAINS = 1;
const HIGHLAND = 1.2;
const MOUNTAIN = 1.7;
const RIVER = 4;
/** Difficulty varies by up to this much with the noise, for uneven borders. */
const NOISE = 0.8;
const NOISE_SCALES = [31, 11, 5];

const SMOOTHING_PASSES = 3;

/**
 * Returns the region of every tile: the index of its seed plus one, or 0 for
 * the open sea and land without a territory.
 */
export function growRegions(
  terrain: MapTerrain,
  territories: Uint16Array,
  seeds: readonly RegionSeed[],
  randomSeed: number,
): { regions: Uint16Array; exclaves: Exclave[] } {
  const grower = new Grower(terrain, territories, seeds, randomSeed);
  grower.grow();
  for (let i = 0; i < SMOOTHING_PASSES; i++) grower.smooth();
  grower.reattachFragments();
  const exclaves = grower.claimLeftovers();
  return { regions: grower.regions, exclaves };
}

interface TileGroup {
  value: number;
  /** The first of the tiles in reading order. */
  first: number;
  tiles: number[];
}

class Grower {
  readonly regions: Uint16Array;
  private readonly width: number;
  private readonly height: number;
  private readonly size: number;
  /** Territory of the land, and of the rivers and ponds in it. */
  private readonly territory: Uint16Array;
  private readonly seedTiles: number[];

  constructor(
    private readonly terrain: MapTerrain,
    territories: Uint16Array,
    private readonly seeds: readonly RegionSeed[],
    private readonly randomSeed: number,
  ) {
    this.width = terrain.width;
    this.height = terrain.height;
    this.size = terrain.bytes.length;
    this.regions = new Uint16Array(this.size);
    this.territory = Uint16Array.from(territories);
    this.spreadOver(this.territory, inlandWater(terrain));
    this.seedTiles = seeds.map((seed) => this.seedTile(seed, territories));
  }

  /** The tile of the seed's territory closest to where it was put. */
  private seedTile(seed: RegionSeed, territories: Uint16Array): number {
    let best = -1;
    let bestDistance = MAX_SEED_MISS ** 2 + 1;
    for (let dy = -MAX_SEED_MISS; dy <= MAX_SEED_MISS; dy++) {
      for (let dx = -MAX_SEED_MISS; dx <= MAX_SEED_MISS; dx++) {
        const x = Math.round(seed.x) + dx;
        const y = Math.round(seed.y) + dy;
        if (x < 0 || y < 0 || x >= this.width || y >= this.height) continue;
        const distance = dx * dx + dy * dy;
        const tile = y * this.width + x;
        if (distance < bestDistance && territories[tile] === seed.territory) {
          best = tile;
          bestDistance = distance;
        }
      }
    }
    if (best === -1) {
      throw new Error(`${seed.name}: no land of its territory near its seed`);
    }
    return best;
  }

  /** Dijkstra from every seed at once, with a bucket per distance. */
  grow(): void {
    const difficulty = this.difficulty();
    const buckets: number[][] = Array.from({ length: 256 }, () => []);
    const distance = new Uint32Array(this.size).fill(0xffffffff);
    let queued = 0;
    this.seedTiles.forEach((tile, i) => {
      if (distance[tile] === 0) {
        throw new Error(`${this.seeds[i].name}: another seed is on its tile`);
      }
      distance[tile] = 0;
      this.regions[tile] = i + 1;
      buckets[0].push(tile);
      queued++;
    });
    for (let now = 0; queued > 0; now++) {
      const bucket = buckets[now & 255];
      for (const tile of bucket) {
        queued--;
        if (distance[tile] !== now) continue; // reached sooner since
        this.forEachStep(tile, (next, diagonal) => {
          const cost = Math.round((diagonal ? 14 : 10) * difficulty[next]);
          const at = now + Math.min(255, Math.max(1, cost));
          if (at >= distance[next]) return;
          distance[next] = at;
          this.regions[next] = this.regions[tile];
          buckets[at & 255].push(next);
          queued++;
        });
      }
      bucket.length = 0;
    }
  }

  private difficulty(): Float32Array {
    const { bytes } = this.terrain;
    const noise = valueNoise(this.width, this.height, this.randomSeed);
    const difficulty = new Float32Array(this.size);
    for (let i = 0; i < this.size; i++) {
      if (this.territory[i] === 0) continue;
      const magnitude = bytes[i] & 0x1f;
      const base = !isLand(bytes[i])
        ? RIVER
        : magnitude < 10
          ? PLAINS
          : magnitude < 20
            ? HIGHLAND
            : MOUNTAIN;
      difficulty[i] = base * (1 + NOISE * noise[i]);
    }
    return difficulty;
  }

  /**
   * The steps a region can take from a tile, within its territory. A diagonal
   * one needs a tile beside it, so no region hangs together by a corner.
   */
  private forEachStep(
    tile: number,
    visit: (next: number, diagonal: boolean) => void,
  ): void {
    const { width, height, territory } = this;
    const own = territory[tile];
    const x = tile % width;
    const y = (tile - x) / width;
    const west = x > 0 && territory[tile - 1] === own;
    const east = x < width - 1 && territory[tile + 1] === own;
    if (west) visit(tile - 1, false);
    if (east) visit(tile + 1, false);
    for (const [inside, row] of [
      [y > 0, tile - width],
      [y < height - 1, tile + width],
    ] as const) {
      if (!inside) continue;
      const straight = territory[row] === own;
      if (straight) visit(row, false);
      if (x > 0 && territory[row - 1] === own && (straight || west)) {
        visit(row - 1, true);
      }
      if (x < width - 1 && territory[row + 1] === own && (straight || east)) {
        visit(row + 1, true);
      }
    }
  }

  /** Gives each tile to the region of its territory most of its 5x5 has. */
  smooth(): void {
    const { width, height, territory } = this;
    const before = Uint16Array.from(this.regions);
    const votes = new Map<number, number>();
    for (let y = 2; y < height - 2; y++) {
      for (let x = 2; x < width - 2; x++) {
        const tile = y * width + x;
        const own = before[tile];
        if (own === 0) continue;
        if (
          before[tile - 1] === own &&
          before[tile + 1] === own &&
          before[tile - width] === own &&
          before[tile + width] === own
        ) {
          continue;
        }
        votes.clear();
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const other = tile + dy * width + dx;
            const region = before[other];
            if (region !== 0 && territory[other] === territory[tile]) {
              votes.set(region, (votes.get(region) ?? 0) + 1);
            }
          }
        }
        let best = own;
        for (const [region, count] of votes) {
          if (count > (votes.get(best) ?? 0)) best = region;
        }
        this.regions[tile] = best;
      }
    }
  }

  /** Bits smoothing cut off their region join the one around them. */
  reattachFragments(): void {
    this.seedTiles.forEach((tile, i) => (this.regions[tile] = i + 1));
    const home = new Set<number>();
    const parts = this.components((tile) => this.regions[tile]);
    for (const part of parts) {
      if (part.tiles.some((tile) => this.seedTiles[part.value - 1] === tile)) {
        home.add(part.first);
      }
    }
    for (const part of parts) {
      if (home.has(part.first)) continue;
      const territory = this.territory[part.first];
      const region = this.longestBorder(
        part.tiles,
        (tile) => this.territory[tile] === territory,
      );
      if (region === 0) {
        throw new Error(`${this.seeds[part.value - 1].name}: is in two pieces`);
      }
      for (const tile of part.tiles) this.regions[tile] = region;
    }
  }

  /**
   * Land no seed could reach. Islands, and land the map's water cuts off, go
   * to the closest region of their territory; patches inside another territory
   * go to that one. The first rule that places anything is applied to all of
   * the land before the next is tried, so chains of islands link up.
   */
  claimLeftovers(): Exclave[] {
    const exclaves: Exclave[] = [];
    let leftovers = this.components((tile) =>
      this.regions[tile] === 0 ? this.territory[tile] : 0,
    );
    const rules: ((land: TileGroup, regions: Uint16Array) => number)[] = [
      ({ tiles, value }, regions) =>
        this.closestRegion(tiles, value, regions, MAX_FERRY_TILES),
      ({ tiles }, regions) => this.longestBorder(tiles, () => true, regions),
      ({ tiles, value }, regions) =>
        this.closestRegion(tiles, value, regions, Infinity),
    ];
    while (leftovers.length > 0) {
      // Looked up in what earlier rounds placed, so the order doesn't matter.
      const reached = Uint16Array.from(this.regions);
      const left = leftovers.length;
      for (const rule of rules) {
        leftovers = leftovers.filter((land) => {
          const region = rule(land, reached);
          if (region === 0) return true;
          const { value: territory, tiles } = land;
          if (this.territoryOf(region) !== territory) {
            if (tiles.length > MAX_EXCLAVE_TILES) this.missingSeed(land);
            exclaves.push({ territory, tiles: tiles.length, region });
          }
          for (const tile of tiles) this.regions[tile] = region;
          return false;
        });
        if (leftovers.length < left) break;
      }
      if (leftovers.length === left) this.missingSeed(leftovers[0]);
    }
    return exclaves;
  }

  private missingSeed({ first, tiles, value }: TileGroup): never {
    const x = first % this.width;
    const y = Math.floor(first / this.width);
    throw new Error(
      `${tiles.length} tiles of territory ${value} at ${x},${y} have no region: add a seed`,
    );
  }

  private territoryOf(region: number): number {
    return this.seeds[region - 1].territory;
  }

  /** The region most of the tiles' edges are shared with, or 0. */
  private longestBorder(
    tiles: readonly number[],
    counts: (tile: number) => boolean,
    regions = this.regions,
  ): number {
    const inside = new Set(tiles);
    const shared = new Map<number, number>();
    for (const tile of tiles) {
      for (const other of this.sides(tile)) {
        if (inside.has(other) || regions[other] === 0 || !counts(other)) {
          continue;
        }
        shared.set(regions[other], (shared.get(regions[other]) ?? 0) + 1);
      }
    }
    let best = 0;
    for (const [region, edges] of shared) {
      const most = shared.get(best) ?? 0;
      if (edges > most || (edges === most && region < best)) best = region;
    }
    return best;
  }

  /**
   * The territory's region the fewest steps away over water, or 0 if none is
   * within reach.
   */
  private closestRegion(
    from: readonly number[],
    territory: number,
    regions: Uint16Array,
    reach: number,
  ): number {
    const seen = new Set(from);
    let edge = [...from];
    for (let steps = 1; edge.length > 0 && steps <= reach; steps++) {
      const next: number[] = [];
      for (const tile of edge) {
        for (const other of this.sides(tile)) {
          if (seen.has(other)) continue;
          seen.add(other);
          const region = regions[other];
          if (region !== 0 && this.territoryOf(region) === territory) {
            return region;
          }
          if (!isLand(this.terrain.bytes[other])) next.push(other);
        }
      }
      edge = next;
    }
    return 0;
  }

  private sides(tile: number): number[] {
    const { width, size } = this;
    const x = tile % width;
    const sides: number[] = [];
    if (x > 0) sides.push(tile - 1);
    if (x < width - 1) sides.push(tile + 1);
    if (tile >= width) sides.push(tile - width);
    if (tile < size - width) sides.push(tile + width);
    return sides;
  }

  /** Connected groups of tiles with the same value, leaving out 0. */
  private components(valueOf: (tile: number) => number): TileGroup[] {
    const seen = new Uint8Array(this.size);
    const groups: TileGroup[] = [];
    for (let start = 0; start < this.size; start++) {
      const value = valueOf(start);
      if (value === 0 || seen[start] === 1) continue;
      const tiles = [start];
      seen[start] = 1;
      for (let i = 0; i < tiles.length; i++) {
        for (const other of this.sides(tiles[i])) {
          if (seen[other] === 1 || valueOf(other) !== value) continue;
          seen[other] = 1;
          tiles.push(other);
        }
      }
      groups.push({ value, first: start, tiles });
    }
    return groups;
  }

  /** Copies values onto neighboring tiles of the mask until it is full. */
  private spreadOver(values: Uint16Array, mask: Uint8Array): void {
    let edge: number[] = [];
    for (let i = 0; i < this.size; i++) if (values[i] !== 0) edge.push(i);
    while (edge.length > 0) {
      const next: number[] = [];
      for (const tile of edge) {
        for (const other of this.sides(tile)) {
          if (mask[other] === 0 || values[other] !== 0) continue;
          values[other] = values[tile];
          next.push(other);
        }
      }
      edge = next;
    }
  }
}

/** Rivers and ponds: 1 for water that belongs to the land around it. */
export function inlandWater(terrain: MapTerrain): Uint8Array {
  const { width, height, bytes } = terrain;
  const water = Uint8Array.from(bytes, (byte) => (isLand(byte) ? 0 : 1));

  // Open water is whatever a square wider than a river fits into.
  const span = RIVER_WIDTH + 1;
  const open = new Uint8Array(water.length);
  for (let y = 0; y + span <= height; y++) {
    for (let x = 0; x + span <= width; x++) {
      const corner = y * width + x;
      let fits = true;
      for (let i = 0; fits && i < span * span; i++) {
        const tile = corner + Math.floor(i / span) * width + (i % span);
        fits = water[tile] === 1;
      }
      if (!fits) continue;
      for (let dy = 0; dy < span; dy++) {
        open.fill(1, corner + dy * width, corner + dy * width + span);
      }
    }
  }

  const inland = new Uint8Array(water.length);
  const seen = new Uint8Array(water.length);
  for (let start = 0; start < water.length; start++) {
    if (water[start] === 0 || seen[start] === 1) continue;
    const group = [start];
    seen[start] = 1;
    for (let i = 0; i < group.length; i++) {
      const tile = group[i];
      const x = tile % width;
      for (const [other, ok] of [
        [tile - 1, x > 0],
        [tile + 1, x < width - 1],
        [tile - width, tile >= width],
        [tile + width, tile < water.length - width],
      ] as const) {
        if (!ok || water[other] === 0 || seen[other] === 1) continue;
        if (open[other] !== open[start]) continue;
        seen[other] = 1;
        group.push(other);
      }
    }
    const belongs =
      open[start] === 1
        ? group.length <= MAX_POND_TILES
        : group.length >= MIN_RIVER_TILES;
    if (belongs) for (const tile of group) inland[tile] = 1;
  }
  return inland;
}

/** Smooth random values from -1 to 1, a mix of fine and coarse. */
function valueNoise(width: number, height: number, seed: number): Float32Array {
  const random = new PseudoRandom(seed);
  const noise = new Float32Array(width * height);
  for (const scale of NOISE_SCALES) {
    const columns = Math.ceil(width / scale) + 2;
    const rows = Math.ceil(height / scale) + 2;
    const lattice = Float32Array.from({ length: columns * rows }, () =>
      random.next(),
    );
    const ease = (t: number) => t * t * (3 - 2 * t);
    for (let y = 0; y < height; y++) {
      const row = Math.floor(y / scale);
      const ty = ease(y / scale - row);
      for (let x = 0; x < width; x++) {
        const column = Math.floor(x / scale);
        const tx = ease(x / scale - column);
        const at = row * columns + column;
        const top = lattice[at] * (1 - tx) + lattice[at + 1] * tx;
        const bottom =
          lattice[at + columns] * (1 - tx) + lattice[at + columns + 1] * tx;
        noise[y * width + x] += top * (1 - ty) + bottom * ty;
      }
    }
  }
  // Sums of noise crowd around the middle; stretch them over the whole range.
  for (let i = 0; i < noise.length; i++) {
    const middling = (2 * noise[i]) / NOISE_SCALES.length - 1;
    noise[i] = Math.max(-1, Math.min(1, 2 * middling));
  }
  return noise;
}
