/**
 * The GrandFront HUD's icons: verified Lucide glyphs, vendored as files.
 *
 * No glyph is hand-drawn here. Each name maps to an SVG file under
 * `resources/images/grandfront/icons/` (Lucide, ISC — licence alongside;
 * see tools/grandfront-assets/README.md), and `icon()` renders it as a
 * CSS-masked span tinted by `currentColor`, so a tab lights its icon brass
 * by changing its text colour and nothing else. The mask is the asset's
 * alpha (Lucide strokes), so the glyph stays crisp at every size the HUD
 * asks for.
 */

import { assetUrl } from "@openfront/shared/AssetUrls";
import { html, type TemplateResult } from "lit";
import { isScenarioGame } from "../../grandfront/ScenarioMode";

export const ICON_NAMES = [
  "politics",
  "focus",
  "production",
  "trade",
  "research",
  "army",
  "diplomacy",
  "gold",
  "manpower",
  "factory",
  "war",
  "peace",
  "search",
  "close",
  "clock",
  "play",
  "pause",
  "speed",
  "city",
  "port",
  "defense",
  "silo",
  "sam",
  "warship",
  "bomb",
  "hydrogen",
  "mirv",
  "settings",
  "fullscreen",
  "exit",
] as const;

export type IconName = (typeof ICON_NAMES)[number];

/** GrandFront glyph name → vendored Lucide file stem. */
const ICON_FILES: Record<IconName, string> = {
  politics: "landmark",
  focus: "network",
  production: "factory",
  trade: "handshake",
  research: "flask-conical",
  army: "swords",
  diplomacy: "globe",
  gold: "coins",
  manpower: "users",
  factory: "factory",
  war: "swords",
  peace: "flag",
  search: "search",
  close: "x",
  clock: "clock",
  play: "play",
  pause: "pause",
  speed: "gauge",
  city: "building-2",
  port: "anchor",
  defense: "shield",
  silo: "rocket",
  sam: "radar",
  warship: "ship",
  bomb: "bomb",
  hydrogen: "atom",
  mirv: "shell",
  settings: "settings",
  fullscreen: "maximize",
  exit: "log-out",
};

/**
 * One icon, `size` px square. Decorative by default (`aria-hidden`): the
 * text beside it is the accessible name.
 */
export function icon(name: IconName, size = 16): TemplateResult {
  const file = assetUrl(`images/grandfront/icons/${ICON_FILES[name]}.svg`);
  return html`
    <span
      class="gf-icon"
      aria-hidden="true"
      style='width:${size}px;height:${size}px;-webkit-mask-image:url("${file}");mask-image:url("${file}")'
    ></span>
  `;
}

/**
 * OpenFront's own icon names, mapped onto the 1936 set. A scenario game draws
 * the GrandFront glyph wherever the stock HUD would draw OpenFront's icon;
 * everything OpenFront has no glyph for (`lock`, `troops`, ...) stays as it
 * was, and a stock game never asks.
 */
const OPENFRONT_ICONS: Record<string, IconName> = {
  city: "city",
  factory: "factory",
  port: "port",
  shield: "defense",
  "missile-silo": "silo",
  "sam-launcher": "sam",
  warship: "warship",
  "atom-bomb": "bomb",
  "hydrogen-bomb": "hydrogen",
  mirv: "mirv",
  gold: "gold",
  troops: "manpower",
  sword: "war",
};

/**
 * The 1936 glyph for an OpenFront icon name, or `null` when OpenFront should
 * draw its own: the icon is not in the set, or the game is not a scenario.
 */
export function scenarioIcon(
  openfrontName: string,
  size = 16,
): TemplateResult | null {
  if (!isScenarioGame()) return null;
  const name = OPENFRONT_ICONS[openfrontName];
  return name === undefined ? null : icon(name, size);
}
