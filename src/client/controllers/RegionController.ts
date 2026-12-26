/**
 * RegionController — connects the mod's region world to the map.
 *
 * - Uploads the region grid to the WebGL renderer, which draws the region
 *   borders above the territory fill.
 * - Highlights the region under the cursor.
 * - Opens the region panel for the region the player clicks.
 *
 * The grid is only uploaded when it covers the map being played: the base
 * mod's regions are for `giantworldmap`, and any other map simply has no
 * region overlay.
 */

import type { RegionGrid } from "@openfront/engine-lib/regions/RegionGrid";
import type { RegionWorld } from "@openfront/engine-lib/regions/RegionWorld";
import { type EventBus, GameEvent } from "@openfront/shared/EventBus";
import { Controller } from "../Controller";
import { CloseViewEvent, MouseMoveEvent, MouseUpEvent } from "../InputHandler";
import { coversMap, loadBaseMod, onBaseModLoaded } from "../regions/BaseMod";
import type { MapRenderer } from "../render/gl";
import { TransformHandler } from "../TransformHandler";
import { GameView } from "../view";

/** A region was clicked; 0 means the click was outside every region. */
export class ShowRegionPanelEvent implements GameEvent {
  constructor(public readonly regionNumber: number) {}
}

/** The region panel was closed; drop the selection highlight. */
export class ClearRegionSelectionEvent implements GameEvent {}

export class RegionController implements Controller {
  private world: RegionWorld | null = null;
  private hovered = 0;
  private selected = 0;

  constructor(
    private game: GameView,
    private eventBus: EventBus,
    private transformHandler: TransformHandler,
    private view: MapRenderer,
  ) {}

  init(): () => void {
    // Fires now if the mod is already loaded, else when it arrives.
    const stopWaiting = onBaseModLoaded((mod) => this.attachGrid(mod));

    this.eventBus.on(MouseMoveEvent, (e) => this.onMouseMove(e));
    this.eventBus.on(MouseUpEvent, (e) => this.onMouseUp(e));
    this.eventBus.on(CloseViewEvent, () => this.select(0));
    this.eventBus.on(ClearRegionSelectionEvent, () => this.select(0));

    void loadBaseMod().catch((err) => {
      // A missing or invalid mod must not break the game: the map renders as
      // it always did, just without the region overlay and panel.
      console.warn("[regions] base mod failed to load", err);
    });

    return stopWaiting;
  }

  private attachGrid(mod: { grid: RegionGrid; world: RegionWorld }): void {
    const grid = mod.grid;
    if (!coversMap(grid, this.game.width(), this.game.height())) {
      console.info(
        `[regions] ${grid.width}x${grid.height} grid does not cover this ${this.game.width()}x${this.game.height()} map; region overlay off`,
      );
      return;
    }
    this.world = mod.world;
    this.view.setRegionGrid?.(grid);
  }

  /** Region number at a screen position, 0 outside the map or a region. */
  private regionAtScreen(x: number, y: number): number {
    if (this.world === null) return 0;
    const cell = this.transformHandler.screenToWorldCoordinates(x, y);
    if (!this.game.isValidCoord(cell.x, cell.y)) return 0;
    return this.world.regionAt(cell.x, cell.y);
  }

  private onMouseMove(e: MouseMoveEvent): void {
    const region = this.regionAtScreen(e.x, e.y);
    if (region === this.hovered) return;
    this.hovered = region;
    this.view.setRegionHovered?.(region);
  }

  private onMouseUp(e: MouseUpEvent): void {
    this.select(this.regionAtScreen(e.x, e.y));
  }

  private select(region: number): void {
    if (region === this.selected) return;
    this.selected = region;
    this.view.setRegionHighlight?.(region);
    this.eventBus.emit(new ShowRegionPanelEvent(region));
  }
}
