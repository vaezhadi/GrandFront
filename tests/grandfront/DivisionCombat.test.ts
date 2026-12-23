/**
 * The HOI4-style combat calculation (packages/engine/src/divisions/Combat.ts).
 *
 * These are the numbers behind a battle bubble and its breakdown: the score is
 * the attacker's share of the fighting, the breakdown lists every modifier
 * that went into it, and the push the winner gets follows from the score. The
 * rules are the mod's own, read from `mods/base/divisions.json`.
 */

import type { BattleModifier } from "@openfront/engine-api/game/Divisions";
import { describe, expect, it } from "vitest";
import {
  type CombatGroup,
  type CombatSide,
  divisionCount,
  resolveCombat,
} from "../../packages/engine/src/divisions/Combat";
import { RULES, template } from "./divisionFixtures";

/** A group on the ground the battle is fought on, as the engine sets it up. */
function group(
  id: string,
  count: number,
  overrides: Partial<CombatGroup> & {
    terrain?: "plains" | "highland" | "mountain";
  } = {},
): CombatGroup {
  const tpl = template(id);
  const { terrain = "plains", ...rest } = overrides;
  return {
    templateID: tpl.id,
    count,
    softAttack: tpl.softAttack,
    defense: tpl.defense,
    strength: 1,
    fatigue: 0,
    skull: 0,
    terrainModifier: tpl.terrainModifiers[terrain],
    ...rest,
  };
}

function side(
  groups: CombatGroup[],
  overrides: Partial<CombatSide> = {},
): CombatSide {
  return {
    groups,
    cities: 0,
    factories: 0,
    directions: 1,
    seaCrossing: false,
    ...overrides,
  };
}

const find = (
  modifiers: BattleModifier[],
  label: string,
): BattleModifier | undefined => modifiers.find((m) => m.label === label);

