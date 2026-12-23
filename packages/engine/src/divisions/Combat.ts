/**
 * The HOI4-style combat calculation: who is winning a front, by how much, and
 * why — as a score and a list of modifiers that a player can read.
 *
 * Nothing here touches the game: give it the two sides' divisions, the ground
 * and the mod's rules and it returns the outcome. `DivisionExecution` runs it
 * once per front per tick and uses the score to move the front's tiles, so the
 * pixel push and the breakdown panel are the same numbers.
 *
 * How the score is built:
 *
 * - **Base power.** Each division group adds `count × (softAttack | defense) ×
 *   strength × its template's terrain modifier`, with its skull stage applied
 *   to that group alone. A yellow or red group adds nothing on the attack (it
 *   is locked, see `mods/README.md`) but still counts for the defence, at a
 *   penalty.
 * - **Side-wide modifiers.** Division superiority, flanking directions, the
 *   ground, a landing, city and factory support, and being outnumbered. Each
 *   is a share from the rules and each is listed in the breakdown.
 *
 * A side's power is its base power times `1 + sum of its side-wide shares`,
 * floored at zero. The score is the attacker's share of the two, 0–100, so the
 * same battle reads as one number for both players.
 */

import type {
  BattleModifier,
  SkullStage,
} from "@openfront/engine-api/game/Divisions";
import type { CombatRules } from "@openfront/engine-api/regions/RegionSchemas";
import type { CombatTerrain } from "./Fatigue";

/** One stack of divisions of a single template, as the calculation sees it. */
export interface CombatGroup {
  /** The template's id, for the record. */
  templateID: string;
  count: number;
  softAttack: number;
  defense: number;
  /** 0–1: the share of a full group's men it still has. */
  strength: number;
  fatigue: number;
  skull: SkullStage;
  /** The template's multiplier for this ground. */
  terrainModifier: number;
}

export interface CombatSide {
  groups: CombatGroup[];
  /** Cities of this side within support range of the front. */
  cities: number;
  /** Factories of this side within support range of the front. */
  factories: number;
  /** Directions the attack comes from: 1 is a single axis. */
  directions: number;
  /** The attack crosses water (a landing, or over a strait). */
  seaCrossing: boolean;
}

export interface CombatInput {
  rules: CombatRules;
  terrain: CombatTerrain;
  attacker: CombatSide;
  defender: CombatSide;
}

export interface CombatOutcome {
  /** The attacker's share of the fighting, 0–100. */
  score: number;
  attackerPower: number;
  defenderPower: number;
  pushing: "attacker" | "defender" | "neither";
  /** Tiles the winner takes this tick, from `0` to the rules' maximum. */
  tilesPerTick: number;
  attackerDivisions: number;
  defenderDivisions: number;
  /** Why the score is what it is: advantages positive, deficits negative. */
  modifiers: BattleModifier[];
}

/** Divisions in a side, engaged or not. */
export function divisionCount(side: CombatSide): number {
  let total = 0;
  for (const group of side.groups) total += group.count;
  return total;
}

/** The share of its attack a group keeps at its stage: yellow and red are 0. */
export function attackFactor(
  fatigueRules: CombatRules["fatigue"],
  stage: SkullStage,
): number {
  switch (stage) {
    case 0:
      return 1;
    case 1:
      return 1 - fatigueRules.whiteAttack;
    case 2:
      return 1 - fatigueRules.yellowAttack;
    case 3:
      return 1 - fatigueRules.redAttack;
  }
}

/** The share of its defence a group keeps at its stage. */
export function defenseFactor(
  fatigueRules: CombatRules["fatigue"],
  stage: SkullStage,
): number {
  switch (stage) {
    case 0:
      return 1;
    case 1:
      return 1 - fatigueRules.whiteDefense;
    case 2:
      return 1 - fatigueRules.yellowDefense;
    case 3:
      return 1 - fatigueRules.redDefense;
  }
}

