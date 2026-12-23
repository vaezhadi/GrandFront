import type {
  Region,
  Scenario,
  ScenarioCountry,
} from "@openfront/engine-api/regions/RegionSchemas";
import type { RegionGrid } from "./RegionGrid";

/**
 * A mod's regions, the scenario played on them and the tile lookup, joined up
 * for fast access. Regions are numbered as in the grid: 1 is the first entry
 * of `regions.json`, 0 is no region. Countries are numbered the same way, in
 * the scenario's order, with 0 for no owner.
 */
export class RegionWorld {
  private readonly numberById = new Map<string, number>();
  private readonly countryByCode = new Map<string, number>();
  /** Owner of each region number; the engine changes it as regions fall. */
  readonly owners: Uint16Array;

  constructor(
    readonly regions: readonly Region[],
    readonly scenario: Scenario,
    readonly grid: RegionGrid,
  ) {
    const problems = worldProblems(regions, scenario, grid);
    if (problems.length > 0) {
      throw new Error(`invalid world:\n${problems.slice(0, 20).join("\n")}`);
    }
    regions.forEach((region, i) => this.numberById.set(region.id, i + 1));
    this.owners = new Uint16Array(regions.length + 1);
    scenario.countries.forEach((country, i) => {
      this.countryByCode.set(country.code, i + 1);
      for (const id of country.ownedRegionIds) {
        this.owners[this.regionNumber(id)] = i + 1;
      }
    });
  }

  region(number: number): Region | null {
    return this.regions[number - 1] ?? null;
  }

  /** The region's number, or 0 if there is no such region. */
  regionNumber(id: string): number {
    return this.numberById.get(id) ?? 0;
  }

  country(number: number): ScenarioCountry | null {
    return this.scenario.countries[number - 1] ?? null;
  }

  countryWithCode(code: string): ScenarioCountry | null {
    return this.country(this.countryByCode.get(code) ?? 0);
  }

  ownerOf(regionNumber: number): ScenarioCountry | null {
    return this.country(this.owners[regionNumber] ?? 0);
  }

  /** Number of the region at a tile; 0 off the map or outside every region. */
  regionAt(x: number, y: number): number {
    const { width, height, cells } = this.grid;
    const tileX = Math.floor(x);
    const tileY = Math.floor(y);
    if (tileX < 0 || tileY < 0 || tileX >= width || tileY >= height) return 0;
    return cells[tileY * width + tileX];
  }
}

/**
 * Everything wrong with a set of mod files, in words a modder can act on; none
 * if they fit together. Schemas check each file's shape, this checks what the
 * files say about each other.
 */
export function worldProblems(
  regions: readonly Region[],
  scenario: Scenario,
  grid?: RegionGrid,
): string[] {
  const problems: string[] = [];
  const byId = new Map<string, Region>();
  for (const region of regions) {
    if (byId.has(region.id)) problems.push(`region ${region.id}: listed twice`);
    byId.set(region.id, region);
  }
  for (const region of regions) {
    for (const [kind, links] of [
      ["neighbor", region.neighbors],
      ["sea crossing", region.seaCrossings],
    ] as const) {
      if (new Set(links).size !== links.length) {
        problems.push(`region ${region.id}: repeats a ${kind}`);
      }
      for (const id of links) {
        const other = byId.get(id);
        if (id === region.id) {
          problems.push(`region ${region.id}: is its own ${kind}`);
        } else if (other === undefined) {
          problems.push(`region ${region.id}: unknown ${kind} ${id}`);
        } else {
          const back =
            kind === "neighbor" ? other.neighbors : other.seaCrossings;
          if (!back.includes(region.id)) {
            problems.push(`region ${region.id}: ${kind} ${id} is one-way`);
          }
        }
      }
    }
  }
  problems.push(...unreachableRegions(regions, byId));

  const ownerOf = new Map<string, string>();
  const codes = new Set(scenario.countries.map((country) => country.code));
  if (codes.size !== scenario.countries.length) {
    problems.push("scenario: two countries share a code");
  }
  for (const country of scenario.countries) {
    for (const id of country.ownedRegionIds) {
      const owner = ownerOf.get(id);
      if (!byId.has(id)) {
        problems.push(`country ${country.code}: owns unknown region ${id}`);
      } else if (owner !== undefined) {
        problems.push(`region ${id}: owned by ${owner} and ${country.code}`);
      }
      ownerOf.set(id, country.code);
    }
    if (!country.ownedRegionIds.includes(country.capitalRegionId)) {
      problems.push(
        `country ${country.code}: doesn't own its capital ${country.capitalRegionId}`,
      );
    }
    for (const deployment of country.divisions) {
      const where = `country ${country.code}: deploys ${deployment.template}s`;
      if (!byId.has(deployment.regionId)) {
        problems.push(`${where} into unknown region ${deployment.regionId}`);
      } else if (!country.ownedRegionIds.includes(deployment.regionId)) {
        problems.push(
          `${where} outside its own regions, in ${deployment.regionId}`,
        );
      }
    }
    if (
      country.overlord !== undefined &&
      (!codes.has(country.overlord) || country.overlord === country.code)
    ) {
      problems.push(
        `country ${country.code}: bad overlord ${country.overlord}`,
      );
    }
  }
  for (const region of regions) {
    if (!ownerOf.has(region.id)) {
      problems.push(`region ${region.id}: has no owner in ${scenario.id}`);
    }
  }

  if (grid !== undefined) problems.push(...gridProblems(regions, grid));
  return problems;
}

/** Regions that can't be reached from the first one by land or sea links. */
function unreachableRegions(
  regions: readonly Region[],
  byId: ReadonlyMap<string, Region>,
): string[] {
  if (regions.length === 0) return [];
  const reached = new Set([regions[0].id]);
  const queue = [regions[0]];
  for (let region = queue.pop(); region !== undefined; region = queue.pop()) {
    for (const id of [...region.neighbors, ...region.seaCrossings]) {
      const next = byId.get(id);
      if (next === undefined || reached.has(id)) continue;
      reached.add(id);
      queue.push(next);
    }
  }
  return regions
    .filter((region) => !reached.has(region.id))
    .map((region) => `region ${region.id}: cut off from ${regions[0].id}`);
}

function gridProblems(regions: readonly Region[], grid: RegionGrid): string[] {
  if (grid.regionCount !== regions.length) {
    return [
      `region grid: has ${grid.regionCount} regions, regions.json has ${regions.length}`,
    ];
  }
  const problems: string[] = [];
  const present = new Uint8Array(regions.length + 1);
  for (const cell of grid.cells) present[cell] = 1;
  regions.forEach((region, i) => {
    if (present[i + 1] === 0) {
      problems.push(`region ${region.id}: has no tiles in the grid`);
      return;
    }
    const { x, y } = region.centroid;
    if (
      x >= grid.width ||
      y >= grid.height ||
      grid.cells[y * grid.width + x] !== i + 1
    ) {
      problems.push(`region ${region.id}: centroid ${x},${y} is outside it`);
    }
  });
  return problems;
}
