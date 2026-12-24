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

/** One country's start: the scenario's fields the engine acts on. */
export interface ScenarioNationStart {
  /** The scenario's country code, e.g. "GER", for logs and the HUD. */
  code: string;
  /** Display name, e.g. "Germany". */
  name: string;
  /** Flag file stem in resources/flags, without `.svg`; null for none. */
  flag?: string | null;
  /** Fixed territory colour (`#rrggbb`) from the scenario's country data. */
  color?: string | null;
  /** The capital's tile: the spawn tile and the first city. */
  capital: { x: number; y: number };
  /**
   * Cities the country starts with, as tile and level. The capital is one of
   * them (the first); a start may also leave the country with none.
   */
  cities: { x: number; y: number; level: number }[];
  /** Troops at tick 0. */
  troops: number;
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

export interface ScenarioStart {
  /** Index in `nations` of the country the player commands. */
  playAs: number;
  /** Every country of the scenario, in the order the tiles refer to them. */
  nations: ScenarioNationStart[];
  tiles: ScenarioTiles;
}
