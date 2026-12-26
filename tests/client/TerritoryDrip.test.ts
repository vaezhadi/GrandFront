/**
 * The territory pass staggers tile uploads across frames in drip buckets,
 * but small deltas flush immediately: a battle capture must take the
 * capturer's colour in the same frame, not after a bucket round-robin.
 * Only massive updates (spawn, nukes, scenario starts) keep staggering.
 */

import { describe, expect, it } from "vitest";
import {
  shouldFlushAllDripBuckets,
  TerritoryPass,
  TILE_FLUSH_ALL_THRESHOLD,
} from "../../src/client/render/gl/passes/TerritoryPass";

describe("territory drip flushing", () => {
  it("counts queued (ref, state) pairs across buckets", () => {
    const pass = Object.create(TerritoryPass.prototype) as TerritoryPass;
    (pass as unknown as { dripBuckets: number[][] }).dripBuckets = [
      [10, 1, 11, 1],
      [],
      [12, 2],
    ];
    expect(pass.pendingTileCount()).toBe(3);
  });

  it("flushes battle-sized deltas immediately, staggering only massive ones", () => {
    expect(shouldFlushAllDripBuckets(0, false)).toBe(true);
    expect(shouldFlushAllDripBuckets(1, false)).toBe(true);
    expect(shouldFlushAllDripBuckets(TILE_FLUSH_ALL_THRESHOLD, false)).toBe(
      true,
    );
    expect(shouldFlushAllDripBuckets(TILE_FLUSH_ALL_THRESHOLD + 1, false)).toBe(
      false,
    );
    expect(shouldFlushAllDripBuckets(1_000_000, false)).toBe(false);
  });

  it("always flushes during the spawn phase", () => {
    expect(shouldFlushAllDripBuckets(1_000_000, true)).toBe(true);
  });
});
