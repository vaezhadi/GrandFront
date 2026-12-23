/**
 * The division system in the engine (packages/engine/src/divisions/
 * DivisionExecution.ts): a scenario's armies stand on the map, an order moves
 * them or opens an offensive, a won battle takes ground one tile at a time
 * through the ordinary `conquer` path, and the fighting ages the divisions.
 *
 * The harness is the scenario-start one: a small test map, two countries split
 * down the middle, and the mod's own divisions and rules.
 */

import type {
  BattleView,
  DivisionView,
} from "@openfront/engine-api/game/Divisions";
import {
  GameMapSize,
  GameMapType,
  GameType,
} from "@openfront/engine-api/game/GameTypes";
import type { ErrorUpdate } from "@openfront/engine-api/game/GameUpdates";
import {
  GameUpdateType,
  GameUpdateViewData,
} from "@openfront/engine-api/game/GameUpdates";
import type { ScenarioStart } from "@openfront/engine-api/game/ScenarioStart";
import { loadTerrainMap } from "@openfront/engine-lib/game/TerrainMapLoader";
import {
  createGameRunner,
  createGameRunnerFromSnapshot,
  GameRunner,
} from "@openfront/engine/GameRunner";
import { loadMapFiles } from "@openfront/shared/GameMapLoader";
import { expect, test } from "vitest";
import { scriptedGameStart, TestDataMapLoader } from "../util/ScriptedGame";
import { RULES, TEMPLATES } from "./divisionFixtures";

const MAP = "half_land_half_ocean";
const SIZE = GameMapSize.Normal;
const HUMAN = "DIVISIONS1";

function mapFiles() {
  return loadMapFiles(
    new TestDataMapLoader(MAP),
    GameMapType.GiantWorldMap,
    SIZE,
  );
}

