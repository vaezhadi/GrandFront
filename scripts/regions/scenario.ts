// Turns mods/base/source/<scenario>.json, where countries hold territories,
// into the scenario file the game reads, where they own regions.
import {
  CountryCodeSchema,
  type Region,
  type Scenario,
  ScenarioCountrySchema,
  ScenarioSchema,
} from "@openfront/engine-api/regions/RegionSchemas";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { startingDivisions } from "./armies";
import { readJson, repoRoot, sourceDir } from "./files";

const ScenarioSourceSchema = ScenarioSchema.omit({ countries: true }).extend({
  countries: z.array(
    ScenarioCountrySchema.omit({
      ownedRegionIds: true,
      divisions: true,
    }).extend({
      code: CountryCodeSchema,
      territories: z.array(z.string()).min(1),
    }),
  ),
});

/**
 * @param regionsOf the region ids of each playable territory
 * @param byId the regions themselves, for the armies the countries start with
 */
export function buildScenario(
  id: string,
  regionsOf: ReadonlyMap<string, readonly string[]>,
  byId: ReadonlyMap<string, Region>,
): Scenario {
  const { countries, ...rest } = ScenarioSourceSchema.parse(
    readJson(join(sourceDir, `${id}.json`)),
  );
  const holder = new Map<string, string>();
  const scenario: Scenario = {
    ...rest,
    countries: countries.map(({ territories, ...country }) => {
      if (!existsSync(join(repoRoot, "resources/flags", `${country.flag}.svg`)))
        throw new Error(`${country.code}: no flag ${country.flag}`);
      const ownedRegionIds = territories.flatMap((territory) => {
        const regions = regionsOf.get(territory);
        if (regions === undefined) {
          throw new Error(`${country.code}: no territory ${territory}`);
        }
        const other = holder.get(territory);
        if (other !== undefined) {
          throw new Error(`${territory}: held by ${other} and ${country.code}`);
        }
        holder.set(territory, country.code);
        return regions;
      });
      const full = { ...country, ownedRegionIds, divisions: [] };
      return { ...full, divisions: startingDivisions(full, byId) };
    }),
  };
  const unclaimed = [...regionsOf.keys()].filter((name) => !holder.has(name));
  if (unclaimed.length > 0) {
    throw new Error(`${id}: nobody holds ${unclaimed.join(", ")}`);
  }
  return ScenarioSchema.parse(scenario);
}
