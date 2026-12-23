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

/** A division template's id, as `divisions.json` names it: `armor`. */
export const TemplateIdSchema = z
  .string()
  .min(1)
  .max(32)
  .regex(/^[a-z][a-z0-9_]*$/);

/** How a template fights in each of a region's terrain classes. */
export const TerrainModifiersSchema = z.object({
  plains: z.number().positive().max(4),
  highland: z.number().positive().max(4),
  mountain: z.number().positive().max(4),
});
export type TerrainModifiers = z.infer<typeof TerrainModifiersSchema>;

/** One kind of division a country can field: `mods/<mod>/divisions.json`. */
export const DivisionTemplateSchema = z.object({
  id: TemplateIdSchema,
  name: z.string().min(1).max(64),
  /** Men one division of this template takes from the pool. */
  manpowerCost: z.number().int().positive(),
  maxOrg: z.number().positive().max(1000),
  maxStrength: z.number().positive().max(1000),
  softAttack: z.number().positive(),
  defense: z.number().positive(),
  /** A region's worth of ground per tick, as the map's scale reads it. */
  speed: z.number().positive(),
  terrainModifiers: TerrainModifiersSchema,
});
export type DivisionTemplate = z.infer<typeof DivisionTemplateSchema>;

/**
 * The combat constants of a mod. They are data like the templates are: a mod
 * that wants slower battles or cheaper retreats changes them here, and the
 * engine has no opinion of its own.
 */
export const CombatRulesSchema = z.object({
  /** Attack multiplier for a landing over a sea crossing. */
  navalLandingPenalty: z.number().min(0).max(1),
  /** Attack bonus per extra direction an attack comes from, up to maxDirections. */
  multiDirectionBonus: z.number().min(0).max(1),
  maxDirections: z.number().int().min(1).max(8),
  /** Organization the attacker deals per point of its attack power, per tick. */
  orgDamagePerAttack: z.number().positive(),
  /** Organization the defender deals per point of its defense, per tick. */
  orgDamagePerDefense: z.number().positive(),
  /** Strength lost per point of organization lost: combat breaks a unit first. */
  strengthLossRatio: z.number().min(0).max(1),
  /** Organization an idle division recovers per tick. */
  orgRecoveryPerTick: z.number().positive(),
  /** Strength an idle division recovers per tick. */
  strengthRecoveryPerTick: z.number().min(0),
  /** Ticks a division takes to cross a region, over its speed, at the least. */
  ticksPerRegion: z.number().positive(),
  /** Extra ticks a crossing over a sea link adds. */
  seaCrossingTicks: z.number().int().min(0).max(20),
  /** Extra ticks a move into a mountain region adds. */
  mountainMoveTicks: z.number().int().min(0).max(20),
  /** Divisions a country keeps in a region it attacks from (AI). */
  aiReserveDivisions: z.number().int().min(0).max(20),
});

export type CombatRules = z.infer<typeof CombatRulesSchema>;

/** `mods/<mod>/divisions.json`: the templates and the rules of combat. */
export const DivisionsFileSchema = z.object({
  id: z.string().min(1).max(64),
  templates: z.array(DivisionTemplateSchema).min(1).max(64),
  rules: CombatRulesSchema,
});
export type DivisionsFile = z.infer<typeof DivisionsFileSchema>;

/** `count` divisions of one template, deployed in a region at the start. */
export const DivisionDeploymentSchema = z.object({
  template: TemplateIdSchema,
  count: z.number().int().positive().max(999),
  regionId: RegionIdSchema,
});
export type DivisionDeployment = z.infer<typeof DivisionDeploymentSchema>;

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
  /** The army the country starts the scenario with, by template and region. */
  divisions: z.array(DivisionDeploymentSchema).default([]),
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
  manpowerPerDivision: z.number().int().positive(),
  countries: z.array(ScenarioCountrySchema).min(1).max(65535),
});
export type Scenario = z.infer<typeof ScenarioSchema>;
