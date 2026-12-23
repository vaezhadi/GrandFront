/**
 * The skull ladder (packages/engine/src/divisions/Fatigue.ts): what a tick of
 * fighting costs a division, what ground and losing add, how reinforcements
 * share the load, and how rest clears it — a day, four ticks, back to fresh.
 */

import { describe, expect, it } from "vitest";
import {
  fatigueGain,
  fatigueOverTick,
  loadShare,
  recoveryPerTick,
  stageOf,
} from "../../packages/engine/src/divisions/Fatigue";
import { RULES } from "./divisionFixtures";

const fatigue = RULES.fatigue;

const fighting = (
  overrides: Partial<Parameters<typeof fatigueGain>[2]> = {},
) => ({
  ownDivisions: 1,
  enemyDivisions: 1,
  losing: false,
  inBattle: true,
  ...overrides,
});

describe("the three-stage skull ladder", () => {
  it("puts a division on no skull below the first threshold", () => {
    expect(stageOf(0, fatigue)).toBe(0);
    expect(stageOf(fatigue.whiteAt - 1, fatigue)).toBe(0);
  });

  it("reads white, then yellow, then red as fatigue climbs", () => {
    expect(stageOf(fatigue.whiteAt, fatigue)).toBe(1);
    expect(stageOf(fatigue.yellowAt - 1, fatigue)).toBe(1);
    expect(stageOf(fatigue.yellowAt, fatigue)).toBe(2);
    expect(stageOf(fatigue.redAt - 1, fatigue)).toBe(2);
    expect(stageOf(fatigue.redAt, fatigue)).toBe(3);
    expect(stageOf(fatigue.max, fatigue)).toBe(3);
  });

  it("starts a full meter at red and never leaves the meter's ends", () => {
    const next = fatigueOverTick(
      0,
      fatigue,
      "plains",
      fighting({ ownDivisions: 1, enemyDivisions: 20 }),
    );
    expect(next).toBeGreaterThan(0);
    expect(
      fatigueOverTick(95, fatigue, "plains", fighting({ enemyDivisions: 20 })),
    ).toBe(fatigue.max);
    expect(
      fatigueOverTick(1, fatigue, "plains", { ...fighting(), inBattle: false }),
    ).toBe(0);
  });
});

describe("what a tick of fighting costs", () => {
  it("charges the base amount on plains", () => {
    expect(fatigueGain(fatigue, "plains", fighting())).toBeCloseTo(
      fatigue.perTickInBattle,
      6,
    );
  });

  it("charges mountains far more than plains", () => {
    const plains = fatigueGain(fatigue, "plains", fighting());
    const mountain = fatigueGain(fatigue, "mountain", fighting());
    const highland = fatigueGain(fatigue, "highland", fighting());
    expect(mountain).toBeCloseTo(plains * fatigue.terrainGain.mountain, 6);
    expect(highland).toBeCloseTo(plains * fatigue.terrainGain.highland, 6);
    expect(mountain).toBeGreaterThan(highland);
    expect(highland).toBeGreaterThan(plains);
  });

  it("charges a losing side dramatically more", () => {
    const holding = fatigueGain(fatigue, "plains", fighting());
    const losing = fatigueGain(fatigue, "plains", fighting({ losing: true }));
    expect(losing).toBeCloseTo(holding * fatigue.losingMultiplier, 6);
  });

  it("shares the load when reinforcements arrive", () => {
    const thin = fatigueGain(
      fatigue,
      "plains",
      fighting({ ownDivisions: 2, enemyDivisions: 4 }),
    );
    const reinforced = fatigueGain(
      fatigue,
      "plains",
      fighting({ ownDivisions: 8, enemyDivisions: 4 }),
    );
    expect(reinforced).toBeLessThan(thin);
    // Six more divisions on the front halve what each one takes.
    expect(reinforced).toBeCloseTo(thin / 4, 6);
    expect(loadShare(fatigue, 8, 4)).toBeCloseTo(0.5, 6);
    expect(loadShare(fatigue, 1, 4)).toBe(fatigue.reinforcementMaxShare);
    expect(loadShare(fatigue, 40, 1)).toBe(fatigue.reinforcementMinShare);
  });

  it("burns out faster when a thin line is losing in the mountains", () => {
    const calm = fatigueGain(fatigue, "plains", fighting());
    const worst = fatigueGain(
      fatigue,
      "mountain",
      fighting({ losing: true, ownDivisions: 1, enemyDivisions: 8 }),
    );
    // A mountain fight, lost, with eight to one against: the fastest a
    // division can burn out in this mod.
    expect(worst).toBeCloseTo(
      calm *
        fatigue.terrainGain.mountain *
        fatigue.losingMultiplier *
        fatigue.reinforcementMaxShare,
      6,
    );
    expect(worst / calm).toBeGreaterThan(10);
  });
});

describe("rest", () => {
  it("clears a full meter in one day of rest", () => {
    expect(recoveryPerTick(fatigue)).toBeCloseTo(
      fatigue.max / fatigue.restTicks,
      6,
    );
    let value = fatigue.max;
    for (let tick = 0; tick < fatigue.restTicks; tick++) {
      value = fatigueOverTick(value, fatigue, "plains", {
        ...fighting(),
        inBattle: false,
      });
    }
    expect(value).toBe(0);
    expect(stageOf(value, fatigue)).toBe(0);
  });

  it("brings a yellow-skull division back to fresh within the same day", () => {
    let value = fatigue.yellowAt;
    let ticks = 0;
    while (value >= fatigue.whiteAt && ticks < 10) {
      value = fatigueOverTick(value, fatigue, "mountain", {
        ...fighting(),
        inBattle: false,
      });
      ticks++;
    }
    expect(value).toBeLessThan(fatigue.whiteAt);
    expect(ticks).toBeLessThanOrEqual(fatigue.restTicks);
  });

  it("does not recover while the division is still fighting", () => {
    const next = fatigueOverTick(40, fatigue, "plains", fighting());
    expect(next).toBeGreaterThan(40);
  });
});
