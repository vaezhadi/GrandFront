/**
 * A scenario's starting position, as the client hands it to the engine.
 *
 * The engine has no country or region data of its own (a mod supplies it), so
 * a scenario start is data like a map's nation manifest: the tiles each
 * country owns at tick 0, where its capital is, and what it starts with. The
 * engine paints the ownership onto its own pixel map, so from the first tick
 * on territory is whatever the pixel engine says it is — the scenario is read
 * once, at the start, and never again.
 */

import type { CombatRules, DivisionTemplate } from "../regions/RegionSchemas";
import type { TileRef } from "./GameMap";

/** One country's start: the scenario's fields the engine acts on. */
export interface ScenarioNationStart {
  /** The scenario's country code, e.g. "GER", for logs and the HUD. */
  code: string;
  /** Display name, e.g. "Germany". */
  name: string;
  /** The capital's tile: the spawn tile and the first city. */
  capital: { x: number; y: number };
  /**
   * Cities the country starts with, as tile and level. The capital is one of
   * them (the first); a start may also leave the country with none.
   */
  cities: { x: number; y: number; level: number }[];
  /** Troops at tick 0. */
  troops: number;
  /**
   * The army it starts with, as division groups: how many divisions of which
   * template, standing on which tile. The mod deploys them by region; the
   * client turns each region into a tile of its own before handing them over.
   */
  divisions: { template: string; count: number; tile: TileRef }[];
}

/**
 * The owner of every tile of the map at tick 0: a country number per tile,
 * 0 where no country owns the tile. Tile order is row-major, as a map's
 * terrain is.
 */
export interface ScenarioTiles {
  width: number;
  height: number;
  /** 1-based index into `nations`, or 0 for unowned. */
  owners: Uint16Array;
}

/**
 * How the scenario's divisions fight: the mod's templates, and the constants
 * that turn templates, ground and fatigue into a battle. The engine reads
 * them from here and never from a file of its own.
 */
export interface ScenarioDivisionRules {
  templates: DivisionTemplate[];
  rules: CombatRules;
}

export interface ScenarioStart {
  /** Index in `nations` of the country the player commands. */
  playAs: number;
  /** Every country of the scenario, in the order the tiles refer to them. */
  nations: ScenarioNationStart[];
  tiles: ScenarioTiles;
  /** Absent in a scenario without divisions: the game then has none. */
  divisionRules?: ScenarioDivisionRules;
}
