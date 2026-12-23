/**
 * The mod's real combat data, as the tests' rules: the same `divisions.json`
 * the game loads, so a balance change is tested against the numbers the game
 * actually uses.
 */

import {
  type CombatRules,
  DivisionsFileSchema,
  type DivisionTemplate,
} from "@openfront/engine-api/regions/RegionSchemas";
import { readFileSync } from "node:fs";

const divisions = DivisionsFileSchema.parse(
  JSON.parse(
    readFileSync(
      new URL("../../mods/base/divisions.json", import.meta.url),
      "utf8",
    ),
  ),
);

export const RULES: CombatRules = divisions.rules;

export const TEMPLATES: readonly DivisionTemplate[] = divisions.templates;

export function template(id: string): DivisionTemplate {
  const found = TEMPLATES.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`no template ${id}`);
  return found;
}
