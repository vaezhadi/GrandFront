/**
 * The player's army orders, and the division selection they are given with.
 *
 * A scenario's armies are the engine's: the client only says which groups were
 * picked and where the player right-clicked, and the engine decides whether
 * that is a march or an offensive (see `packages/engine/src/divisions/
 * DivisionExecution.ts`). Keeping the selection in a module, rather than in
 * the overlay's own state, is what lets the right-click menu step aside while
 * a division order is what the click means.
 */

import type { TileRef } from "@openfront/engine-api/game/GameMap";
import { GameEvent } from "@openfront/shared/EventBus";

/** Send these groups to this tile: a march, or an offensive. */
export class DivisionOrderEvent implements GameEvent {
  constructor(
    public readonly divisionIDs: readonly number[],
    public readonly tile: TileRef,
  ) {}
}

/** Raise a division of this template at a city tile of the player's own. */
export class RecruitDivisionEvent implements GameEvent {
  constructor(
    public readonly template: string,
    public readonly tile: TileRef,
  ) {}
}

let selection: ReadonlySet<number> = new Set();

export function setSelectedDivisions(ids: Iterable<number>): void {
  selection = new Set(ids);
}

export function selectedDivisions(): ReadonlySet<number> {
  return selection;
}

export function hasDivisionSelection(): boolean {
  return selection.size > 0;
}
