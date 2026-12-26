/**
 * The 1936 map's look: a muted political map laid over readable terrain.
 *
 * OpenFront ships a bright, cartoonish palette — a mid-blue ocean and a
 * candy-green plains — which is right for its own maps and wrong for a 1936
 * campaign. These settings move the same passes to the mood of
 * docs/ui-reference/: deep navy water, khaki and olive land, ink borders,
 * and country names that stay readable at a distance. Territory fill is
 * fully opaque at full saturation, as in the original game: a country's
 * land — its home provinces and anything it captures in battle — renders
 * in exactly its fixed colour, with no terrain blending or desaturation
 * to shift captured land away from the capturer's colour. Terrain still
 * carries the unowned map (water, neutral land, region borders).
 *
 * Everything here is a `RenderSettings` value, so the graphics settings still
 * work: a player who changes a colour in the Graphics tab wins over these, and
 * these only apply to a 1936 game (`applyGrandFrontMapStyle` is called from the
 * scenario path in ClientGameRunner, never for a stock game or a replay).
 */

import type { RenderSettings } from "../render/gl/RenderSettings";

/** The palette and weights of the 1936 map. */
export const GRANDFRONT_MAP = {
  /** Outside the map, and the impassable peaks: almost black. */
  background: "#0a0e12",
  /** Deep navy water: the map reads as sea first, land second. */
  ocean: "#16283d",
  sand: "#8d8869",
  /** Olive plains, muted khaki highlands, cold grey mountains. */
  plains: "#5f6b4e",
  highland: "#6f6650",
  mountain: "#8b8b8b",
  /**
   * Territory fill: opaque and fully saturated (1/1), as in the original
   * game. Anything less blends the fill with the terrain beneath it and
   * desaturates it — and since border tiles stamp the palette colour at
   * full opacity while interior tiles blend, freshly captured land (all
   * border tiles) would read a different colour from established home
   * territory. At 1/1 every owned tile is exactly the country's colour.
   */
  territoryAlpha: 1,
  territorySaturation: 1,
  /**
   * Country borders are darkened toward ink: at map scale a border is one
   * tile wide, and a dark edge draws a country's shape much more clearly than
   * its own fill colour does.
   */
  borderDarken: 0.38,
  /** Country names: larger than stock, and drawn further out. */
  nameScaleFactor: 0.55,
  cullThreshold: 0.004,
  nameOutlineWidth: 1.8,
} as const;

/**
 * Apply the 1936 map style to a freshly created settings object, before the
 * renderer is built (the terrain texture is baked from these colours, so it
 * has to happen first).
 */
export function applyGrandFrontMapStyle(settings: RenderSettings): void {
  const terrain = settings.terrain;
  terrain.backgroundColor = GRANDFRONT_MAP.background;
  terrain.oceanColor = GRANDFRONT_MAP.ocean;
  terrain.sandColor = GRANDFRONT_MAP.sand;
  terrain.plainsColor = GRANDFRONT_MAP.plains;
  terrain.highlandColor = GRANDFRONT_MAP.highland;
  terrain.mountainColor = GRANDFRONT_MAP.mountain;

  settings.theme.borderDarken = GRANDFRONT_MAP.borderDarken;

  const overlay = settings.mapOverlay;
  overlay.territoryAlpha = GRANDFRONT_MAP.territoryAlpha;
  overlay.territorySaturation = GRANDFRONT_MAP.territorySaturation;

  const name = settings.name;
  name.nameScaleFactor = GRANDFRONT_MAP.nameScaleFactor;
  name.cullThreshold = GRANDFRONT_MAP.cullThreshold;
  name.outlineWidth = GRANDFRONT_MAP.nameOutlineWidth;
  // Country names read as ink on the map, not as another territory colour.
  name.outlineUsePlayerColor = false;
  name.fillUsePlayerColor = false;
}