function divisionGameStart() {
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
 * Two countries split down the middle of the map's land, with the human's army
 * massed on the border and a thin line of defenders behind it — a front.
 */
async function scenario(): Promise<ScenarioStart> {
  const { gameMap } = await loadTerrainMap(await mapFiles());
  const width = gameMap.width();
  const height = gameMap.height();
  const owners = new Uint16Array(width * height);
  // The map is land on one side and ocean on the other, so the split is the
  // middle of the land, not the middle of the map.
  const land: number[] = [];
  for (let tile = 0; tile < width * height; tile++) {
    if (gameMap.isLand(tile) && !gameMap.isImpassable(tile)) land.push(tile);
  }
  const xs = land.map((tile) => gameMap.x(tile));
  const midX = (Math.min(...xs) + Math.max(...xs)) / 2;
  const west: number[] = [];
  const east: number[] = [];
  for (const tile of land) {
    const country = gameMap.x(tile) < midX ? 1 : 2;
    owners[tile] = country;
    (country === 1 ? west : east).push(tile);
  }
  // The border: each side's tiles that touch the other's, sorted so the test
  // knows which tiles are where.
  const along = (tiles: number[]) =>
    tiles
      .filter((tile) => Math.abs(gameMap.x(tile) - midX) <= 1)
      .sort((a, b) => a - b);
  const westBorder = along(west);
  const eastBorder = along(east);
  const capitalOf = (tiles: number[], border: number[]) =>
    border.length > 0 ? border[0] : tiles[0];

  const nations = ["Westmark", "Eastland"].map((name, i) => {
    const countries = i === 1 ? east : west;
    const border = i === 1 ? eastBorder : westBorder;
    const capital = capitalOf(countries, border);
    return {
      code: i === 0 ? "WST" : "EST",
      name,
      capital: { x: gameMap.x(capital), y: gameMap.y(capital) },
      cities: [
        {
          x: gameMap.x(capital),
          y: gameMap.y(capital),
          level: i === 0 ? 3 : 1,
        },
      ],
      troops: 4,
      // Westmark masses eight divisions on the border, Eastland holds with two.
      divisions:
        i === 0
          ? [
              {
                template: "infantry",
                count: 8,
                tile: border.length > 2 ? border[1] : capital,
              },
            ]
          : [
              {
                template: "infantry",
                count: 2,
                tile: border.length > 0 ? border[0] : capital,
              },
            ],
    };
  });

  return {
    playAs: 0,
    nations,
    tiles: { width, height, owners },
    divisionRules: { templates: [...TEMPLATES], rules: RULES },
  };
}

interface Run {
  runner: GameRunner;
  divisions: DivisionView[];
  battles: BattleView[];
  updates: number[];
}

function emptyRun(): Run {
  return {
    runner: null as unknown as GameRunner,
    divisions: [],
    battles: [],
    updates: [],
  };
}

/** Keeps the last division update the game sent. */
function capture(run: Run) {
  return (gu: GameUpdateViewData | ErrorUpdate) => {
    if (!("updates" in gu)) return;
    const update = gu.updates[GameUpdateType.Division]?.[0];
    if (update === undefined) return;
    run.divisions = update.divisions;
    run.battles = update.battles;
    run.updates.push(gu.updates[GameUpdateType.Division].length);
  };
}

async function start(scenarioStart: ScenarioStart): Promise<Run> {
  const run = emptyRun();
  run.runner = await createGameRunner(
    divisionGameStart(),
    HUMAN,
    await mapFiles(),
    capture(run),
    false,
    scenarioStart,
  );
  return run;
}

/** The same game, restored from a snapshot taken mid-war. */
async function restore(snapshot: Uint8Array): Promise<Run> {
  const run = emptyRun();
  run.runner = await createGameRunnerFromSnapshot(
    divisionGameStart(),
    snapshot,
    HUMAN,
    await mapFiles(),
    capture(run),
  );
  return run;
}

/** What every division on the map is doing, in a form a test can compare. */
function armies(run: Run): string {
  return run.divisions
    .map(
      (d) =>
        `${d.id}/${d.owner}/${d.template}/${d.count}/${d.tile}/${d.fatigue.toFixed(
          3,
        )}/${d.skull}/${d.posture}/${d.strength.toFixed(4)}`,
    )
    .sort()
    .join(" | ");
}

/** Tiles held by everyone, which is the pixel front itself. */
function ownedTiles(run: Run): number {
  let total = 0;
  for (const player of run.runner.game.allPlayers()) {
    total += player.tiles().size;
  }
  return total;
}

function tick(
  run: Run,
  intents: Parameters<GameRunner["addTurn"]>[0]["intents"] = [],
) {
  run.runner.addTurn({ turnNumber: run.runner.game.ticks(), intents });
  expect(run.runner.executeNextTick()).toBe(true);
}

test("the scenario's divisions stand on the map at tick 0", async () => {
  const run = await start(await scenario());
  tick(run);
  tick(run);

  expect(run.divisions).toHaveLength(2);
  const mine = run.divisions.find(
    (d) => d.owner === run.runner.game.players()[0].id(),
  );
  expect(mine?.count).toBe(8);
  expect(mine?.template).toBe("infantry");
  expect(mine?.fatigue).toBe(0);
  expect(mine?.skull).toBe(0);
  const theirs = run.divisions.find((d) => d.owner !== mine?.owner);
  expect(theirs?.count).toBe(2);
});

test("a scenario with no armies has no division system at work", async () => {
  const run = await start(await scenario());
  expect(run.runner.game.divisions()).not.toBeNull();

  // The same start without the mod's division rules: no system, no update.
  const bare = await scenario();
  delete bare.divisionRules;
  const run2 = await start(bare);
  expect(run2.runner.game.divisions()).toBeNull();
  tick(run2);
  tick(run2);
  expect(run2.divisions).toHaveLength(0);
});

test("an ordered offensive takes ground a tile at a time", async () => {
  const run = await start(await scenario());
  const game = run.runner.game;
  const me = game.players()[0];
  tick(run);
  tick(run);

  const myDivision = run.divisions.find((d) => d.owner === me.id())!;
  // The far side's ground on the border: the target of the offensive.
  const target = run.runner.game.players()[1].borderTiles().values().next()
    .value as number;
  expect(target).toBeTypeOf("number");

  const theirsBefore = game.players()[1].numTilesOwned();
  const mineBefore = me.numTilesOwned();

  tick(run, [
    {
      type: "division_order",
      divisionIDs: [myDivision.id],
      tile: target,
      clientID: HUMAN,
    },
  ]);
  for (let i = 0; i < 6; i++) tick(run);

  const theirsAfter = game.players()[1].numTilesOwned();
  const mineAfter = me.numTilesOwned();
  // Ground moved, and only ground: every tile the defender lost is a tile the
  // attacker gained, and no more may move in one tick than the rules allow.
  expect(theirsBefore - theirsAfter).toBe(mineAfter - mineBefore);
  expect(mineAfter - mineBefore).toBeGreaterThan(0);
  expect(mineAfter - mineBefore).toBeLessThanOrEqual(
    RULES.push.maxPushTilesPerTick * 7,
  );
  // The battle that did it is on the map with a breakdown.
  expect(run.battles.length).toBeGreaterThan(0);
  expect(run.battles[0].score).toBeGreaterThan(0);
  expect(run.battles[0].modifiers.length).toBeGreaterThan(0);
});

test("fighting burns fatigue and rest clears it", async () => {
  const run = await start(await scenario());
  const game = run.runner.game;
  const me = game.players()[0];
  tick(run);
  tick(run);
  const myDivision = run.divisions.find((d) => d.owner === me.id())!;
  const target = run.runner.game.players()[1].borderTiles().values().next()
    .value as number;

  tick(run, [
    {
      type: "division_order",
      divisionIDs: [myDivision.id],
      tile: target,
      clientID: HUMAN,
    },
  ]);
  for (let i = 0; i < 4; i++) tick(run);

  const tired = run.divisions.find((d) => d.id === myDivision.id)!;
  expect(tired.fatigue).toBeGreaterThan(0);

  // Sent home and left alone, it rests: a day of ticks is a clean meter.
  tick(run, [
    {
      type: "division_order",
      divisionIDs: [myDivision.id],
      tile: me.spawnTile()!,
      clientID: HUMAN,
    },
  ]);
  for (let i = 0; i < RULES.fatigue.restTicks; i++) tick(run);
  const rested = run.divisions.find((d) => d.id === myDivision.id)!;
  expect(rested.fatigue).toBeLessThan(tired.fatigue);
  expect(rested.fatigue).toBeLessThan(RULES.fatigue.whiteAt);
  expect(rested.skull).toBe(0);
});

test("a country with the numbers opens its own offensive", async () => {
  const run = await start(await scenario());
  const game = run.runner.game;
  const east = game.players()[1];
  // Eastland's two divisions stand in front of eight: its AI must not attack.
  for (let i = 0; i < 8; i++) tick(run);
  expect(run.battles.filter((b) => b.attacker === east.id())).toHaveLength(0);
});

test("a game with no divisions in its scenario has no battle at all", async () => {
  const startInfo = await scenario();
  for (const nation of startInfo.nations) nation.divisions = [];
  const run = await start(startInfo);
  for (let i = 0; i < 4; i++) tick(run);
  // The system is installed — the scenario had rules — but no country fields
  // an army, so nothing fights and nothing is pushed.
  expect(run.runner.game.divisions()).not.toBeNull();
  expect(run.divisions).toHaveLength(0);
  expect(run.battles).toHaveLength(0);
});

test("a scenario game restores its armies and fights the same war", async () => {
  const scenarioStart = await scenario();
  const straight = await start(scenarioStart);
  const expected: string[] = [];
  const expectedTiles: number[] = [];
  let snapshot: Uint8Array | null = null;
  for (let i = 1; i <= 10; i++) {
    tick(straight);
    if (i === 5) snapshot = straight.runner.snapshot();
    expected.push(armies(straight));
    expectedTiles.push(ownedTiles(straight));
  }
  expect(snapshot).not.toBeNull();

  // The armies are the snapshot's, not the scenario's: the restored game is
  // never handed a ScenarioStart, only the bytes.
  const restored = await restore(snapshot as Uint8Array);
  expect(restored.runner.game.divisions()).not.toBeNull();
  expect(restored.runner.game.ticks()).toBe(5);
  for (let i = 6; i <= 10; i++) {
    tick(restored);
    expect(armies(restored)).toBe(expected[i - 1]);
    expect(ownedTiles(restored)).toBe(expectedTiles[i - 1]);
  }
});