type SideRole = "attacker" | "defender";

interface SidePower {
  base: number;
  /** The side-wide shares, in the order they are listed. */
  modifiers: BattleModifier[];
  /** Sum of those shares: the side-wide multiplier is `1 + sum`. */
  share: number;
  divisions: number;
}

/**
 * Base power plus the side-wide modifiers. `side` is whichever of the two the
 * caller is pricing; the skull lines are reported separately because they are
 * applied per group.
 */
function priceSide(
  role: SideRole,
  side: CombatSide,
  other: CombatSide,
  input: CombatInput,
): SidePower {
  const { rules, terrain } = input;
  const push = rules.push;
  const modifiers: BattleModifier[] = [];
  let base = 0;
  const defended = role === "defender";

  for (const group of side.groups) {
    const per = defended
      ? group.defense * defenseFactor(rules.fatigue, group.skull)
      : group.softAttack * attackFactor(rules.fatigue, group.skull);
    base += group.count * per * group.terrainModifier * group.strength;
  }

  const own = divisionCount(side);
  const enemy = divisionCount(other);

  // Division superiority: the count ratio in this side's favour.
  if (own > 0 && enemy > 0) {
    const ratio = own / enemy;
    const share = clamp(
      (ratio - 1) * push.superiorityWeight,
      -push.superiorityCap,
      push.superiorityCap,
    );
    if (Math.abs(share) > 1e-9) {
      modifiers.push(
        share > 0
          ? { side: role, label: "Division Superiority", percent: share }
          : {
              side: role,
              label: "Outnumbered / Low Reinforcements",
              percent: share,
            },
      );
    }
  } else if (own > 0) {
    modifiers.push({
      side: role,
      label: "Uncontested Front",
      percent: push.superiorityCap,
    });
  }

  if (defended) {
    const bonus = push.terrainDefense[terrain];
    if (bonus > 0) {
      modifiers.push({
        side: role,
        label: `${terrainName(terrain)} Defence`,
        percent: bonus,
      });
    }
  } else {
    const penalty = push.terrainAttack[terrain];
    if (penalty > 0) {
      modifiers.push({
        side: role,
        label: `${terrainName(terrain)} Attack Penalty`,
        percent: -penalty,
      });
    }
    if (side.directions > 1) {
      const flank =
        Math.min(side.directions - 1, push.maxDirections - 1) * push.flankBonus;
      if (flank > 0) {
        modifiers.push({
          side: role,
          label: `Flanking (${side.directions} directions)`,
          percent: flank,
        });
      }
    }
    if (side.seaCrossing && rules.navalLandingPenalty > 0) {
      modifiers.push({
        side: role,
        label: "Naval Landing",
        percent: -rules.navalLandingPenalty,
      });
    }
  }

  if (side.cities > 0 && push.citySupportBonus > 0) {
    modifiers.push({
      side: role,
      label: side.cities > 1 ? `City Support (${side.cities})` : "City Support",
      percent: push.citySupportBonus,
    });
  }
  if (side.factories > 0 && push.factorySupportBonus > 0) {
    modifiers.push({
      side: role,
      label:
        side.factories > 1
          ? `Factory Support (${side.factories})`
          : "Factory Support",
      percent: push.factorySupportBonus,
    });
  }

  if (enemy > 0 && own < enemy * push.outnumberedBelow) {
    modifiers.push({
      side: role,
      label: "Outnumbered / Low Reinforcements",
      percent: -push.outnumberedPenalty,
    });
  }

  let share = 0;
  for (const modifier of modifiers) share += modifier.percent;
  return { base, modifiers, share, divisions: own };
}

/** What each stage is called on the attack and on the defence. */
const STAGE_LABELS: Record<SkullStage, { attack: string; defense: string }> = {
  0: { attack: "", defense: "" },
  1: { attack: "White-Skull Fatigue", defense: "White-Skull Fatigue" },
  2: {
    attack: "Yellow-Skull Offensive Lock",
    defense: "Yellow-Skull Fatigue",
  },
  3: { attack: "Red-Skull Exhaustion", defense: "Red-Skull Exhaustion" },
};

