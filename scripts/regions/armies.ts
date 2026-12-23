// The army a country starts the 1936 scenario with: how strong it is and
// where its divisions stand. Deterministic like everything else here — the
// same regions and the same `major` flags always give the same divisions.
import type {
  DivisionDeployment,
  Region,
  ScenarioCountry,
} from "@openfront/engine-api/regions/RegionSchemas";

/** A major power's army, before any region is looked at. */
const MAJOR_BASE = 14;
/** A minor country's army: the two divisions a small state can field. */
const MINOR_BASE = 2;
const MAJOR_CAP = 40;
const MINOR_CAP = 8;

/**
 * How many divisions a country fields: majors scale with the ground they
 * hold, minors with a smaller fraction of it, so Poland can hold its border
 * while Luxembourg fields a token force.
 */
export function armySize(country: ScenarioCountry): number {
  const regions = country.ownedRegionIds.length;
  if (country.major === true) {
    return Math.min(MAJOR_CAP, MAJOR_BASE + Math.ceil(regions / 2));
  }
  return Math.min(MINOR_CAP, MINOR_BASE + Math.floor(regions / 4));
}

/**
 * The divisions of a country in 1936:
 *
 * - about a third of the army garrisons the capital;
 * - armor (majors only) sits on a plains border, where it is worth most;
 * - the rest line the borders, mountaineers in the hills and mountains, the
 *   infantry everywhere else, dealt out round-robin so no border is bare.
 */
export function startingDivisions(
  country: ScenarioCountry,
  byId: ReadonlyMap<string, Region>,
): DivisionDeployment[] {
  const size = armySize(country);
  const owned = country.ownedRegionIds
    .map((id) => byId.get(id))
    .filter((region): region is Region => region !== undefined)
    .sort((a, b) => a.id.localeCompare(b.id));
  if (owned.length === 0) return [];

  const capital = byId.get(country.capitalRegionId) ?? owned[0];
  const borders = owned.filter((region) =>
    region.neighbors.some((id) => !country.ownedRegionIds.includes(id)),
  );

  const capitalInfantry = Math.max(1, Math.ceil(size * 0.35));
  const armor =
    country.major === true ? Math.max(1, Math.round(size * 0.15)) : 0;
  const field = Math.max(0, size - capitalInfantry - armor);

  const counts = new Map<string, DivisionDeployment>();
  const deploy = (template: string, regionId: string, count: number) => {
    if (count <= 0) return;
    const key = `${template}:${regionId}`;
    const entry = counts.get(key);
    if (entry === undefined) {
      counts.set(key, { template, count, regionId });
    } else {
      entry.count += count;
    }
  };

  deploy("infantry", capital.id, capitalInfantry);

  // Armor wants open ground: the first plains border of the country, or its
  // capital if it borders nobody.
  const plainsBorder =
    borders.find((region) => region.terrain === "plains") ?? capital;
  deploy("armor", plainsBorder.id, armor);

  // The rest of the army holds the borders, one division at a time, so a
  // country with more borders than divisions still covers every one of them.
  const posts = borders.length > 0 ? borders : [capital];
  for (let i = 0; i < field; i++) {
    const region = posts[i % posts.length];
    const template =
      region.terrain === "mountain" || region.terrain === "highland"
        ? "mountaineer"
        : "infantry";
    deploy(template, region.id, 1);
  }

  return [...counts.values()].sort(
    (a, b) =>
      a.regionId.localeCompare(b.regionId) ||
      a.template.localeCompare(b.template),
  );
}
