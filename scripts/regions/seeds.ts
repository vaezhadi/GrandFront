// The regions of each territory (mods/base/source/regions.json) and the named
// sea links between them (mods/base/source/sea-crossings.json).
import {
  Continents,
  RegionIdSchema,
} from "@openfront/engine-api/regions/RegionSchemas";
import { join } from "node:path";
import { z } from "zod";
import { readJson, sourceDir } from "./files";

const RegionSeedsSchema = z.object({
  /** Seeds the noise that makes borders uneven. */
  seed: z.number().int(),
  territories: z.record(
    z.string(),
    z.object({
      continent: z.enum(Continents),
      regions: z
        .array(
          z.object({
            /** Made from the name unless given. */
            id: RegionIdSchema.optional(),
            name: z.string().min(1),
            /** Longitude and latitude the region grows from. */
            at: z.tuple([z.number(), z.number()]),
            population: z.number().int().nonnegative(),
            /** Where it differs from the rest of the territory. */
            continent: z.enum(Continents).optional(),
          }),
        )
        .min(1),
    }),
  ),
});
export type RegionSeeds = z.infer<typeof RegionSeedsSchema>;

export function readRegionSeeds(): RegionSeeds {
  return RegionSeedsSchema.parse(readJson(join(sourceDir, "regions.json")));
}

/** "Île-de-France" -> "ile_de_france" */
export function regionIdOf(name: string): string {
  return RegionIdSchema.parse(
    name
      .replace(/ø/gi, "o")
      .normalize("NFD")
      .replace(/[\u0300-\u036f'’]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, ""),
  );
}

const SeaCrossingsSchema = z.object({
  crossings: z.array(
    z.object({
      name: z.string().min(1),
      links: z.array(z.tuple([RegionIdSchema, RegionIdSchema])).min(1),
    }),
  ),
});
export type NamedCrossing = z.infer<
  typeof SeaCrossingsSchema
>["crossings"][number];

export function readSeaCrossings(): NamedCrossing[] {
  return SeaCrossingsSchema.parse(
    readJson(join(sourceDir, "sea-crossings.json")),
  ).crossings;
}