function stageShare(
  fatigueRules: CombatRules["fatigue"],
  role: SideRole,
  stage: SkullStage,
): number {
  if (stage === 0) return 0;
  if (role === "attacker") {
    return stage === 1
      ? fatigueRules.whiteAttack
      : stage === 2
        ? fatigueRules.yellowAttack
        : fatigueRules.redAttack;
  }
  return stage === 1
    ? fatigueRules.whiteDefense
    : stage === 2
      ? fatigueRules.yellowDefense
      : fatigueRules.redDefense;
}

/** One line per skull stage present, so the panel names what each stack costs. */
function skullModifiers(
  role: SideRole,
  side: CombatSide,
  rules: CombatRules,
): BattleModifier[] {
  const stages = new Set<SkullStage>();
  for (const group of side.groups) {
    if (group.count > 0) stages.add(group.skull);
  }
  const lines: BattleModifier[] = [];
  for (const stage of [1, 2, 3] as const) {
    if (!stages.has(stage)) continue;
    const share = stageShare(rules.fatigue, role, stage);
    if (share <= 0) continue;
    lines.push({
      side: role,
      label:
        role === "attacker"
          ? STAGE_LABELS[stage].attack
          : STAGE_LABELS[stage].defense,
      percent: -share,
    });
  }
  // A yellow division that is only holding gains the pure-defence buff; on the
  // attack the same stage is a lock, so the two never both apply to one side.
  if (
    role === "defender" &&
    stages.has(2) &&
    rules.fatigue.yellowPureDefenseBonus > 0
  ) {
    lines.push({
      side: role,
      label: "Yellow-Skull Pure Defence Buff",
      percent: rules.fatigue.yellowPureDefenseBonus,
    });
  }
  return lines;
}

function terrainName(terrain: CombatTerrain): string {
  return terrain === "plains"
    ? "Plain"
    : terrain === "highland"
      ? "Highland"
      : "Mountain";
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** The battle: the score, the push it buys, and the breakdown. */
export function resolveCombat(input: CombatInput): CombatOutcome {
  const attacker = priceSide("attacker", input.attacker, input.defender, input);
  const defender = priceSide("defender", input.defender, input.attacker, input);

  const attackerPower = Math.max(
    0,
    attacker.base * Math.max(0, 1 + attacker.share),
  );
  const defenderPower = Math.max(
    0,
    defender.base * Math.max(0, 1 + defender.share),
  );

  const total = attackerPower + defenderPower;
  const score = total <= 0 ? 50 : (100 * attackerPower) / total;

  const push = input.rules.push;
  // The two thresholds meet at an even fight: an attacker advances at the
  // threshold, a defender once it is past the same margin the other way, and
  // anything between the two is a line that holds. The epsilon keeps an exact
  // draw (infantry against infantry is 12 attack against 18 defence) from
  // falling through a rounding error.
  let pushing: CombatOutcome["pushing"] = "neither";
  if (score >= push.pushThreshold) pushing = "attacker";
  else if (score <= 100 - push.pushThreshold - 1e-9) pushing = "defender";

  const margin = Math.abs(score - 50) / 50;
  const tilesPerTick =
    pushing === "neither"
      ? 0
      : Math.max(1, Math.round(push.maxPushTilesPerTick * margin));

  const modifiers: BattleModifier[] = [
    ...attacker.modifiers,
    ...skullModifiers("attacker", input.attacker, input.rules),
    ...defender.modifiers,
    ...skullModifiers("defender", input.defender, input.rules),
  ];

  return {
    score,
    attackerPower,
    defenderPower,
    pushing,
    tilesPerTick,
    attackerDivisions: attacker.divisions,
    defenderDivisions: defender.divisions,
    modifiers,
  };
}
