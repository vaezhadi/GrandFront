import {
  RegionSchema,
  RegionsFileSchema,
  ScenarioSchema,
  type Region,
  type Scenario,
} from "@openfront/engine-api/regions/RegionSchemas";
import {
  decodeRegionGrid,
  encodeRegionGrid,
  type RegionGrid,
} from "@openfront/engine-lib/regions/RegionGrid";
import {
  RegionWorld,
  worldProblems,
} from "@openfront/engine-lib/regions/RegionWorld";
import {
  formatWorldDate,
  formatWorldHour,
  WorldClock,
} from "@openfront/engine-lib/regions/WorldClock";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const region = (id: string, overrides: Partial<Region> = {}): Region => ({
  id,
  name: id,
  continent: "Europe",
  terrain: "plains",
  tileCount: 2,
  centroid: { x: 0, y: 0 },
  neighbors: [],
  seaCrossings: [],
  basePopulation: 1000,
  ...overrides,
});

const scenario = (overrides: Partial<Scenario> = {}): Scenario => ({
  id: "test",
  name: "Test",
  map: "giantworldmap",
  startDate: "1936-01-01",
  ticksPerDay: 4,
  manpowerPerDivision: 1000,
  countries: [
    {
      code: "AAA",
      name: "A",
      flag: "gb",
      color: "#112233",
      ideology: "democratic",
      capitalRegionId: "a",
      ownedRegionIds: ["a", "b"],
      divisions: [],
    },
  ],
  ...overrides,
});

const grid = (cells: number[], width = 2, height = 2): RegionGrid => ({
  width,
  height,
  regionCount: 2,
  cells: Uint16Array.from(cells),
});

describe("region schemas", () => {
  it("accepts a region and rejects a non-canonical id", () => {
    expect(RegionSchema.safeParse(region("east_prussia")).success).toBe(true);
    expect(RegionSchema.safeParse(region("East Prussia")).success).toBe(false);
  });

  it("requires ticksPerDay to divide a day into whole minutes", () => {
    expect(ScenarioSchema.safeParse(scenario({ ticksPerDay: 7 })).success).toBe(
      false,
    );
    expect(ScenarioSchema.safeParse(scenario({ ticksPerDay: 4 })).success).toBe(
      true,
    );
  });
});

describe("region grid", () => {
  it("round-trips cells through the run-length file", () => {
    const original = grid([0, 1, 1, 2, 2, 2, 0, 1], 4, 2);
    const decoded = decodeRegionGrid(encodeRegionGrid(original));
    expect(decoded).toEqual(original);
  });

  it("rejects a file that is not a region grid", () => {
    expect(() => decodeRegionGrid(new Uint8Array([1, 2, 3]))).toThrow(
      "not a region grid file",
    );
  });

  it("rejects a run that runs past the end of the map", () => {
    const bytes = encodeRegionGrid(grid([1, 1, 1, 1]));
    bytes[bytes.length - 1] = 5;
    expect(() => decodeRegionGrid(bytes)).toThrow("bad run length");
  });
});

describe("region world", () => {
  const regions = [
    region("a", { neighbors: ["b"], centroid: { x: 0, y: 0 } }),
    region("b", { neighbors: ["a"], centroid: { x: 1, y: 0 } }),
  ];

  it("joins regions, owners and tiles", () => {
    const world = new RegionWorld(regions, scenario(), grid([1, 2, 0, 0]));
    expect(world.regionNumber("b")).toBe(2);
    expect(world.ownerOf(2)?.code).toBe("AAA");
    expect(world.regionAt(1.9, 0.1)).toBe(2);
    expect(world.regionAt(0, 1)).toBe(0);
    expect(world.regionAt(-1, 0)).toBe(0);
    expect(world.regionAt(2, 0)).toBe(0);
  });

  it("reports one-way links, bad capitals and unowned regions", () => {
    const badRegions = [
      region("a", { neighbors: ["b"] }),
      region("b", { seaCrossings: ["a"] }),
      region("c"),
    ];
    const badScenario = scenario({
      countries: [
        {
          code: "AAA",
          name: "A",
          flag: "gb",
          color: "#112233",
          ideology: "neutral",
          capitalRegionId: "c",
          ownedRegionIds: ["a", "b"],
          divisions: [],
        },
      ],
    });
    const problems = worldProblems(badRegions, badScenario);
    expect(problems).toContain("region a: neighbor b is one-way");
    expect(problems).toContain("region b: sea crossing a is one-way");
    expect(problems).toContain("country AAA: doesn't own its capital c");
    expect(problems).toContain("region c: has no owner in test");
  });

  it("reports a centroid that is not in its region", () => {
    const problems = worldProblems(regions, scenario(), grid([1, 2, 0, 0]));
    expect(problems).toEqual([]);
    const moved = [
      region("a", { neighbors: ["b"], centroid: { x: 1, y: 0 } }),
      region("b", { neighbors: ["a"], centroid: { x: 1, y: 0 } }),
    ];
    expect(worldProblems(moved, scenario(), grid([1, 2, 0, 0]))).toContain(
      "region a: centroid 1,0 is outside it",
    );
  });
});

describe("world clock", () => {
  it("starts at midnight and advances in six-hour ticks", () => {
    const clock = new WorldClock("1936-01-01", 4);
    expect(formatWorldDate(clock.time())).toBe("1936-01-01");
    expect(formatWorldHour(clock.time())).toBe("00:00");
    clock.advance();
    expect(formatWorldHour(clock.time())).toBe("06:00");
    clock.advance(3);
    expect(formatWorldDate(clock.time())).toBe("1936-01-02");
    expect(formatWorldHour(clock.time())).toBe("00:00");
  });

  it("handles leap years and rejects impossible dates", () => {
    const clock = new WorldClock("1936-02-28", 1);
    clock.advance();
    expect(formatWorldDate(clock.time())).toBe("1936-02-29");
    expect(() => new WorldClock("1936-02-30", 4)).toThrow("no such date");
    expect(() => new WorldClock("1936-01-01", 7)).toThrow(
      "don't split a day evenly",
    );
  });
});

describe("base mod files", () => {
  const regions = RegionsFileSchema.parse(
    JSON.parse(
      readFileSync(
        new URL("../../mods/base/regions.json", import.meta.url),
        "utf8",
      ),
    ),
  );
  const modScenario = ScenarioSchema.parse(
    JSON.parse(
      readFileSync(
        new URL("../../mods/base/scenario_1936.json", import.meta.url),
        "utf8",
      ),
    ),
  );
  const modGrid = decodeRegionGrid(
    readFileSync(new URL("../../mods/base/region-grid.bin", import.meta.url)),
  );

  it("has the generated 1936 world", () => {
    expect(regions).toHaveLength(430);
    expect(modScenario.countries).toHaveLength(83);
    expect(modScenario.startDate).toBe("1936-01-01");
    expect(modScenario.ticksPerDay).toBe(4);
    expect(modScenario.manpowerPerDivision).toBe(1000);
    expect(modGrid.regionCount).toBe(regions.length);
    expect(worldProblems(regions, modScenario, modGrid)).toEqual([]);
  });

  it("puts every region centroid in its own region", () => {
    const world = new RegionWorld(regions, modScenario, modGrid);
    for (const [i, item] of regions.entries()) {
      expect(world.regionAt(item.centroid.x, item.centroid.y)).toBe(i + 1);
      expect(world.ownerOf(i + 1)).not.toBeNull();
    }
  });
});
