/**
 * The GrandFront HUD's produced artwork, wired into CSS.
 *
 * Textures and the header emblem are asset files (see
 * tools/grandfront-assets/README.md for how they are made); this module only
 * puts their URLs where grandfront.css expects them, as CSS variables on the
 * root element. The CSS falls back to plain gradients when a variable is
 * unset, so a missing asset degrades to the previous look instead of
 * breaking the panels.
 */

import { assetUrl } from "@openfront/shared/AssetUrls";

const TEXTURES: Record<string, string> = {
  "--gf-gunmetal": "images/grandfront/textures/gunmetal.webp",
  "--gf-olive": "images/grandfront/textures/olive.webp",
  "--gf-parchment": "images/grandfront/textures/parchment.webp",
  "--gf-emblem": "images/grandfront/textures/emblem.png",
};

let applied = false;

/** Point the `gf-` texture variables at the shipped artwork. Idempotent. */
export function applyGrandFrontAssets(): void {
  if (applied) return;
  applied = true;
  const root = document.documentElement.style;
  for (const [name, path] of Object.entries(TEXTURES)) {
    root.setProperty(name, `url("${assetUrl(path)}")`);
  }
}
