/**
 * The 1936 map's exact-colour contract: territory fill is opaque and
 * fully saturated, as in the original game. Anything less blends the
 * fill with the terrain beneath each tile and desaturates it — and
 * because border tiles stamp the palette colour at full opacity while
 * interior tiles blend, land captured in battle (border tiles) would
 * render a different colour from the capturer's established territory.
 * At alpha/saturation 1 every owned tile — home or captured — is
 * exactly the country's fixed colour.
 */

import { describe, expect, it } from "vitest";
import {
  applyGrandFrontMapStyle,
  GRANDFRONT_MAP,
} from "../../../src/client/grandfront/MapStyle";
import type { RenderSettings } from "../../../src/client/render/gl/RenderSettings";

describe("GrandFront map style territory fill", () => {
  it("is opaque and fully saturated so captured land matches home land exactly", () => {
    expect(GRANDFRONT_MAP.territoryAlpha).toBe(1);
    expect(GRANDFRONT_MAP.territorySaturation).toBe(1);
  });

  it("applies the exact-colour fill to the render settings", () => {
    const settings = {
      terrain: {},
      theme: {},
      mapOverlay: {},
      name: {},
    } as unknown as RenderSettings;
    applyGrandFrontMapStyle(settings);
    expect(settings.mapOverlay.territoryAlpha).toBe(1);
    expect(settings.mapOverlay.territorySaturation).toBe(1);
  });
});
