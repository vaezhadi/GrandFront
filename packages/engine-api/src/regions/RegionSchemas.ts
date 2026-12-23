import { z } from "zod";

/**
 * The files of a mod folder (`mods/<mod>/`), as described in mods/README.md:
 * the regions of a map (`regions.json`) and a scenario played on them
 * (`scenario_1936.json`). Countries and regions exist only in those files;
 * nothing in the engine or the client names one.
 */

export const Continents = [
  "Europe",
  "Asia",
  "Africa",
  "North America",
  "South America",
  "Oceania",
] as const;
export type Continent = (typeof Continents)[number];

/** The map's elevation classes (TerrainType), as a region's dominant one. */
export const RegionTerrains = ["plains", "highland", "mountain"] as const;
export type RegionTerrain = (typeof RegionTerrains)[number];

export const Ideologies = [
  "democratic",
  "fascist",
  "communist",
  "neutral",
] as const;
export type Ideology = (typeof Ideologies)[number];

/** Lower-case words joined by underscores: `east_prussia`. */
export const RegionIdSchema = z
  .string()
  .max(64)
  .regex(/^[a-z0-9]+(?:_[a-z0-9]+)*$/);

export const RegionSchema = z.object({
  id: RegionIdSchema,
  name: z.string().min(1).max(64),
  continent: z.enum(Continents),
  terrain: z.enum(RegionTerrains),
  /** Land tiles, not counting rivers and lakes inside the region. */
  tileCount: z.number().int().positive(),
  /** Middle of the region's land in tiles; always a tile of the region. */
  centroid: z.object({
    x: z.number().int().nonnegative(),
    y: z.number().int().nonnegative(),
  }),
  /** Regions sharing a land (or river) border. */
  neighbors: z.array(RegionIdSchema),
  /** Regions reached over a strait or sea lane. */
  seaCrossings: z.array(RegionIdSchema),
  basePopulation: z.number().int().nonnegative(),
});
export type Region = z.infer<typeof RegionSchema>;

/**
 * `regions.json`. The order matters: value n in `region-grid.bin` is the
 * region at index n - 1, and 0 is no region.
 */
export const RegionsFileSchema = z.array(RegionSchema).min(1).max(65535);

export const CountryCodeSchema = z.string().regex(/^[A-Z][A-Z0-9]{2}$/);

export const ScenarioCountrySchema = z.object({
  code: CountryCodeSchema,
  name: z.string().min(1).max(64),
  /** File name in resources/flags, without `.svg`. */
  flag: z.string().min(1).max(64),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  ideology: z.enum(Ideologies),
  /** The country this one is a dominion, protectorate or puppet of. */
  overlord: CountryCodeSchema.optional(),
  /** A power the country picker offers first. */
  major: z.boolean().optional(),
  capitalRegionId: RegionIdSchema,
  ownedRegionIds: z.array(RegionIdSchema).min(1),
});
export type ScenarioCountry = z.infer<typeof ScenarioCountrySchema>;

const MINUTES_PER_DAY = 24 * 60;

export const ScenarioSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(64),
  /** Folder in resources/maps the regions were generated from. */
  map: z.string().min(1).max(64),
  startDate: z.iso.date(),
  ticksPerDay: z
    .number()
    .int()
    .min(1)
    .max(MINUTES_PER_DAY)
    .refine((ticks) => MINUTES_PER_DAY % ticks === 0, {
      error: "ticksPerDay must split a day into whole minutes",
    }),
  countries: z.array(ScenarioCountrySchema).min(1).max(65535),
});
export type Scenario = z.infer<typeof ScenarioSchema>;
