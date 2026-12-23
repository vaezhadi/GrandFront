import { EventBus } from "@openfront/shared/EventBus";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ClearRegionSelectionEvent,
  RegionController,
  ShowRegionPanelEvent,
} from "../../../src/client/controllers/RegionController";
import { MouseMoveEvent, MouseUpEvent } from "../../../src/client/InputHandler";
import {
  coversMap,
  getBaseMod,
  loadBaseMod,
  resetBaseMod,
} from "../../../src/client/regions/BaseMod";
import type { MapRenderer } from "../../../src/client/render/gl";
import type { TransformHandler } from "../../../src/client/TransformHandler";
import type { GameView } from "../../../src/client/view";

// jsdom makes import.meta.url an http:// URL, so resolve against the repo.
const modFile = (name: string): Buffer =>
  readFileSync(join(process.cwd(), "mods", "base", name));

/** Serve the real mod files from disk so the loader is exercised end to end. */
function serveRealModFiles(): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (url: string) => {
    const file = String(url).replace(/^.*\/mods\/base\//, "");
    return new Response(new Uint8Array(modFile(file)), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("base mod loader", () => {
  beforeEach(() => {
    resetBaseMod();
    serveRealModFiles();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetBaseMod();
  });

  it("loads and joins the region files", async () => {
    const mod = await loadBaseMod();
    expect(mod.name).toBe("1936");
    expect(mod.regions.length).toBeGreaterThan(400);
    expect(mod.grid.regionCount).toBe(mod.regions.length);
    expect(mod.templates.map((template) => template.id)).toContain("infantry");
    expect(mod.world.region(1)?.id).toBe(mod.regions[0].id);
    // Every region has a scenario owner, so no region is unclaimed.
    for (let n = 1; n <= mod.regions.length; n++) {
      expect(mod.world.ownerOf(n)).not.toBeNull();
    }
    expect(getBaseMod()).toBe(mod);
  });

  it("fetches once and shares the result", async () => {
    const fetchMock = vi.mocked(fetch);
    const first = await loadBaseMod();
    const second = await loadBaseMod();
    expect(second).toBe(first);
    // regions.json, region-grid.bin, the scenario and divisions.json.
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("only covers a map of the same size", async () => {
    const mod = await loadBaseMod();
    expect(coversMap(mod.grid, mod.grid.width, mod.grid.height)).toBe(true);
    expect(coversMap(mod.grid, 100, 100)).toBe(false);
  });

  it("starts on the scenario's date and advances with the clock", async () => {
    const { clock } = await loadBaseMod();
    expect(clock.time()).toMatchObject({
      year: 1936,
      month: 1,
      day: 1,
      hour: 0,
      minute: 0,
    });
    // Four ticks a day: five ticks is one day and the first tick of the next.
    clock.advance(5);
    expect(clock.time()).toMatchObject({ day: 2, hour: 6, minute: 0 });
  });
});

describe("RegionController", () => {
  let eventBus: EventBus;
  let played: ShowRegionPanelEvent[];
  let view: {
    setRegionGrid: ReturnType<typeof vi.fn>;
    setRegionHovered: ReturnType<typeof vi.fn>;
    setRegionHighlight: ReturnType<typeof vi.fn>;
  };
  let controller: RegionController;

  // The tests click in map pixels: the transform is the identity.
  const transform = {
    screenToWorldCoordinates: (x: number, y: number) => ({ x, y }),
  } as unknown as TransformHandler;

  beforeEach(async () => {
    serveRealModFiles();
    resetBaseMod();
    eventBus = new EventBus();
    played = [];
    view = {
      setRegionGrid: vi.fn(),
      setRegionHovered: vi.fn(),
      setRegionHighlight: vi.fn(),
    };
    const mod = await loadBaseMod();
    const game = {
      width: () => mod.grid.width,
      height: () => mod.grid.height,
      isValidCoord: (x: number, y: number) =>
        x >= 0 && y >= 0 && x < mod.grid.width && y < mod.grid.height,
    } as unknown as GameView;
    controller = new RegionController(
      game,
      eventBus,
      transform,
      view as unknown as MapRenderer,
    );
    eventBus.on(ShowRegionPanelEvent, (e) => played.push(e));
    controller.init();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetBaseMod();
  });

  /** First tile of the grid that belongs to a region. */
  function firstRegionTile(): { x: number; y: number; region: number } {
    const grid = getBaseMod()!.grid;
    for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        const region = grid.cells[y * grid.width + x];
        if (region !== 0) return { x, y, region };
      }
    }
    throw new Error("the base mod has no regions");
  }

  it("uploads the grid on init", () => {
    expect(view.setRegionGrid).toHaveBeenCalledTimes(1);
    expect(view.setRegionGrid.mock.calls[0][0]).toBe(getBaseMod()!.grid);
  });

  it("highlights the region under the cursor", () => {
    const { x, y, region } = firstRegionTile();
    eventBus.emit(new MouseMoveEvent(x + 0.5, y + 0.5));
    expect(view.setRegionHovered).toHaveBeenCalledWith(region);
    // Off the map clears the hover.
    eventBus.emit(new MouseMoveEvent(-5, -5));
    expect(view.setRegionHovered).toHaveBeenLastCalledWith(0);
  });

  it("opens the panel for a clicked region and closes on clear", () => {
    const { x, y, region } = firstRegionTile();
    eventBus.emit(new MouseUpEvent(x + 0.5, y + 0.5));
    expect(played.map((e) => e.regionNumber)).toEqual([region]);
    expect(view.setRegionHighlight).toHaveBeenCalledWith(region);

    eventBus.emit(new ClearRegionSelectionEvent());
    expect(view.setRegionHighlight).toHaveBeenLastCalledWith(0);
    expect(played.map((e) => e.regionNumber)).toEqual([region, 0]);

    // Clicking open sea after that is already "no selection": no new event.
    eventBus.emit(new MouseUpEvent(-5, -5));
    expect(played.map((e) => e.regionNumber)).toEqual([region, 0]);
  });
});
