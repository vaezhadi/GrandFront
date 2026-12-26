/**
 * The 1936 map behind the country picker.
 *
 * A menu does not need the engine: this paints the scenario's ownership
 * straight from the mod's region grid onto a 2D canvas, so the player can see
 * 1936 before a game exists. The game itself renders the same ground with the
 * pixel engine — this is only the choosing screen.
 */

import type { GameMap } from "@openfront/engine-api/game/GameMap";
import { on } from "../Lifecycle";
import type { BaseMod } from "../regions/BaseMod";

const OCEAN: [number, number, number] = [11, 27, 43];
const UNOWNED_LAND: [number, number, number] = [58, 62, 68];
const IMPASSABLE: [number, number, number] = [36, 38, 42];
/** Country borders, drawn over the fill. */
const BORDER: [number, number, number] = [10, 12, 16];

/** How much of the map's colour the highlighted country's tint takes. */
const HOVER_TINT = 0.28;
const SELECTED_TINT = 0.5;

/**
 * The highlighted country is washed in at a quarter of the map's resolution:
 * it is a glow over the map, not a border, and a country can be a hundred
 * thousand tiles.
 */
const TINT_SCALE = 4;

function parseColor(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

/** A letterboxed fit of the map inside the canvas. */
interface Fit {
  x: number;
  y: number;
  width: number;
  height: number;
}

export class ScenarioPreview {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  /** The map painted once: terrain, country fill and borders. */
  private readonly base: HTMLCanvasElement;
  /** Reused per-paint: the country being highlighted. */
  private readonly tint: HTMLCanvasElement;
  private readonly colors: [number, number, number][];
  private readonly width: number;
  private readonly height: number;
  private hovered = 0;
  private selected = 0;
  private tintImage: ImageData | null = null;
  private fit: Fit = { x: 0, y: 0, width: 1, height: 1 };
  private readonly stopResize: () => void;

  constructor(
    host: HTMLElement,
    map: GameMap,
    private readonly mod: BaseMod,
  ) {
    this.width = mod.grid.width;
    this.height = mod.grid.height;
    this.colors = [
      [0, 0, 0],
      ...mod.scenario.countries.map((country) => parseColor(country.color)),
    ];

    this.canvas = document.createElement("canvas");
    this.canvas.style.position = "absolute";
    this.canvas.style.inset = "0";
    this.canvas.style.width = "100%";
    this.canvas.style.height = "100%";
    this.canvas.style.cursor = "crosshair";
    host.appendChild(this.canvas);
    const ctx = this.canvas.getContext("2d");
    if (ctx === null) throw new Error("the picker map needs a 2D canvas");
    this.ctx = ctx;

    this.base = document.createElement("canvas");
    this.tint = document.createElement("canvas");
    this.paintBase(map);
    this.tint.width = Math.ceil(this.width / TINT_SCALE);
    this.tint.height = Math.ceil(this.height / TINT_SCALE);

    this.stopResize = on(window, "resize", () => this.paint());
    this.resize();
  }

  dispose(): void {
    this.stopResize();
    this.canvas.remove();
  }

  /** Screen position → region number, 0 outside the map. */
  regionAt(clientX: number, clientY: number): number {
    const rect = this.canvas.getBoundingClientRect();
    const x =
      ((clientX - rect.left - this.fit.x) / this.fit.width) * this.width;
    const y =
      ((clientY - rect.top - this.fit.y) / this.fit.height) * this.height;
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return 0;
    return this.mod.grid.cells[Math.floor(y) * this.width + Math.floor(x)];
  }

  /** The country a region belongs to, 0 for none. */
  countryAt(region: number): number {
    return this.mod.world.owners[region] ?? 0;
  }

  setHovered(country: number): void {
    if (country === this.hovered) return;
    this.hovered = country;
    this.paint();
  }

  setSelected(country: number): void {
    if (country === this.selected) return;
    this.selected = country;
    this.paint();
  }

  // ── Painting ─────────────────────────────────────────────────────────────

  private paintBase(map: GameMap): void {
    this.base.width = this.width;
    this.base.height = this.height;
    const ctx = this.base.getContext("2d");
    if (ctx === null) throw new Error("the picker map needs a 2D canvas");
    const image = ctx.createImageData(this.width, this.height);
    const data = image.data;
    const cells = this.mod.grid.cells;
    const owners = this.mod.world.owners;
    const tiles = this.width * this.height;

    for (let tile = 0; tile < tiles; tile++) {
      const at = tile * 4;
      const country = owners[cells[tile]];
      if (country === 0) {
        const land = !map.isOcean(tile);
        const color = land
          ? map.isImpassable(tile)
            ? IMPASSABLE
            : UNOWNED_LAND
          : OCEAN;
        data[at] = color[0];
        data[at + 1] = color[1];
        data[at + 2] = color[2];
      } else {
        const color = this.colors[country] ?? UNOWNED_LAND;
        data[at] = color[0];
        data[at + 1] = color[1];
        data[at + 2] = color[2];
      }
      data[at + 3] = 255;
    }

    // Country borders: a tile beside another country's, or beside the sea, is
    // darker, so 1936 reads as a map of countries rather than a colour wash.
    const x0 = this.width - 1;
    const y0 = this.height - 1;
    for (let tile = 0; tile < tiles; tile++) {
      const country = owners[cells[tile]];
      if (country === 0) continue;
      const x = tile % this.width;
      const y = (tile - x) / this.width;
      const left = x > 0 ? owners[cells[tile - 1]] : 0;
      const right = x < x0 ? owners[cells[tile + 1]] : 0;
      const up = y > 0 ? owners[cells[tile - this.width]] : 0;
      const down = y < y0 ? owners[cells[tile + this.width]] : 0;
      if (
        left !== country ||
        right !== country ||
        up !== country ||
        down !== country
      ) {
        const at = tile * 4;
        data[at] = BORDER[0];
        data[at + 1] = BORDER[1];
        data[at + 2] = BORDER[2];
      }
    }

    ctx.putImageData(image, 0, 0);
  }

  /** One country's tiles as a translucent white wash, or nothing. */
  private paintTint(country: number, amount: number): boolean {
    const ctx = this.tint.getContext("2d");
    if (ctx === null) return false;
    const width = this.tint.width;
    const height = this.tint.height;
    // One buffer for the whole session: the wash is repainted on every hover
    // and selection, and a fresh 4 MP image each time would be garbage.
    this.tintImage ??= ctx.createImageData(width, height);
    const image = this.tintImage;
    const data = image.data;
    data.fill(0);
    if (country === 0) {
      ctx.putImageData(image, 0, 0);
      return false;
    }
    const cells = this.mod.grid.cells;
    const owners = this.mod.world.owners;
    const value = Math.round(255 * amount);
    let any = false;
    for (let row = 0; row < height; row++) {
      const tileRow = Math.min(this.height - 1, row * TINT_SCALE) * this.width;
      for (let column = 0; column < width; column++) {
        const tile = tileRow + Math.min(this.width - 1, column * TINT_SCALE);
        if (owners[cells[tile]] !== country) continue;
        const at = (row * width + column) * 4;
        data[at] = 255;
        data[at + 1] = 255;
        data[at + 2] = 255;
        data[at + 3] = value;
        any = true;
      }
    }
    ctx.putImageData(image, 0, 0);
    return any;
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    // A host that has not been laid out yet reports nothing: the page is
    // full-window, so the window is the size the map is about to get.
    const width = Math.max(1, Math.round(rect.width || window.innerWidth));
    const height = Math.max(1, Math.round(rect.height || window.innerHeight));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const scale = Math.min(width / this.width, height / this.height);
    this.fit = {
      x: (width - this.width * scale) / 2,
      y: (height - this.height * scale) / 2,
      width: this.width * scale,
      height: this.height * scale,
    };
    this.paint();
  }

  paint(): void {
    const { ctx, fit } = this;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.base, fit.x, fit.y, fit.width, fit.height);
    const highlight = this.selected !== 0 ? this.selected : this.hovered;
    const amount = this.selected !== 0 ? SELECTED_TINT : HOVER_TINT;
    if (this.paintTint(highlight, amount)) {
      ctx.drawImage(this.tint, fit.x, fit.y, fit.width, fit.height);
    }
  }
}
