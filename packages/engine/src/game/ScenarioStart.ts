/**
 * Starting a game from a scenario: the tiles each country owns at tick 0, its
 * capital and what it starts with (see `@openfront/engine-api/game/
 * ScenarioStart`).
 *
 * This runs once, during the spawn phase, and hands the game over to the
 * normal pixel engine: it paints ownership tile by tile through the same
 * `Player.conquer` path an attack uses, ends the spawn phase, and from then on
 * territory is whatever battles make it. No execution of this module survives
 * the start, so a scenario game is an ordinary OpenFront game that merely
 * began with a different map of owners.
 */

import {
  Cell,
  Nation,
  PlayerID,
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import type { ScenarioStart } from "@openfront/engine-api/game/ScenarioStart";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import { DivisionExecution } from "../divisions/DivisionExecution";
import { structureExecution } from "../execution/ConstructionExecution";
import { PlayerExecution } from "../execution/PlayerExecution";
import type { Game, Player } from "./Game";

/** One country's army, as the scenario counts it: men, not divisions. */
const TROOPS_PER_DIVISION = 1_000;
/** Nobody starts with less than a country can attack with. */
const MIN_TROOPS = 5_000;
const MAX_TROOPS = 200_000;
/** A city's level tops out at the engine's own limit. */
const MAX_CITY_LEVEL = 5;

/**
 * The scenario's countries as the engine's nations: a name, a flag if the
 * scenario has one, and a spawn cell at the capital.
 */
export function createScenarioNations(
  start: ScenarioStart,
  random: PseudoRandom,
): Nation[] {
  return start.nations.map(
    (country) =>
      new Nation(
        new Cell(country.capital.x, country.capital.y),
        new PlayerInfo(
          country.name,
          PlayerType.Nation,
          null,
          random.nextID(),
          false,
          null,
          [],
          null,
          null,
        ),
      ),
  );
}

/**
 * The player per country, in the order the scenario lists them: the game
 * creates one player per nation it was given, so this only joins the two.
 * Country numbers in `start.tiles` are 1-based, as region tiles are.
 */
export function scenarioPlayers(
  game: Game,
  start: ScenarioStart,
  nations: readonly Nation[],
): Player[] {
  if (nations.length !== start.nations.length) {
    throw new Error(
      `the scenario lists ${start.nations.length} countries, ` +
        `the game was given ${nations.length} nations`,
    );
  }
  const byInfoID = new Map<PlayerID, Player>();
  // `players()` leaves out anyone with no land yet, and a country has none
  // until this very function gives it some.
  for (const player of game.allPlayers())
    byInfoID.set(player.info().id, player);
  return nations.map((nation, i) => {
    const player = byInfoID.get(nation.playerInfo.id);
    if (player === undefined) {
      throw new Error(
        `no player for scenario country ${start.nations[i].code}`,
      );
    }
    return player;
  });
}

/**
 * Paints the scenario's starting position onto the game and ends the spawn
 * phase. Must run before the game's first tick, with the players the game made
 * for `nations` (see `scenarioPlayers`), which it returns for the caller to
 * pick the one the human plays as.
 */
export function applyScenarioStart(
  game: Game,
  start: ScenarioStart,
  nations: readonly Nation[],
): Player[] {
  if (!game.inSpawnPhase()) {
    throw new Error(
      "a scenario start must be applied before the spawn phase ends",
    );
  }
  const { width, height, owners } = start.tiles;
  if (width !== game.width() || height !== game.height()) {
    throw new Error(
      `the scenario's tiles are ${width}x${height}, ` +
        `the map is ${game.width()}x${game.height()}`,
    );
  }
  const players = scenarioPlayers(game, start, nations);

  // 1. Land. The same conquer path an attack takes, so border tiles, tile
  // counts and the view's tile updates all come out as the engine expects.
  const tileCount = Math.min(owners.length, width * height);
  for (let tile = 0; tile < tileCount; tile++) {
    const country = owners[tile];
    if (country === 0 || country > players.length) continue;
    if (!game.isLand(tile) || game.isImpassable(tile)) continue;
    players[country - 1].conquer(tile);
  }

  // 2. Capitals, armies and cities, and for each country the executions a
  // spawned player normally gets.
  for (const [i, country] of start.nations.entries()) {
    const player = players[i];
    const capital = game.ref(country.capital.x, country.capital.y);
    if (!game.isValidRef(capital) || !game.isLand(capital)) {
      throw new Error(
        `${country.code}'s capital (${country.capital.x}, ` +
          `${country.capital.y}) is not land on this map`,
      );
    }
    player.setSpawnTile(capital);
    const troops = Math.max(
      MIN_TROOPS,
      Math.min(MAX_TROOPS, country.troops * TROOPS_PER_DIVISION),
    );
    player.setTroops(troops);
    for (const city of country.cities) {
      const tile = game.ref(city.x, city.y);
      if (!game.isValidRef(tile) || !game.isLand(tile)) continue;
      // The scenario says this tile, so the city goes here even if another
      // country's capital is closer than the engine's usual spacing.
      const spawn = player.canBuild(UnitType.City, tile, [tile], true);
      if (spawn === false) continue;
      const unit = player.buildUnit(UnitType.City, spawn, {}, true);
      for (
        let level = 1;
        level < Math.min(city.level, MAX_CITY_LEVEL);
        level++
      ) {
        unit.increaseLevel();
      }
      game.addExecution(structureExecution(unit));
    }
    game.addExecution(new PlayerExecution(player));
  }

  // 3. The armies. Each country's divisions go where the scenario put them,
  // and the division system takes the land war from here: it is an ordinary
  // execution, so it starts with the first tick and every tile it takes is a
  // tile update like any other.
  if (start.divisionRules !== undefined) {
    const divisions = new DivisionExecution(start.divisionRules);
    for (const [i, country] of start.nations.entries()) {
      divisions.seed(game, players[i], country.divisions);
    }
    // Initialized here as well as by the execution queue, so the army is
    // ticked on the very first tick instead of the second.
    divisions.init(game, game.ticks());
    game.addExecution(divisions);
    game.setDivisions(divisions);
  }

  // 4. The world starts now: no spawn phase, and the first tick carries the
  // whole map to a view that has never seen a tile.
  game.endSpawnPhase();
  game.queueViewResync();

  return players;
}
