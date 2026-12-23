/**
 * The GrandFront HUD's icons, drawn as inline SVG.
 *
 * Each is a flat, single-colour glyph on a 24×24 grid with even stroke weights,
 * in the style of docs/ui-reference/: crisp geometry, no gradients, no text
 * baked in. They inherit `currentColor`, so a tab lights its icon brass by
 * changing its text colour and nothing else.
 *
 * The icons are data, not behaviour: `icon(name, size?)` returns the same
 * template for the same name, and `ICON_NAMES` lists them for tests.
 */

import { svg, type TemplateResult } from "lit";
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

/** The glyph bodies: 24×24, `currentColor` strokes or fills. */
const PATHS: Record<IconName, TemplateResult> = {
  // A laurel-wreathed star: the country's political life.
  politics: svg`
    <path
      d="M12 3.2l2.2 4.6 5 .7-3.6 3.6.9 5-4.5-2.4-4.5 2.4.9-5L4.8 8.5l5-.7z"
    />
    <path
      d="M5.4 18.4c1.2 1 2.9 1.7 4.6 1.9M18.6 18.4c-1.2 1-2.9 1.7-4.6 1.9"
      fill="none"
      stroke="currentColor"
      stroke-width="1.3"
      stroke-linecap="round"
    />
  `,
  // A branching tree of national focuses.
  focus: svg`
    <path
      d="M12 3v4M12 7H7v3M12 7h5v3M7 10v2.5M17 10v2.5"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
    />
    <path d="M12 6.4a1.6 1.6 0 100-3.2 1.6 1.6 0 000 3.2z" />
    <path
      d="M7 13.6a1.8 1.8 0 100-3.6 1.8 1.8 0 000 3.6zM17 13.6a1.8 1.8 0 100-3.6 1.8 1.8 0 000 3.6z"
    />
    <path d="M12 21.4a1.8 1.8 0 100-3.6 1.8 1.8 0 000 3.6z" />
    <path
      d="M12 17.8v-3.4"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
    />
  `,
  // Three factory chimneys and their smoke.
  production: svg`
    <path
      d="M3.5 20.5V11l5.5 2.6V11l5.5 2.6V8.5h5.5v12z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linejoin="round"
    />
    <path
      d="M17 5.6c1.4-.4 1.4-1.6 0-2M20.4 6.6c1.4-.4 1.4-1.6 0-2"
      fill="none"
      stroke="currentColor"
      stroke-width="1.2"
      stroke-linecap="round"
    />
  `,
  // A barrel beside a stack of ore: trade and resources.
  trade: svg`
    <path
      d="M4 7.5h6.5v9H4z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
    />
    <path
      d="M4 10.5h6.5M4 13.5h6.5"
      fill="none"
      stroke="currentColor"
      stroke-width="1.1"
    />
    <path
      d="M13.5 20.5l7-4V9.5l-3.5-2-3.5 2z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linejoin="round"
    />
    <path
      d="M13.5 9.5L17 7.5l3.5 2"
      fill="none"
      stroke="currentColor"
      stroke-width="1.1"
      stroke-linejoin="round"
    />
  `,
  // A flask, with the bubbles of a reaction.
  research: svg`
    <path
      d="M9.4 3.5h5.2M10.4 3.5v5.2L5.2 18.2A2 2 0 006.9 21h10.2a2 2 0 001.7-2.8L13.6 8.7V3.5"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linejoin="round"
      stroke-linecap="round"
    />
    <path
      d="M8.2 15.6h7.6"
      fill="none"
      stroke="currentColor"
      stroke-width="1.2"
      stroke-linecap="round"
    />
  `,
  // A shield behind two crossed sabres: the army's headquarters.
  army: svg`
    <path
      d="M12 21c3.6-1.6 6-4.8 6-9V6.2L12 3.4 6 6.2V12c0 4.2 2.4 7.4 6 9z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linejoin="round"
    />
    <path
      d="M9 8.6l6 6.2M15 8.6l-6 6.2"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
    />
  `,
  // A globe with a handshake's arm across it: diplomacy.
  diplomacy: svg`
    <path
      d="M12 21.4a9.4 9.4 0 100-18.8 9.4 9.4 0 000 18.8z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.3"
    />
    <path
      d="M2.9 12h18.2M12 2.7c2.6 2.6 4 5.9 4 9.3s-1.4 6.7-4 9.3c-2.6-2.6-4-5.9-4-9.3s1.4-6.7 4-9.3z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.1"
    />
    <path
      d="M7.6 14.6l2.3-1.8 2.1 1.2 2.1-1.2 2.3 1.8"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  `,
  // A coin with a milled edge: gold.
  gold: svg`
    <path
      d="M12 21a9 9 0 100-18 9 9 0 000 18z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
    />
    <path
      d="M12 17.4a5.4 5.4 0 100-10.8 5.4 5.4 0 000 10.8z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.1"
    />
    <path
      d="M12 4.4v2M12 17.6v2M4.4 12h2M17.6 12h2"
      fill="none"
      stroke="currentColor"
      stroke-width="1.2"
      stroke-linecap="round"
    />
  `,
  // Shoulders and a head: the manpower pool.
  manpower: svg`
    <path
      d="M12 11.2a3.4 3.4 0 100-6.8 3.4 3.4 0 000 6.8z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
    />
    <path
      d="M4.6 20.4c0-3.4 3.3-5.6 7.4-5.6s7.4 2.2 7.4 5.6"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
    />
  `,
  // A factory hall with its saw-tooth roof: industry.
  factory: svg`
    <path
      d="M3.5 20.5V9.6l5 2.4V9.6l5 2.4V6.4h6.5v14.1z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linejoin="round"
    />
    <path
      d="M7 17h2.4M11.8 17h2.4M16.6 17H19"
      fill="none"
      stroke="currentColor"
      stroke-width="1.2"
      stroke-linecap="round"
    />
  `,
  // Two sabres crossed: at war.
  war: svg`
    <path
      d="M4.4 4.4l7.2 9.4M19.6 4.4l-7.2 9.4"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
    />
    <path
      d="M6.6 19.6l3.4-3.4M17.4 19.6l-3.4-3.4"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
    />
    <path
      d="M3.4 3.2h3.4M17.2 3.2h3.4"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
    />
  `,
  // An olive branch: peace.
  peace: svg`
    <path
      d="M5 19.5c4.2-1 8-4.4 10.6-9"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
    />
    <path
      d="M8.4 16.2c-1.6-.2-2.8-1-3.6-2.4 1.6-.4 2.8 0 3.6 1M11.4 13.2c-.6-1.5-.4-2.9.6-4.2 1 1.3 1.2 2.7.6 4.2M14.2 9.2c.4-1.6 1.4-2.6 3-3 .2 1.6-.4 2.8-1.6 3.4"
      fill="none"
      stroke="currentColor"
      stroke-width="1.2"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  `,
  search: svg`
    <path
      d="M10.6 17.2a6.6 6.6 0 100-13.2 6.6 6.6 0 000 13.2zM15.4 15.4L20 20"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
    />
  `,
  close: svg`
    <path
      d="M6 6l12 12M18 6L6 18"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linecap="round"
    />
  `,
  clock: svg`
    <path
      d="M12 21a9 9 0 100-18 9 9 0 000 18z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
    />
    <path
      d="M12 7.2V12l3.2 1.9"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  `,
  play: svg` <path d="M7.5 4.8l11 7.2-11 7.2z" /> `,
  pause: svg` <path d="M7 4.6h3.4v14.8H7zM13.6 4.6H17v14.8h-3.4z" /> `,
  // A block of buildings: a city.
  city: svg`
    <path
      d="M3.6 20.4V10.6h5v4.2h4.2V6.2h5v14.2z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linejoin="round"
    />
    <path
      d="M5.6 13.2h1.4M5.6 16.2h1.4M12.8 9.2h1.4M12.8 12.4h1.4M12.8 15.6h1.4M15.4 9.2h1.4M15.4 12.4h1.4M15.4 15.6h1.4"
      fill="none"
      stroke="currentColor"
      stroke-width="1.1"
      stroke-linecap="round"
    />
    <path
      d="M3.2 20.4h17.6"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
    />
  `,
  // An anchor: a harbour.
  port: svg`
    <path
      d="M12 3.4v16.8"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
    />
    <path
      d="M12 7.2a2.4 2.4 0 100-4.8 2.4 2.4 0 000 4.8z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
    />
    <path
      d="M5 12.6h14"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
    />
    <path
      d="M4.6 13.4a7.6 7.6 0 007.4 7 7.6 7.6 0 007.4-7"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
    />
  `,
  // A shield: a defence post.
  defense: svg`
    <path
      d="M12 3.4l7.2 2.6v6c0 4-3 7-7.2 8.6-4.2-1.6-7.2-4.6-7.2-8.6v-6z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linejoin="round"
    />
    <path
      d="M12 8v6"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
    />
  `,
  // A missile standing in its silo hatch.
  silo: svg`
    <path
      d="M12 3.2c1.9 2 2.8 4.4 2.8 7.2v3.4H9.2v-3.4c0-2.8.9-5.2 2.8-7.2z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linejoin="round"
    />
    <path
      d="M9.2 11.4L7 14.4h10l-2.2-3"
      fill="none"
      stroke="currentColor"
      stroke-width="1.3"
      stroke-linejoin="round"
    />
    <path
      d="M4.2 20.4l3-4h9.6l3 4z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linejoin="round"
    />
  `,
  // A launcher with its radar sweep: a SAM site.
  sam: svg`
    <path
      d="M13.4 4.6l4.2 4.2-6.4 6.4-4.2-4.2z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linejoin="round"
    />
    <path
      d="M8.6 9.4l-2 4.2 3.8 3.8 4.2-2"
      fill="none"
      stroke="currentColor"
      stroke-width="1.3"
      stroke-linejoin="round"
    />
    <path
      d="M4.2 20.2l3.2-3.2"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
    />
    <path
      d="M3.6 9.6a7.4 7.4 0 015.2-5.8"
      fill="none"
      stroke="currentColor"
      stroke-width="1.3"
      stroke-linecap="round"
    />
  `,
  // A hull with its mast: a warship.
  warship: svg`
    <path
      d="M3.6 13.6h16.8l-2.2 5.2H5.8z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linejoin="round"
    />
    <path
      d="M9.4 13.2V8.6h6.2v4.6"
      fill="none"
      stroke="currentColor"
      stroke-width="1.3"
      stroke-linejoin="round"
    />
    <path
      d="M12.4 8.4V3.4"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
    />
    <path
      d="M3 19h18"
      fill="none"
      stroke="currentColor"
      stroke-width="1.3"
      stroke-linecap="round"
    />
  `,
  // A rising mushroom cloud: an atom bomb.
  bomb: svg`
    <path
      d="M8.4 8.6a4.2 4.2 0 018.4 0c0 1.6-.8 2.6-1.8 3.6-.8.8-1.2 1.6-1.2 2.8h-2.4c0-1.2-.4-2-1.2-2.8-1-1-1.8-2-1.8-3.6z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linejoin="round"
    />
    <path
      d="M9.6 18.2h4.8l1.8 3H7.8z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.3"
      stroke-linejoin="round"
    />
    <path
      d="M6 11.2H3.2M20.8 11.2H18"
      fill="none"
      stroke="currentColor"
      stroke-width="1.3"
      stroke-linecap="round"
    />
  `,
  // Two warheads over the cloud: a hydrogen bomb.
  hydrogen: svg`
    <path
      d="M12 4.2c1.7 1.8 2.5 3.8 2.5 6.2v2.6h-5v-2.6c0-2.4.8-4.4 2.5-6.2z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linejoin="round"
    />
    <path
      d="M9.5 15.4h5l1.6 4.8H7.9z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.3"
      stroke-linejoin="round"
    />
    <path
      d="M4.6 8.4l2.4-2M19.4 8.4l-2.4-2"
      fill="none"
      stroke="currentColor"
      stroke-width="1.3"
      stroke-linecap="round"
    />
  `,
  // Three warheads on one flight: a MIRV.
  mirv: svg`
    <path
      d="M12 3.6c1.5 1.6 2.2 3.3 2.2 5.4v3.2h-4.4V9c0-2.1.7-3.8 2.2-5.4z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linejoin="round"
    />
    <path
      d="M5.2 13.2c1.2 1.2 1.8 2.6 1.8 4.2v1.4H3.4v-1.4c0-1.6.6-3 1.8-4.2zM18.8 13.2c1.2 1.2 1.8 2.6 1.8 4.2v1.4h-3.6v-1.4c0-1.6.6-3 1.8-4.2z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.3"
      stroke-linejoin="round"
    />
    <path
      d="M10.6 20.4h2.8M4.4 20.4h1.4M18.2 20.4h1.4"
      fill="none"
      stroke="currentColor"
      stroke-width="1.3"
      stroke-linecap="round"
    />
  `,
  // A gear: the settings the stock right bar used to carry.
  settings: svg`
    <path
      d="M12 8.4a3.6 3.6 0 100 7.2 3.6 3.6 0 000-7.2z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
    />
    <path
      d="M12 3.4v3M12 17.6v3M3.4 12h3M17.6 12h3M5.9 5.9l2.1 2.1M16 16l2.1 2.1M18.1 5.9L16 8M8 16l-2.1 2.1"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
    />
  `,
  // Four corners opening out: fullscreen.
  fullscreen: svg`
    <path
      d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  `,
  // A door with an arrow leaving it: exit to the menu.
  exit: svg`
    <path
      d="M14 4h5v16h-5M3.5 8.5L9 12l-5.5 3.5"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <path
      d="M9 12H3.5"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
    />
  `,
  // A speedometer needle: the game's speed steps.
  speed: svg`
    <path
      d="M3.6 17.6a9 9 0 1116.8 0"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
    />
    <path
      d="M12 17.2l4.4-6"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linecap="round"
    />
  `,
};

/**
 * One icon, `size` px square. Decorative by default (`aria-hidden`): the text
 * beside it is the accessible name.
 */
export function icon(name: IconName, size = 16): TemplateResult {
  return svg`
    <svg
      width=${size}
      height=${size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      style="display:block;flex:none"
    >
      ${PATHS[name]}
    </svg>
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
