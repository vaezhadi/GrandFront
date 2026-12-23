/**
 * Turning a mod's 1936 scenario into a game start: the `GameStartInfo` a
 * singleplayer join needs, and the `ScenarioStart` that tells the engine who
 * owns which tile at tick 0.
 *
 * The scenario's regions are what the mod says a country held in 1936; the
 * engine has never heard of them. So they are read once, here, into a plain
 * tile → country grid, and the pixel engine takes the map from there.
 */

import type { TileRef } from "@openfront/engine-api/game/GameMap";
import {
  Difficulty,
  GameMapSize,
  GameMapType,
  GameMode,
  GameType,
} from "@openfront/engine-api/game/GameTypes";
import type { ScenarioStart } from "@openfront/engine-api/game/ScenarioStart";
import type { ScenarioCountry } from "@openfront/engine-api/regions/RegionSchemas";
import type { GameConfig } from "@openfront/engine-api/Schemas";
import {
  generateID,
  generateSingleplayerGameID,
} from "@openfront/shared/SharedUtil";
import type { WireGameStartInfo } from "@openfront/shared/WireSchemas";
import { coversMap, type BaseMod } from "../regions/BaseMod";

/** More cities than this, and the country's start is not about its cities. */
const MAX_START_CITIES = 3;

/** Tiles kept per region to stand its divisions on: enough to spread a stack. */
const TILES_PER_REGION = 32;

/** How many divisions the scenario gives a country. */
export function armySize(country: ScenarioCountry): number {
  return country.divisions.reduce(
    (sum, deployment) => sum + deployment.count,
    0,
  );
}

/** What the picker hands to `join-lobby` to begin a 1936 game. */
export interface ScenarioLaunch {
  gameStartInfo: WireGameStartInfo;
  scenarioStart: ScenarioStart;
}

/**
 * A country's start: its capital, a city or three, and the army the scenario
 * gives it. The engine's own troops are per-division.
 */
function nationStart(
  mod: BaseMod,
  country: ScenarioCountry,
  regionTiles: ReadonlyMap<number, TileRef[]>,
) {
  const capitalRegion = mod.world.regionNumber(country.capitalRegionId);
  const capital = mod.regions[capitalRegion - 1]?.centroid;
  if (capital === undefined) {
    throw new Error(`${country.name} has no capital region`);
  }
  const divisions = armySize(country);
  // The capital first, then the country's most populous regions: a country
  // with the industry for it starts with a second and third city.
  const others = country.ownedRegionIds
    .map((id) => mod.world.regionNumber(id))
    .filter((number) => number !== 0 && number !== capitalRegion)
    .map((number) => mod.regions[number - 1])
    .sort((a, b) => b.basePopulation - a.basePopulation)
    .slice(0, MAX_START_CITIES - 1);
  const level = divisions >= 30 ? 3 : divisions >= 15 ? 2 : 1;
  return {
    code: country.code,
    name: country.name,
    capital: { x: capital.x, y: capital.y },
    cities: [
      { x: capital.x, y: capital.y, level },
      ...others.map((region) => ({
        x: region.centroid.x,
        y: region.centroid.y,
        level: 1,
      })),
    ],
    troops: Math.max(1, divisions),
    // The mod deploys by region; the engine stands divisions on tiles, so each
    // deployment takes the next tile of its region — a stack of five divisions
    // covers five tiles of the front it is meant to hold.
    divisions: country.divisions.map((deployment, index) => {
      const region = mod.world.regionNumber(deployment.regionId);
      const tiles = regionTiles.get(region) ?? [];
      const tile = tiles.length === 0 ? undefined : tiles[index % tiles.length];
      return {
        template: deployment.template,
        count: deployment.count,
        tile: tile ?? mod.grid.cells.findIndex((cell) => cell === region),
      };
    }),
  };
}

/**
 * A few land tiles for each region a country deploys divisions in, in one pass
 * over the grid: enough to spread a country's army along its own ground, and
 * small enough to hand to the engine with the rest of the start.
 */
function divisionTiles(mod: BaseMod): Map<number, TileRef[]> {
  const wanted = new Set<number>();
  for (const country of mod.scenario.countries) {
    for (const deployment of country.divisions) {
      wanted.add(mod.world.regionNumber(deployment.regionId));
    }
  }
  const tiles = new Map<number, TileRef[]>();
  const cells = mod.grid.cells;
  for (let tile = 0; tile < cells.length; tile++) {
    const region = cells[tile];
    if (region === 0 || !wanted.has(region)) continue;
    const list = tiles.get(region);
    if (list === undefined) {
      tiles.set(region, [tile]);
    } else if (list.length < TILES_PER_REGION) {
      list.push(tile);
    }
  }
  return tiles;
}

/**
 * Every tile's country at tick 0, from the mod's region grid: the grid says
 * which region a tile is in, the scenario says which country owns the region.
 * The engine drops the tiles that are not land.
 */
function tilesOf(mod: BaseMod): ScenarioStart["tiles"] {
  const { width, height, cells } = mod.grid;
  if (!coversMap(mod.grid, mod.grid.width, mod.grid.height)) {
    throw new Error("the region grid does not cover its own map");
  }
  const owners = new Uint16Array(cells.length);
  for (let tile = 0; tile < cells.length; tile++) {
    owners[tile] = mod.world.owners[cells[tile]];
  }
  return { width, height, owners };
}

/**
 * Everything a 1936 singleplayer game starts from: the config a normal
 * singleplayer start would carry (no bots, no random spawn, no shelters), and
 * the scenario's countries with the country the player picked.
 */
export function scenarioLaunch(
  mod: BaseMod,
  countryCode: string,
  player: {
    username: string;
    cosmetics: WireGameStartInfo["players"][0]["cosmetics"];
  },
): ScenarioLaunch {
  const playAs = mod.scenario.countries.findIndex(
    (country) => country.code === countryCode,
  );
  if (playAs < 0) {
    throw new Error(`the scenario has no country ${countryCode}`);
  }
  const gameID = generateSingleplayerGameID();
  const config: GameConfig = {
    gameMap: GameMapType.GiantWorldMap,
    gameMapSize: GameMapSize.Normal,
    gameType: GameType.Singleplayer,
    gameMode: GameMode.FFA,
    difficulty: Difficulty.Medium,
    bots: 0,
    infiniteGold: false,
    infiniteTroops: false,
    instantBuild: false,
    donateGold: false,
    donateTroops: false,
    // The scenario's countries are already on the ground; nothing spawns.
    randomSpawn: false,
    nations: "default",
    disabledUnits: [],
  };
  const regionTiles = divisionTiles(mod);
  return {
    gameStartInfo: {
      gameID,
      players: [
        {
          clientID: generateID(),
          username: player.username,
          clanTag: null,
          cosmetics: player.cosmetics,
        },
      ],
      config,
      lobbyCreatedAt: Date.now(),
    },
    scenarioStart: {
      playAs,
      nations: mod.scenario.countries.map((country) =>
        nationStart(mod, country, regionTiles),
      ),
      tiles: tilesOf(mod),
      divisionRules: {
        templates: [...mod.templates],
        rules: mod.divisions.rules,
      },
    },
  };
}
