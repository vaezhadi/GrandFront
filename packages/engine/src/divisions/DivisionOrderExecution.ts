/**
 * The two intents a player uses to run their army, applied once and done.
 *
 * `division_order` sends groups to a tile (a march for its own ground, an
 * offensive for someone else's), and `recruit_division` raises a division from
 * a city's manpower. Both are one-tick executions: a scenario without
 * divisions ignores them, and neither leaves anything behind to tick.
 */

import type { TileRef } from "@openfront/engine-api/game/GameMap";
import { z } from "zod";
import { Execution, Game, Player } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";

export type DivisionOrder =
  | { kind: "order"; divisionIDs: readonly number[]; tile: TileRef }
  | { kind: "recruit"; template: string; tile: TileRef };

export class DivisionOrderExecution implements Execution {
  private active = true;

  constructor(
    private player: Player,
    private order: DivisionOrder,
  ) {}

  init(mg: Game, _ticks: number): void {
    this.active = false;
    const divisions = mg.divisions();
    if (divisions === null) return;
    if (this.order.kind === "order") {
      divisions.order(this.player, this.order.divisionIDs, this.order.tile);
    } else {
      divisions.recruit(this.player, this.order.template, this.order.tile);
    }
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  tick(_ticks: number): void {
    this.active = false;
  }

  snapshot(_w: SnapshotWriter): ExecRecord {
    return DivisionOrderExecutionSnapshot.write({});
  }

  restoreSnapshot(_s: unknown, _r: SnapshotReader): void {
    this.active = false;
  }
}

export const DivisionOrderExecutionSnapshot = execSnapshotType({
  name: "DivisionOrder",
  version: 1,
  schema: z.object({}),
  cls: () => DivisionOrderExecution,
});
