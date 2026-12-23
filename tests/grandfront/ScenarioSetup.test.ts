/**
 * The 1936 picker's hand-off to the engine (src/client/grandfront/
 * ScenarioSetup.ts): a country choice becomes a singleplayer game start plus
 * the tile → country grid the engine paints at tick 0. Read from the mod the
 * client actually ships, so the test fails if the scenario and its grid ever
 * stop agreeing.
 */

import { GameMapType, GameType } from "@openfront/engine-api/game/GameTypes";
import {
  RegionsFileSchema,
  ScenarioSchema,
  type Scenario,
} from "@openfront/engine-api/regions/RegionSchemas";
import { decodeRegionGrid } from "@openfront/engine-lib/regions/RegionGrid";
import { RegionWorld } from "@openfront/engine-lib/regions/RegionWorld";
import { WorldClock } from "@openfront/engine-lib/regions/WorldClock";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  countryPopulation,
  scenarioLaunch,
} from "../../src/client/grandfront/ScenarioSetup";
import type { BaseMod } from "../../src/client/regions/BaseMod";

const read = (name: string) =>
  readFileSync(new URL(`../../mods/base/${name}`, import.meta.url));

function baseMod(): BaseMod {
  const regions = RegionsFileSchema.parse(
    JSON.parse(read("regions.json").toString()),
  );
  const scenario = ScenarioSchema.parse(
    JSON.parse(read("scenario_1936.json").toString()),
  );
  const grid = decodeRegionGrid(new Uint8Array(read("region-grid.bin")));
  return {
    id: "base",
    name: scenario.name,
    regions,
    scenario,
    grid,
    world: new RegionWorld(regions, scenario, grid),
    clock: new WorldClock(scenario.startDate, scenario.ticksPerDay),
  };
}

const mod = baseMod();

describe("the 1936 country picker's game start", () => {
  it("starts a singleplayer game on the 1936 map with no spawn phase", () => {
    const { gameStartInfo } = scenarioLaunch(mod, "GER", {
      username: "Tester",
      cosmetics: {},
    });

    expect(gameStartInfo.config.gameType).toBe(GameType.Singleplayer);
    expect(gameStartInfo.config.gameMap).toBe(GameMapType.GiantWorldMap);
    expect(gameStartInfo.config.bots).toBe(0);
    expect(gameStartInfo.config.randomSpawn).toBe(false);
    // The scenario's countries are the game's nations, not the map's.
    expect(gameStartInfo.config.nations).toBe("default");
    expect(gameStartInfo.players).toHaveLength(1);
    expect(gameStartInfo.players[0].username).toBe("Tester");
    expect(gameStartInfo.gameID).toBeTruthy();
  });

  it("plays as the country that was picked", () => {
    const { scenarioStart } = scenarioLaunch(mod, "POL", {
      username: "Tester",
      cosmetics: {},
    });
    const index = mod.scenario.countries.findIndex((c) => c.code === "POL");
    expect(scenarioStart.playAs).toBe(index);
    expect(scenarioStart.nations[index].code).toBe("POL");
  });

  it("gives every scenario country a capital, cities and an army", () => {
    const { scenarioStart } = scenarioLaunch(mod, "GER", {
      username: "Tester",
      cosmetics: {},
    });
    expect(scenarioStart.nations).toHaveLength(mod.scenario.countries.length);

    for (const [i, country] of mod.scenario.countries.entries()) {
      const start = scenarioStart.nations[i];
      expect(start.code).toBe(country.code);
      expect(start.name).toBe(country.name);
      expect(start.troops).toBeGreaterThan(0);
      // The capital is the first city, on the capital region's own ground.
      expect(start.cities.length).toBeGreaterThanOrEqual(1);
      expect(start.cities[0]).toMatchObject({
        x: start.capital.x,
        y: start.capital.y,
      });
      expect(start.cities[0].level).toBeGreaterThanOrEqual(1);
      expect(start.cities[0].level).toBeLessThanOrEqual(3);
      const region = mod.world.regionNumber(country.capitalRegionId);
      const centroid = mod.regions[region - 1].centroid;
      expect(start.capital).toEqual({ x: centroid.x, y: centroid.y });
      // And the capital is inside the country, not a neighbour's ground.
      expect(
        mod.world.owners[
          mod.grid.cells[centroid.y * mod.grid.width + centroid.x]
        ],
      ).toBe(i + 1);
    }
  });

  it("hands the engine one country per region, matching the scenario", () => {
    const { scenarioStart } = scenarioLaunch(mod, "GER", {
      username: "Tester",
      cosmetics: {},
    });
    const { tiles } = scenarioStart;
    expect(tiles.width).toBe(mod.grid.width);
    expect(tiles.height).toBe(mod.grid.height);
    expect(tiles.owners).toHaveLength(mod.grid.width * mod.grid.height);

    // Every region's ground belongs to its scenario owner, and the whole
    // world is 1936's: no tile of a region is left unowned.
    let owned = 0;
    for (const country of mod.scenario.countries) {
      for (const id of country.ownedRegionIds) {
        const region = mod.world.regionNumber(id);
        const centroid = mod.regions[region - 1].centroid;
        const tile = centroid.y * mod.grid.width + centroid.x;
        expect(tiles.owners[tile]).toBe(
          mod.scenario.countries.indexOf(country) + 1,
        );
        owned++;
      }
    }
    // Every region of the scenario is somebody's, and each is checked once.
    expect(owned).toBe(mod.regions.length);

    // The grid's own numbers, not a second source: total ownership is the
    // land the regions cover.
    let land = 0;
    for (let i = 0; i < tiles.owners.length; i++)
      if (tiles.owners[i] !== 0) land++;
    const expected = mod.scenario.countries.reduce(
      (sum, country) =>
        sum +
        country.ownedRegionIds.reduce(
          (tiles, id) =>
            tiles + mod.regions[mod.world.regionNumber(id) - 1].tileCount,
          0,
        ),
      0,
    );
    // Region tile counts leave out rivers and lakes, so the grid holds a
    // little more than they add up to.
    expect(land).toBeGreaterThanOrEqual(expected);
    expect(land).toBeLessThan(expected * 1.2);
  });

  it("turns a country's population into troops and city levels", () => {
    const { scenarioStart } = scenarioLaunch(mod, "GER", {
      username: "Tester",
      cosmetics: {},
    });
    for (const [i, country] of mod.scenario.countries.entries()) {
      const start = scenarioStart.nations[i];
      const population = countryPopulation(mod, country);
      // Troops scale with the people the country held in 1936...
      expect(start.troops).toBe(Math.round(population / 500));
      // ...and a great power's capital is a bigger city than a minor's.
      expect(start.cities[0].level).toBe(
        population >= 100_000_000 ? 3 : population >= 30_000_000 ? 2 : 1,
      );
    }
    const major = scenarioStart.nations.find((n) => n.code === "SOV");
    expect(major?.cities[0].level).toBe(3);
  });

  it("refuses a country the scenario does not have", () => {
    expect(() =>
      scenarioLaunch(mod, "XXX", { username: "Tester", cosmetics: {} }),
    ).toThrow(/XXX/);
  });
});

// The scenario's start date is the game's: the clock the HUD shows is the
// mod's, and the picker hands over the scenario it came from.
describe("the scenario the picker hands over", () => {
  it("starts in 1936 and runs four ticks a day", () => {
    const scenario: Scenario = mod.scenario;
    expect(scenario.startDate).toBe("1936-01-01");
    expect(scenario.ticksPerDay).toBe(4);
    expect(mod.clock.time()).toMatchObject({ year: 1936, month: 1, day: 1 });
  });
});
