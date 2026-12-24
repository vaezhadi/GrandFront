/**
 * The country menu's data (src/client/grandfront/CountryOverview.ts): the
 * relation between two players, the row order of the diplomacy list, and what
 * a filter and a search box leave. Pure values, so no DOM and no game.
 */

import { describe, expect, it } from "vitest";
import {
  alliesOf,
  countryEntries,
  type CountrySource,
  DIPLOMACY_FILTERS,
  filterDiplomacy,
  politicsSummary,
  relationOf,
  warsOf,
} from "../../src/client/grandfront/CountryOverview";

function source(overrides: Partial<CountrySource> = {}): CountrySource {
  return {
    id: "P1",
    name: "German Reich",
    color: "#5d6066",
    tiles: 1000,
    me: false,
    allied: false,
    atWar: false,
    country: {
      code: "GER",
      ideology: "fascist",
      major: true,
      flag: "Germany_(1935-1945)",
    },
    neighbor: false,
    ...overrides,
  };
}

const me = source({
  id: "P0",
  name: "France",
  tiles: 900,
  me: true,
  country: { code: "FRA", ideology: "democratic", major: true },
});
const ally = source({ id: "P2", name: "Poland", allied: true, tiles: 400 });
const enemy = source({ id: "P3", name: "Italy", atWar: true, tiles: 700 });
const neutral = source({
  id: "P4",
  name: "Sweden",
  tiles: 300,
  country: { code: "SWE", ideology: "neutral" },
});
const minor = source({
  id: "P5",
  name: "Albania",
  tiles: 10,
  country: { code: "ALB", ideology: "neutral" },
});

describe("how two countries stand", () => {
  it("takes OpenFront's flags, with war outranking an alliance", () => {
    expect(relationOf({ me: true, allied: true, atWar: true })).toBe("me");
    expect(relationOf({ me: false, allied: true, atWar: true })).toBe("war");
    expect(relationOf({ me: false, allied: true, atWar: false })).toBe("ally");
    expect(relationOf({ me: false, allied: false, atWar: false })).toBe(
      "neutral",
    );
  });
});

describe("the diplomacy list", () => {
  const entries = countryEntries([neutral, minor, enemy, ally, me]);

  it("joins the scenario's code, ideology and major flag onto each player", () => {
    const germany = countryEntries([source()])[0];
    expect(germany).toMatchObject({
      code: "GER",
      ideology: "fascist",
      major: true,
      relation: "neutral",
    });
  });

  it("carries the mod's flag stem onto the entry, and null without a country", () => {
    // The stem is the mod's data (`ScenarioCountry.flag`); the menu only
    // resolves it to `flags/<stem>.svg` for display.
    expect(countryEntries([source()])[0].flag).toBe("Germany_(1935-1945)");
    expect(countryEntries([source({ country: null })])[0].flag).toBeNull();
    expect(
      countryEntries([source({ country: { code: "FRA", ideology: "x" } })])[0]
        .flag,
    ).toBeNull();
  });

  it("puts me first, then wars, then allies, then the largest", () => {
    expect(entries.map((entry) => entry.name)).toEqual([
      "France",
      "Italy",
      "Poland",
      "Sweden",
      "Albania",
    ]);
  });

  it("counts the two sides of the war", () => {
    expect(warsOf(entries).map((entry) => entry.name)).toEqual(["Italy"]);
    expect(alliesOf(entries).map((entry) => entry.name)).toEqual(["Poland"]);
  });

  it("filters to wars, neighbours, majors or everyone", () => {
    const neighbours = countryEntries([source({ neighbor: true }), minor]);
    expect(
      filterDiplomacy(entries, "war", "").map((entry) => entry.name),
    ).toEqual(["Italy"]);
    expect(
      filterDiplomacy(neighbours, "neighbors", "").map((entry) => entry.name),
    ).toEqual(["German Reich"]);
    expect(
      filterDiplomacy(entries, "majors", "").map((entry) => entry.name),
    ).toEqual(["France", "Italy", "Poland"]);
    expect(filterDiplomacy(entries, "all", "")).toHaveLength(5);
    expect(DIPLOMACY_FILTERS).toEqual(["war", "neighbors", "majors", "all"]);
  });

  it("searches by name, code and ideology, ignoring case and space", () => {
    expect(
      filterDiplomacy(entries, "all", "  alb ").map((entry) => entry.name),
    ).toEqual(["Albania"]);
    expect(
      filterDiplomacy(entries, "all", "ita").map((entry) => entry.name),
    ).toEqual(["Italy"]);
    expect(
      filterDiplomacy(entries, "all", "democratic").map((entry) => entry.name),
    ).toEqual(["France"]);
    expect(filterDiplomacy(entries, "all", "zzz")).toEqual([]);
  });

  it("falls back to initials when the mod has no country of that name", () => {
    const unknown = countryEntries([
      source({ name: "Free City", country: null, color: "" }),
    ])[0];
    expect(unknown.code).toBe("FRE");
    expect(unknown.ideology).toBe("");
    expect(unknown.major).toBe(false);
    expect(unknown.color).toBe("#666666");
  });
});

describe("the politics summary", () => {
  it("pairs the country's numbers with the war's", () => {
    const entries = countryEntries([me, ally, enemy, neutral]);
    expect(
      politicsSummary({
        population: 41_000_000,
        manpower: 82_000,
        gold: 1_250,
        factories: 12,
        cities: 7,
        entries,
      }),
    ).toEqual({
      population: 41_000_000,
      manpower: 82_000,
      gold: 1_250,
      factories: 12,
      cities: 7,
      wars: 1,
      allies: 1,
    });
  });
});
