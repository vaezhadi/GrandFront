/**
 * Turning a mod's 1936 scenario into a game start: the `GameStartInfo` a
 * singleplayer join needs, and the `ScenarioStart` that tells the engine who
 * owns which tile at tick 0.
 *
 * The scenario's regions are what the mod says a country held in 1936; the
 * engine has never heard of them. So they are read once, here, into a plain
 * tile → country grid, and the pixel engine takes the map from there.
 */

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

/**
 * Starting troops, in men, per head of the population the country held in the
 * mod's 1936 map. The engine clamps the result, so the extremes take care of
 * themselves: a great power starts with what it can hold, a minor state with
 * enough to defend itself.
 */
const POPULATION_PER_START_TROOP = 500;

/** A capital becomes a second- and third-level city at this population. */
const CITY_LEVEL_AT = [
  { population: 100_000_000, level: 3 },
  { population: 30_000_000, level: 2 },
] as const;

/** The population of the regions the country holds, from the mod's own data. */
export function countryPopulation(
  mod: BaseMod,
  country: ScenarioCountry,
): number {
  let population = 0;
  for (const id of country.ownedRegionIds) {
    const number = mod.world.regionNumber(id);
    if (number === 0) continue;
    population += mod.regions[number - 1]?.basePopulation ?? 0;
  }
  return population;
}

/** What the picker hands to `join-lobby` to begin a 1936 game. */
export interface ScenarioLaunch {
  gameStartInfo: WireGameStartInfo;
  scenarioStart: ScenarioStart;
}

/**
 * A country's start: its capital, a city or three, and the troops it can raise
 * from the population it holds.
 */
function nationStart(mod: BaseMod, country: ScenarioCountry) {
  const capitalRegion = mod.world.regionNumber(country.capitalRegionId);
  const capital = mod.regions[capitalRegion - 1]?.centroid;
  if (capital === undefined) {
    throw new Error(`${country.name} has no capital region`);
  }
  const population = countryPopulation(mod, country);
  // The capital first, then the country's most populous regions: a country
  // with the industry for it starts with a second and third city.
  const others = country.ownedRegionIds
    .map((id) => mod.world.regionNumber(id))
    .filter((number) => number !== 0 && number !== capitalRegion)
    .map((number) => mod.regions[number - 1])
    .sort((a, b) => b.basePopulation - a.basePopulation)
    .slice(0, MAX_START_CITIES - 1);
  const level =
    CITY_LEVEL_AT.find((step) => population >= step.population)?.level ?? 1;
  return {
    code: country.code,
    name: country.name,
    flag: country.flag,
    color: country.color,
    capital: { x: capital.x, y: capital.y },
    cities: [
      { x: capital.x, y: capital.y, level },
      ...others.map((region) => ({
        x: region.centroid.x,
        y: region.centroid.y,
        level: 1,
      })),
    ],
    troops: Math.round(population / POPULATION_PER_START_TROOP),
  };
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
        nationStart(mod, country),
      ),
      tiles: tilesOf(mod),
    },
  };
}