describe("the HOI4-style battle calculation", () => {
  it("holds the line when the forces are equal", () => {
    const outcome = resolveCombat({
      rules: RULES,
      terrain: "plains",
      attacker: side([group("infantry", 4)]),
      defender: side([group("infantry", 4)]),
    });
    // Attacking is the harder job: infantry attacks with 12 and defends with
    // 18, so an even fight reads below the middle and moves nothing.
    expect(outcome.score).toBeLessThan(50);
    expect(outcome.score).toBeCloseTo(100 * (12 / (12 + 18)), 6);
    expect(outcome.pushing).toBe("neither");
    expect(outcome.tilesPerTick).toBe(0);
    expect(outcome.attackerDivisions).toBe(4);
    expect(outcome.defenderDivisions).toBe(4);
  });

  it("gives the stronger attacker the score and the pixels", () => {
    const outcome = resolveCombat({
      rules: RULES,
      terrain: "plains",
      attacker: side([group("infantry", 9)]),
      defender: side([group("infantry", 3)]),
    });
    expect(outcome.score).toBeGreaterThan(RULES.push.pushThreshold);
    expect(outcome.pushing).toBe("attacker");
    expect(outcome.tilesPerTick).toBeGreaterThan(0);
    const superiority = find(outcome.modifiers, "Division Superiority");
    expect(superiority?.side).toBe("attacker");
    expect(superiority!.percent).toBeGreaterThan(0);
  });

  it("hands the score to the defender it outnumbers", () => {
    const outcome = resolveCombat({
      rules: RULES,
      terrain: "plains",
      attacker: side([group("infantry", 2)]),
      defender: side([group("infantry", 8)]),
    });
    expect(outcome.score).toBeLessThan(100 - RULES.push.pushThreshold);
    expect(outcome.pushing).toBe("defender");
    const outnumbered = find(
      outcome.modifiers,
      "Outnumbered / Low Reinforcements",
    );
    expect(outnumbered?.side).toBe("attacker");
    expect(outnumbered!.percent).toBeLessThan(0);
  });

  it("makes a mountain a defender's battle", () => {
    const plain = resolveCombat({
      rules: RULES,
      terrain: "plains",
      attacker: side([group("infantry", 6)]),
      defender: side([group("infantry", 4)]),
    });
    const mountain = resolveCombat({
      rules: RULES,
      terrain: "mountain",
      attacker: side([group("infantry", 6)]),
      defender: side([group("infantry", 4)]),
    });
    expect(mountain.score).toBeLessThan(plain.score);
    expect(find(mountain.modifiers, "Mountain Defence")?.percent).toBe(
      RULES.push.terrainDefense.mountain,
    );
    expect(find(mountain.modifiers, "Mountain Attack Penalty")?.percent).toBe(
      -RULES.push.terrainAttack.mountain,
    );
  });

  it("charges a landing for crossing the water", () => {
    const inland = resolveCombat({
      rules: RULES,
      terrain: "plains",
      attacker: side([group("infantry", 6)]),
      defender: side([group("infantry", 4)]),
    });
    const landing = resolveCombat({
      rules: RULES,
      terrain: "plains",
      attacker: side([group("infantry", 6)], { seaCrossing: true }),
      defender: side([group("infantry", 4)]),
    });
    expect(landing.score).toBeLessThan(inland.score);
    expect(find(landing.modifiers, "Naval Landing")?.percent).toBe(
      -RULES.navalLandingPenalty,
    );
  });

  it("pays for flanking from more than one direction", () => {
    const oneAxis = resolveCombat({
      rules: RULES,
      terrain: "plains",
      attacker: side([group("infantry", 6)]),
      defender: side([group("infantry", 6)]),
    });
    const flanked = resolveCombat({
      rules: RULES,
      terrain: "plains",
      attacker: side([group("infantry", 6)], { directions: 3 }),
      defender: side([group("infantry", 6)]),
    });
    expect(flanked.score).toBeGreaterThan(oneAxis.score);
    expect(
      find(flanked.modifiers, "Flanking (3 directions)")?.percent,
    ).toBeCloseTo(2 * RULES.push.flankBonus, 6);
  });

  it("counts the cities and factories behind a line as support", () => {
    const bare = resolveCombat({
      rules: RULES,
      terrain: "plains",
      attacker: side([group("infantry", 6)]),
      defender: side([group("infantry", 6)]),
    });
    const supported = resolveCombat({
      rules: RULES,
      terrain: "plains",
      attacker: side([group("infantry", 6)], { cities: 2, factories: 1 }),
      defender: side([group("infantry", 6)]),
    });
    expect(supported.score).toBeGreaterThan(bare.score);
    expect(find(supported.modifiers, "City Support (2)")?.percent).toBe(
      RULES.push.citySupportBonus,
    );
    expect(find(supported.modifiers, "Factory Support")?.percent).toBe(
      RULES.push.factorySupportBonus,
    );
  });

  it("reads a yellow skull as a lock on the attack and a buff in defence", () => {
    const yellow = { fatigue: RULES.fatigue.yellowAt, skull: 2 as const };
    const attacking = resolveCombat({
      rules: RULES,
      terrain: "plains",
      attacker: side([group("infantry", 6, yellow)]),
      defender: side([group("infantry", 2)]),
    });
    // Six divisions to two, and the attack still contributes nothing.
    expect(attacking.attackerPower).toBe(0);
    expect(attacking.score).toBe(0);
    expect(attacking.pushing).toBe("defender");
    expect(
      find(attacking.modifiers, "Yellow-Skull Offensive Lock")?.percent,
    ).toBe(-RULES.fatigue.yellowAttack);

    const defending = resolveCombat({
      rules: RULES,
      terrain: "plains",
      attacker: side([group("infantry", 6)]),
      defender: side([group("infantry", 2, yellow)]),
    });
    expect(find(defending.modifiers, "Yellow-Skull Fatigue")?.percent).toBe(
      -RULES.fatigue.yellowDefense,
    );
    expect(
      find(defending.modifiers, "Yellow-Skull Pure Defence Buff")?.percent,
    ).toBe(RULES.fatigue.yellowPureDefenseBonus);
  });

  it("mixes fresh and spent divisions by pricing each group on its own", () => {
    const mixed = resolveCombat({
      rules: RULES,
      terrain: "plains",
      attacker: side([
        group("infantry", 4),
        group("infantry", 4, {
          fatigue: RULES.fatigue.yellowAt,
          skull: 2,
        }),
      ]),
      defender: side([group("infantry", 8)]),
    });
    const fresh = resolveCombat({
      rules: RULES,
      terrain: "plains",
      attacker: side([group("infantry", 8)]),
      defender: side([group("infantry", 8)]),
    });
    // Half the line is locked out of the attack, half is not.
    expect(mixed.attackerPower).toBeCloseTo(fresh.attackerPower / 2, 6);
    expect(mixed.score).toBeLessThan(fresh.score);
  });

  it("reads a red skull as exhaustion on both sides of the line", () => {
    const red = { fatigue: RULES.fatigue.redAt, skull: 3 as const };
    const outcome = resolveCombat({
      rules: RULES,
      terrain: "plains",
      attacker: side([group("infantry", 12)]),
      defender: side([group("infantry", 6, red)]),
    });
    expect(find(outcome.modifiers, "Red-Skull Exhaustion")?.percent).toBe(
      -RULES.fatigue.redDefense,
    );
    expect(outcome.pushing).toBe("attacker");
    // Exhaustion costs the defence more than the numbers it has left.
    const rested = resolveCombat({
      rules: RULES,
      terrain: "plains",
      attacker: side([group("infantry", 12)]),
      defender: side([group("infantry", 6)]),
    });
    expect(outcome.score).toBeGreaterThan(rested.score);
  });

  it("prices a group by the men it still has and the ground it fights on", () => {
    const full = resolveCombat({
      rules: RULES,
      terrain: "plains",
      attacker: side([group("armor", 4)]),
      defender: side([group("infantry", 4)]),
    });
    const worn = resolveCombat({
      rules: RULES,
      terrain: "plains",
      attacker: side([group("armor", 4, { strength: 0.5 })]),
      defender: side([group("infantry", 4)]),
    });
    expect(worn.attackerPower).toBeCloseTo(full.attackerPower / 2, 6);

    // On mountains armour fights at 0.6 of its attack and mountaineers at
    // 1.3, so the same count of mountaineers does far better.
    const armourInMountains = resolveCombat({
      rules: RULES,
      terrain: "mountain",
      attacker: side([group("armor", 4, { terrain: "mountain" })]),
      defender: side([group("infantry", 4, { terrain: "mountain" })]),
    });
    const mountaineersInMountains = resolveCombat({
      rules: RULES,
      terrain: "mountain",
      attacker: side([group("mountaineer", 4, { terrain: "mountain" })]),
      defender: side([group("infantry", 4, { terrain: "mountain" })]),
    });
    expect(mountaineersInMountains.score).toBeGreaterThan(
      armourInMountains.score,
    );
  });

  it("counts divisions the way the badges do", () => {
    expect(divisionCount(side([group("infantry", 3), group("armor", 2)]))).toBe(
      5,
    );
  });
});
