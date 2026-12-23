/**
 * Divisions and battles, as the engine simulates them and the client shows
 * them.
 *
 * A division group is a stack of divisions of one template under one flag at
 * one tile: the badge a player sees and clicks. The engine keeps the truth of
 * it (fatigue, strength, where it stands, what it is doing) and sends it as a
 * `Division` update each tick; the client only renders what it is told.
 *
 * A battle is two sides on one front. `score` is the attacker's share of the
 * fighting, 0–100, and `modifiers` is why: the same list, one entry per
 * modifier in play, that the combat calculation multiplies into the score. A
 * battle's breakdown panel is therefore not a story about the calculation, it
 * is the calculation.
 */

import type { FatigueRules } from "../regions/RegionSchemas";
import type { TileRef } from "./GameMap";
import type { PlayerID } from "./GameTypes";

/** What a division group is doing this tick. */
export type DivisionPosture = "hold" | "attack" | "move";

/** The fatigue ladder: no skull, then white, yellow, red. */
export type SkullStage = 0 | 1 | 2 | 3;

export const SKULL_STAGE_NAMES = [
  "Fresh",
  "White skull",
  "Yellow skull",
  "Red skull",
] as const;

/** How a division group stands on the map, for the HUD. */
export interface DivisionView {
  id: number;
  /** The player whose flag it wears. */
  owner: PlayerID;
  /** The template's id in the mod's `divisions.json`. */
  template: string;
  /** Divisions in the group. */
  count: number;
  /** Where the badge sits. */
  tile: TileRef;
  /** 0–`fatigue.max`. */
  fatigue: number;
  skull: SkullStage;
  posture: DivisionPosture;
  /** Where it was ordered, while marching. */
  target: TileRef | null;
  /** Men left in the group, as a share of a full group (0–1). */
  strength: number;
}

/** One entry of a battle's breakdown: an advantage when positive. */
export interface BattleModifier {
  /** Whose power it changes. */
  side: "attacker" | "defender";
  /** What it is, in words, e.g. "Mountain Defence". */
  label: string;
  /** The share of that side's power it adds or removes (0.2 = +20%). */
  percent: number;
}

/** What both sides of an engagement need to know to draw it. */
export interface BattleView {
  id: number;
  /** The middle of the contested border: where the bubble sits. */
  tile: TileRef;
  attacker: PlayerID;
  defender: PlayerID;
  /** The attacker's share of the fighting, 0–100. */
  score: number;
  /** Who the line is currently moving for. */
  pushing: "attacker" | "defender" | "neither";
  attackerDivisions: number;
  defenderDivisions: number;
  /** Why the score is what it is. */
  modifiers: BattleModifier[];
  /** Tiles the winner took this tick. */
  tilesTaken: number;
}

/** The stage a fatigue value is in. */
export function skullStageOf(
  fatigue: number,
  rules: Pick<FatigueRules, "whiteAt" | "yellowAt" | "redAt">,
): SkullStage {
  if (fatigue >= rules.redAt) return 3;
  if (fatigue >= rules.yellowAt) return 2;
  if (fatigue >= rules.whiteAt) return 1;
  return 0;
}

/** A division at this stage still attacks (yellow and red are locked). */
export function canAttackAtStage(stage: SkullStage): boolean {
  return stage < 2;
}
