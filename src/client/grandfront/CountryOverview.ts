/**
 * The country menu's data, apart from its DOM.
 *
 * Everything here is a pure function over plain values: which country a player
 * is in the mod's scenario, how the two stand to each other, and what the
 * diplomacy list shows for a filter and a search box. Keeping it out of the
 * Lit component is what lets it be tested in the node suite, where a jsdom
 * player view would not go.
 *
 * War is OpenFront's own notion — a player who has targeted another — not a
 * new state machine: the menu issues the same orders clicking a country's
 * ground does (`DoTargetPlayerEvent`, `DoRequestAllianceEvent`,
 * `DoBreakAllianceEvent`) and reads back what the game already knows.
 */

/** How the watching player stands to a country. */
export type Relation = "me" | "ally" | "war" | "neutral";

/** One row of the diplomacy list. */
export interface CountryEntry {
  /** The player's id, as a string for use as a key. */
  id: string;
  /** Player display name — the scenario country's name in a 1936 game. */
  name: string;
  /** The scenario's three-letter code, or the name's initials without one. */
  code: string;
  /** Territory colour, as `#rrggbb`. */
  color: string;
  /**
   * The scenario country's flag stem (`resources/flags/<flag>.svg`), or
   * null for a player the mod does not know. Mod data, never hardcoded:
   * surfaces resolve it through `flagUrl`.
   */
  flag: string | null;
  /** The scenario country's ideology, or "" for a player the mod lacks. */
  ideology: string;
  /** A power the picker offers first. */
  major: boolean;
  /** The country shares a land border or a sea crossing with the player. */
  neighbor: boolean;
  relation: Relation;
  /** Tiles its ground covers right now. */
  tiles: number;
}

/** A player, as the menu can see it, before the scenario is joined on. */
export interface CountrySource {
  id: string;
  name: string;
  color: string;
  tiles: number;
  me: boolean;
  allied: boolean;
  atWar: boolean;
  /** The scenario country of the same name, if the mod has one. */
  country: {
    code: string;
    ideology: string;
    major?: boolean;
    /** The mod's flag stem for this country, when it declares one. */
    flag?: string | null;
  } | null;
  neighbor: boolean;
}

/** Which slice of the world the diplomacy list is showing. */
export type DiplomacyFilter = "war" | "neighbors" | "majors" | "all";

export const DIPLOMACY_FILTERS: readonly DiplomacyFilter[] = [
  "war",
  "neighbors",
  "majors",
  "all",
];

/** What a filter says on its button. */
export const FILTER_LABELS: Record<DiplomacyFilter, string> = {
  war: "At War",
  neighbors: "Neighbors",
  majors: "Majors",
  all: "All",
};

/**
 * How two players stand to one another. The watching player is "me" even if
 * they are somehow allied with themselves; war outranks an alliance, because a
 * betrayed alliance is a war the menu must not hide.
 */
export function relationOf(flags: {
  me: boolean;
  allied: boolean;
  atWar: boolean;
}): Relation {
  if (flags.me) return "me";
  if (flags.atWar) return "war";
  if (flags.allied) return "ally";
  return "neutral";
}

/** The player list joined to the scenario, one entry each, me first. */
export function countryEntries(sources: CountrySource[]): CountryEntry[] {
  return sources
    .map((source): CountryEntry => ({
      id: source.id,
      name: source.name,
      code: source.country?.code ?? source.name.slice(0, 3).toUpperCase(),
      color: source.color || "#666666",
      flag: source.country?.flag ?? null,
      ideology: source.country?.ideology ?? "",
      major: source.country?.major === true,
      neighbor: source.neighbor,
      relation: relationOf({
        me: source.me,
        allied: source.allied,
        atWar: source.atWar,
      }),
      tiles: source.tiles,
    }))
    .sort((a, b) => {
      // Me, then the wars, then allies, then by the ground held.
      const order: Record<Relation, number> = {
        me: 0,
        war: 1,
        ally: 2,
        neutral: 3,
      };
      const byRelation = order[a.relation] - order[b.relation];
      if (byRelation !== 0) return byRelation;
      if (b.tiles !== a.tiles) return b.tiles - a.tiles;
      return a.name.localeCompare(b.name);
    });
}

/** The rows a filter and a search box leave. */
export function filterDiplomacy(
  entries: readonly CountryEntry[],
  filter: DiplomacyFilter,
  query: string,
): CountryEntry[] {
  const needle = query.trim().toLowerCase();
  return entries.filter((entry) => {
    if (filter === "war" && entry.relation !== "war") return false;
    if (filter === "neighbors" && !entry.neighbor) return false;
    if (filter === "majors" && !entry.major) return false;
    if (needle === "") return true;
    return (
      entry.name.toLowerCase().includes(needle) ||
      entry.code.toLowerCase().includes(needle) ||
      entry.ideology.toLowerCase().includes(needle)
    );
  });
}

/** Countries the player is at war with. */
export function warsOf(entries: readonly CountryEntry[]): CountryEntry[] {
  return entries.filter((entry) => entry.relation === "war");
}

/** Countries allied with the player. */
export function alliesOf(entries: readonly CountryEntry[]): CountryEntry[] {
  return entries.filter((entry) => entry.relation === "ally");
}

/**
 * The headline numbers of the politics tab: the country's own, plus the two
 * counts that say how the war is going.
 */
export interface PoliticsSummary {
  population: number;
  manpower: number;
  gold: number;
  factories: number;
  cities: number;
  wars: number;
  allies: number;
}

export function politicsSummary(values: {
  population: number;
  manpower: number;
  gold: number;
  factories: number;
  cities: number;
  entries: readonly CountryEntry[];
}): PoliticsSummary {
  return {
    population: values.population,
    manpower: values.manpower,
    gold: values.gold,
    factories: values.factories,
    cities: values.cities,
    wars: warsOf(values.entries).length,
    allies: alliesOf(values.entries).length,
  };
}
