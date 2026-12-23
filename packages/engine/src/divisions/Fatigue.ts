/**
 * The fatigue ladder: how a division's fatigue moves, and what each stage of
 * the skull ladder costs it.
 *
 * The rules live in the mod (`mods/base/divisions.json`, `rules.fatigue`); this
 * file is only the arithmetic, so the balance can be tuned without touching it.
 *
 * Four things drive fatigue, all of them in the data:
 *
 * - **Time in battle.** Every tick of fighting adds a base amount.
 * - **Ground.** Mountains and highland add it faster than plains.
 * - **Losing.** The side being pushed back burns out faster.
 * - **Load sharing.** The gain is multiplied by `enemy / own` divisions on the
 *   front (clamped), so rushing reinforcements into a collapsing sector makes
 *   every division there gain less, and a thin line gains more.
 *
 * Out of battle fatigue falls at `max / restTicks` a tick, so a spent division
 * is clean again after one day of rest — the same four ticks that clear the
 * yellow skull's attack lock.
 */

import type { SkullStage } from "@openfront/engine-api/game/Divisions";
import { skullStageOf } from "@openfront/engine-api/game/Divisions";
import type {
  FatigueRules,
  TerrainProfile,
} from "@openfront/engine-api/regions/RegionSchemas";

/** The ground classes a front can be fought on, as the templates name them. */
export type CombatTerrain = keyof TerrainProfile;

export const COMBAT_TERRAINS: readonly CombatTerrain[] = [
  "plains",
  "highland",
  "mountain",
];

export function isCombatTerrain(value: string): value is CombatTerrain {
  return (COMBAT_TERRAINS as readonly string[]).includes(value);
}

export interface FatigueTick {
  /** Divisions this side has on the front, engaged or not. */
  ownDivisions: number;
  /** Divisions the other side has on it. */
  enemyDivisions: number;
  /** This side is losing the battle this tick. */
  losing: boolean;
  /** This side is fighting this tick: attacking, or holding against one. */
  inBattle: boolean;
}

/**
 * How much of the fighting one division carries: `enemy / own`, clamped. Above
 * one means outnumbered (more fatigue each), below one means the load is
 * shared between reinforcements.
 */
export function loadShare(
  rules: FatigueRules,
  ownDivisions: number,
  enemyDivisions: number,
): number {
  if (ownDivisions <= 0) return rules.reinforcementMaxShare;
  const share = enemyDivisions / ownDivisions;
  return Math.min(
    rules.reinforcementMaxShare,
    Math.max(rules.reinforcementMinShare, share),
  );
}

/** Fatigue one division gains this tick at that ground, on that front. */
export function fatigueGain(
  rules: FatigueRules,
  terrain: CombatTerrain,
  tick: FatigueTick,
): number {
  const ground = rules.terrainGain[terrain];
  const losing = tick.losing ? rules.losingMultiplier : 1;
  const share = loadShare(rules, tick.ownDivisions, tick.enemyDivisions);
  return rules.perTickInBattle * ground * losing * share;
}

/** Fatigue recovered per tick out of battle: a full meter in `restTicks`. */
export function recoveryPerTick(rules: FatigueRules): number {
  return rules.max / rules.restTicks;
}

/** Where this division's fatigue is after a tick. */
export function fatigueOverTick(
  fatigue: number,
  rules: FatigueRules,
  terrain: CombatTerrain,
  tick: FatigueTick,
): number {
  const next = tick.inBattle
    ? fatigue + fatigueGain(rules, terrain, tick)
    : fatigue - recoveryPerTick(rules);
  return Math.min(rules.max, Math.max(0, next));
}

/** The skull stage a fatigue value shows. */
export function stageOf(fatigue: number, rules: FatigueRules): SkullStage {
  return skullStageOf(fatigue, rules);
}

/** A division that has rested for the full rest period is fresh again. */
export function isRested(fatigue: number, rules: FatigueRules): boolean {
  return fatigue < rules.whiteAt;
}
