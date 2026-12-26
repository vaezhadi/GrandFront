/**
 * A scenario start (packages/engine-api/src/game/ScenarioStart.ts): the engine
 * paints the scenario's countries onto its own pixel map and then plays an
 * ordinary game. The test is that the start is the engine's, not a second
 * simulation: ownership comes out of `Player.conquer`, the spawn phase is over
 * at tick 0, the picked country is the human's, and every country is alive and
 * fighting from the first tick.
 */

import {
  GameMapSize,
  GameMapType,
  GameType,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import type { ScenarioStart } from "@openfront/engine-api/game/ScenarioStart";
import { loadTerrainMap } from "@openfront/engine-lib/game/TerrainMapLoader";
import { createGameRunner, GameRunner } from "@openfront/engine/GameRunner";
import { loadMapFiles } from "@openfront/shared/GameMapLoader";
import { scriptedGameStart, TestDataMapLoader } from "../../util/ScriptedGame";

const MAP = "half_land_half_ocean";
const SIZE = GameMapSize.Normal;
const HUMAN = "SCENARIO1";

/** The test map's files, read fresh: a game takes over what it is given. */
function mapFiles() {
  return loadMapFiles(
    new TestDataMapLoader(MAP),
    GameMapType.GiantWorldMap,
    SIZE,
  );
}

function scenarioGameStart() {
  return scriptedGameStart({
    gameType: GameType.Singleplayer,
    gameMap: GameMapType.GiantWorldMap,
    gameMapSize: SIZE,
    nations: "default",
    bots: 0,
    randomSpawn: false,
  });
}

/**
 * Three countries over the test map's land: the first takes half of it, the
 * other two a quarter each, so every border is a land border.
 */
async function scenarioStart(): Promise<ScenarioStart> {
  const { gameMap } = await loadTerrainMap(await mapFiles());
  const width = gameMap.width();
  const height = gameMap.height();
  const land: number[] = [];
  for (let tile = 0; tile < width * height; tile++) {
    if (gameMap.isLand(tile) && !gameMap.isImpassable(tile)) land.push(tile);
  }
  const owners = new Uint16Array(width * height);
  for (const [i, tile] of land.entries()) {
    owners[tile] = i < land.length / 2 ? 1 : i < (land.length * 3) / 4 ? 2 : 3;
  }
  const capitals = [1, 2, 3].map((country) =>
    land.find((t) => owners[t] === country)!,
  );
  return {
    playAs: 0,
    nations: ["Redland", "Blueland", "Greenland"].map((name, i) => ({
      code: ["RED", "BLU", "GRN"][i],
      name,
      capital: {
        x: capitals[i] % width,
        y: Math.floor(capitals[i] / width),
      },
      cities: [
        {
          x: capitals[i] % width,
          y: Math.floor(capitals[i] / width),
          level: i === 0 ? 3 : 1,
        },
      ],
      // Men, as the scenario start hands them over: the first country is a
      // power, the others sit under the engine's floor.
      troops: i === 0 ? 20_000 : 4_000,
    })),
    tiles: { width, height, owners },
  };
}

async function start(
  scenario: ScenarioStart,
  clientID: string | undefined = HUMAN,
  onUpdate: (
    gu: Parameters<Parameters<typeof createGameRunner>[3]>[0],
  ) => void = () => {},
): Promise<GameRunner> {
  return createGameRunner(
    scenarioGameStart(),
    clientID,
    await mapFiles(),
    onUpdate,
    false,
    scenario,
  );
}

test("the scenario's tiles are the game's territory at tick 0", async () => {
  const scenario = await scenarioStart();
  const game = (await start(scenario)).game;

  expect(game.players()).toHaveLength(3);
  // A whole map painted means the spawn phase is over before the first tick.
  expect(game.inSpawnPhase()).toBe(false);

  const players = game.players();
  let checked = 0;
  for (let tile = 0; tile < scenario.tiles.owners.length; tile++) {
    const country = scenario.tiles.owners[tile];
    if (country === 0) continue;
    expect(game.owner(tile).id()).toBe(players[country - 1].id());
    checked++;
  }
  expect(checked).toBe(128);
  // Land nobody was given is nobody's.
  for (let tile = 0; tile < scenario.tiles.owners.length; tile++) {
    if (scenario.tiles.owners[tile] === 0) {
      expect(game.hasOwner(tile)).toBe(false);
    }
  }
});

test("every country starts with its capital, its troops and its city", async () => {
  const scenario = await scenarioStart();
  const game = (await start(scenario)).game;
  const players = game.players();

  for (const [i, country] of scenario.nations.entries()) {
    const player = players[i];
    const capital = game.ref(country.capital.x, country.capital.y);
    expect(player.hasSpawned()).toBe(true);
    expect(player.spawnTile()).toBe(capital);
    expect(player.isAlive()).toBe(true);
    // The strong one keeps its 20,000; the floor is the engine's own minimum.
    expect(player.troops()).toBe(i === 0 ? 20_000 : 5_000);
    const cities = player
      .units(UnitType.City)
      .filter((unit) => !unit.isUnderConstruction());
    expect(cities).toHaveLength(1);
    expect(cities[0].tile()).toBe(capital);
    expect(cities[0].level()).toBe(i === 0 ? 3 : 1);
  }
});

test("the picked country is the human's, and the rest stay nations", async () => {
  const scenario = await scenarioStart();
  const game = (await start(scenario)).game;

  const mine = game.players()[0];
  expect(mine.clientID()).toBe(HUMAN);
  expect(mine.info().playerType).toBe(PlayerType.Human);
  expect(game.nations()).toHaveLength(2);
  expect(
    game.players().filter((p) => p.info().playerType === PlayerType.Nation),
  ).toHaveLength(2);
  // The country keeps its own name and its ground.
  expect(mine.name()).toBe("Redland");
  expect(mine.numTilesOwned()).toBe(64);
});

test("the first tick carries the whole map to a view that has seen nothing", async () => {
  const scenario = await scenarioStart();
  let tiles = 0;
  const runner = await start(scenario, HUMAN, (gu) => {
    if ("packedTileUpdates" in gu && gu.packedTileUpdates) {
      tiles += gu.packedTileUpdates.length / 2;
    }
  });

  runner.addTurn({ turnNumber: 0, intents: [] });
  expect(runner.executeNextTick()).toBe(true);
  expect(tiles).toBeGreaterThanOrEqual(128);
});

test("the game plays on from the scenario, with the nations' own executions", async () => {
  const scenario = await scenarioStart();
  const errors: string[] = [];
  const runner = await start(scenario, HUMAN, (gu) => {
    if ("errMsg" in gu) errors.push(gu.errMsg);
  });
  const before = runner.game.players().map((p) => p.troops());

  for (let tick = 0; tick < 40; tick++) {
    runner.addTurn({ turnNumber: tick, intents: [] });
    expect(runner.executeNextTick()).toBe(true);
  }

  // Both the player and the nations tick: troops grow from the land they hold.
  const after = runner.game.players().map((p) => p.troops());
  expect(errors).toEqual([]);
  expect(after).not.toEqual(before);
  for (const [i, troops] of after.entries()) {
    expect(troops).toBeGreaterThan(before[i]);
  }
});
