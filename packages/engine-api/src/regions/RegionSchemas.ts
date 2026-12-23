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
  maxStrength: z.number().positive().max(1000),
  softAttack: z.number().positive(),
  defense: z.number().positive(),
  /** A region's worth of ground per tick, as the map's scale reads it. */
  speed: z.number().positive(),
  terrainModifiers: TerrainModifiersSchema,
});
export type DivisionTemplate = z.infer<typeof DivisionTemplateSchema>;

/** A modifier per terrain class: what fighting on that ground does to a side. */
export const TerrainProfileSchema = z.object({
  plains: z.number().min(-1).max(4),
  highland: z.number().min(-1).max(4),
  mountain: z.number().min(-1).max(4),
});
export type TerrainProfile = z.infer<typeof TerrainProfileSchema>;

/**
 * The three skull stages, as the fatigue meter reads them: below `whiteAt` a
 * division is fresh, below `yellowAt` it shows a white skull, below `redAt` a
 * yellow one, and from `redAt` on a red one.
 *
 * The stage penalties are shares of the side's power, not multipliers: white
 * `0.10` costs a tenth of a side's attack. `yellowAttack` and `redAttack` are
 * 1, a full lock — a division at yellow or worse adds no offensive power at
 * all until it has rested, which is the rule that makes a spent army a
 * defensive one.
 */
export const FatigueRulesSchema = z.object({
  /** Fatigue a division takes per tick of active combat. */
  perTickInBattle: z.number().min(0).max(50),
  /** Multipliers on that gain, by the ground the fight is on. */
  terrainGain: TerrainProfileSchema,
  /** Multiplier for the side being pushed back (losing) the battle. */
  losingMultiplier: z.number().min(1).max(10),
  /** The meter's full value. */
  max: z.number().min(1).max(100),
  whiteAt: z.number().min(1).max(100),
  yellowAt: z.number().min(1).max(100),
  redAt: z.number().min(1).max(100),
  /**
   * Fatigue is shared along a front: a division's gain scales with
   * `enemyDivisions / ownDivisions`, clamped to this range. Reinforcements
   * therefore slow everyone's fatigue, and a thin line burns out fast.
   */
  reinforcementMinShare: z.number().min(0.01).max(1),
  reinforcementMaxShare: z.number().min(1).max(20),
  /** Ticks of rest that clear the whole meter: a day at 4 ticks a day. */
  restTicks: z.number().min(1).max(60),
  /** Stage penalties, as shares of the side's attack and defence. */
  whiteAttack: z.number().min(0).max(1),
  whiteDefense: z.number().min(0).max(1),
  yellowAttack: z.number().min(0).max(1),
  yellowDefense: z.number().min(0).max(1),
  /** The pure-defence buff a yellow division gets when it is not attacking. */
  yellowPureDefenseBonus: z.number().min(0).max(1),
  redAttack: z.number().min(0).max(1),
  redDefense: z.number().min(0).max(1),
});
export type FatigueRules = z.infer<typeof FatigueRulesSchema>;

/**
 * How a battle is scored and how far its winner moves the line.
 *
 * Every entry is a share of a side's power: the side's total is its base
 * power times `1 + sum of its modifiers`, so the numbers in a battle's
 * breakdown are the numbers the push is made of.
 */
export const PushRulesSchema = z.object({
  /** The attacker's share of the battle at or above which the line moves. */
  pushThreshold: z.number().min(50).max(100),
  /** Tiles the winner takes per tick at an overwhelming advantage. */
  maxPushTilesPerTick: z.number().int().min(1).max(64),
  /** Tiles from the front a division joins the fighting at. */
  frontRadius: z.number().int().min(1).max(512),
  /** Ticks between border rescans of a front. */
  frontRefreshTicks: z.number().int().min(1).max(60),
  /** Share of a two-directional attack's power each extra direction adds. */
  flankBonus: z.number().min(0).max(1),
  maxDirections: z.number().int().min(1).max(8),
  /** How much of the division-count ratio becomes a superiority modifier. */
  superiorityWeight: z.number().min(0).max(2),
  superiorityCap: z.number().min(0).max(1),
  /** Support a city (or factory) within the radius gives its holder's side. */
  citySupportRadius: z.number().int().min(0).max(256),
  citySupportBonus: z.number().min(0).max(1),
  factorySupportRadius: z.number().int().min(0).max(256),
  factorySupportBonus: z.number().min(0).max(1),
  /** Below this share of the enemy's divisions a side counts as outnumbered. */
  outnumberedBelow: z.number().min(0).max(1),
  outnumberedPenalty: z.number().min(0).max(1),
  /** Terrain around a front: bonus to the defender, penalty to the attacker. */
  terrainDefense: TerrainProfileSchema,
  terrainAttack: TerrainProfileSchema,
  /** Strength (share of full) lost per tick of battle, split by outcome. */
  attritionPerTick: z.number().min(0).max(0.5),
  /** Men one division takes from the pool, as a share of `manpowerCost`. */
  strengthRecoveryPerTick: z.number().min(0).max(0.5),
  /** Tiles a division crosses per tick, before its template's speed. */
  moveTilesPerTick: z.number().int().min(1).max(32),
  /** An AI front attacks once it has this many times the enemy's divisions. */
  aiAttackSuperiority: z.number().min(1).max(20),
});
export type PushRules = z.infer<typeof PushRulesSchema>;

/**
 * The combat constants of a mod. They are data like the templates are: a mod
 * that wants slower battles, a harsher skull ladder or a cheaper landing
 * changes them here, and the engine has no opinion of its own.
 */
export const CombatRulesSchema = z.object({
  /** Attack multiplier for a landing over a sea crossing. */
  navalLandingPenalty: z.number().min(0).max(1),
  fatigue: FatigueRulesSchema,
  push: PushRulesSchema,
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
