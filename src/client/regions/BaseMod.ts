/**
 * The base region mod (`mods/base/`) as the client reads it.
 *
 * The engine has no country or region data of its own: a mod supplies the
 * regions, the scenario and the tile → region grid, and this module fetches
 * the three files from the public assets, checks them against the schemas and
 * joins them into a RegionWorld plus its WorldClock.
 *
 * Loading is cached and shared: the region overlay, the region panel and the
 * world clock all ask for it, and only the first call fetches.
 */

import {
  type DivisionTemplate,
  type DivisionsFile,
  DivisionsFileSchema,
  type Region,
  RegionsFileSchema,
  type Scenario,
  ScenarioSchema,
} from "@openfront/engine-api/regions/RegionSchemas";
import {
  decodeRegionGrid,
  type RegionGrid,
} from "@openfront/engine-lib/regions/RegionGrid";
import { RegionWorld } from "@openfront/engine-lib/regions/RegionWorld";
import { WorldClock } from "@openfront/engine-lib/regions/WorldClock";
import { assetUrl } from "@openfront/shared/AssetUrls";

/** Folder name under `mods/` of the mod the client plays. */
export const BASE_MOD_ID = "base";

export interface BaseMod {
  id: string;
  /** Display name of the scenario, e.g. "The World, 1936". */
  name: string;
  regions: readonly Region[];
  scenario: Scenario;
  grid: RegionGrid;
  /** The templates and combat rules the scenario's divisions use. */
  divisions: DivisionsFile;
  templates: readonly DivisionTemplate[];
  /** Regions, scenario and grid joined up; also holds the mutable owners. */
  world: RegionWorld;
  /** Game time, advanced by the caller as ticks pass. */
  clock: WorldClock;
}

let loadPromise: Promise<BaseMod> | null = null;
let loaded: BaseMod | null = null;
const listeners = new Set<(mod: BaseMod) => void>();

/** The mod if it has finished loading, else null. */
export function getBaseMod(): BaseMod | null {
  return loaded;
}

/**
 * Load the base mod. The first call fetches; every later call gets the same
 * promise. Rejections are not cached, so a retry re-fetches.
 */
export function loadBaseMod(): Promise<BaseMod> {
  loadPromise ??= fetchBaseMod().then(
    (mod) => {
      loaded = mod;
      for (const listener of listeners) {
        try {
          listener(mod);
        } catch (err) {
          console.error("[regions] base mod listener failed", err);
        }
      }
      return mod;
    },
    (err) => {
      loadPromise = null;
      throw err;
    },
  );
  return loadPromise;
}

/**
 * Call `listener` once the mod is loaded, now if it already is.
 * Returns a function that unsubscribes.
 */
export function onBaseModLoaded(listener: (mod: BaseMod) => void): () => void {
  if (loaded !== null) {
    listener(loaded);
    return () => {};
  }
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Forget the cached mod (tests, or switching mods). */
export function resetBaseMod(): void {
  loadPromise = null;
  loaded = null;
  listeners.clear();
}

async function fetchBaseMod(): Promise<BaseMod> {
  const [regionsJson, scenarioJson, gridBytes, divisionsJson] =
    await Promise.all([
      fetchJson(`mods/${BASE_MOD_ID}/regions.json`),
      fetchJson(`mods/${BASE_MOD_ID}/scenario_1936.json`),
      fetchBytes(`mods/${BASE_MOD_ID}/region-grid.bin`),
      fetchJson(`mods/${BASE_MOD_ID}/divisions.json`),
    ]);

  const regions = RegionsFileSchema.parse(regionsJson);
  const scenario = ScenarioSchema.parse(scenarioJson);
  const grid = decodeRegionGrid(gridBytes);
  const divisions = DivisionsFileSchema.parse(divisionsJson);
  const world = new RegionWorld(regions, scenario, grid);
  const clock = new WorldClock(scenario.startDate, scenario.ticksPerDay);

  return {
    id: BASE_MOD_ID,
    name: scenario.name,
    regions,
    scenario,
    grid,
    divisions,
    templates: divisions.templates,
    world,
    clock,
  };
}

/**
 * A world of this mod at its start, for a game of its own: a RegionWorld's
 * owners change as regions are captured, so every game needs its own rather
 * than the shared `world` above (which the in-game overlay reads).
 */
export function newRegionWorld(mod: BaseMod): RegionWorld {
  return new RegionWorld(mod.regions, mod.scenario, mod.grid);
}

async function fetchJson(path: string): Promise<unknown> {
  const response = await fetch(assetUrl(path));
  if (!response.ok) {
    throw new Error(`${path}: HTTP ${response.status}`);
  }
  return response.json();
}

async function fetchBytes(path: string): Promise<Uint8Array> {
  const response = await fetch(assetUrl(path));
  if (!response.ok) {
    throw new Error(`${path}: HTTP ${response.status}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

/** Whether the grid covers the map the game is playing (region overlay works). */
export function coversMap(
  grid: RegionGrid,
  width: number,
  height: number,
): boolean {
  return grid.width === width && grid.height === height;
}
