# GrandFront UI reference screenshots

The images in this folder are **reference only**: screenshots of another
strategy game's interface, kept so that every later GrandFront prompt can look
at the same pictures while building the HUD.

They are **not** part of the game. Nothing in `src/`, `resources/`, `public/`
or the shipped bundle reads them, and they must never be copied there: this
folder is developer material, the same way `mods/base/source/` is generator
input rather than a runtime file.

## What to take from them

- The **surface language**: dark gunmetal/steel panels, a thin brass or gold
  hairline, an ink-dark outer rim, small inset highlights, soft drop shadows.
- **Typography**: small letter-spaced caps for section headers, tight
  tabular numerals for stats, restrained body text.
- **Icon style**: flat, single-colour vector glyphs with crisp geometry — the
  custom SVG icons in `src/client/hud/grandfront/Icons.ts` follow it.
- **Hierarchy**: a header strip with the country's emblem and its headline
  numbers, a strip of tab icons beneath it, one drawer that swaps its content,
  and a map that keeps the panel's weight at the edges.
- **The map's mood**: deep desaturated navy water, muted military country
  colours laid over readable terrain, ink country borders and thin state
  borders, country names set across their territory.

## What not to take from them

The screenshots show mechanics GrandFront does not have and is not adding here:
stability, war support, political power, command power, air and navy theatres,
production lines of specific historical equipment, division templates, and so
on. Do not build a control for something just because it is visible in a
reference screenshot. Only the GrandFront features named in the current prompt
are in scope; the rest of the aesthetic alone carries over.

## The files

| File                    | Shows                                                                                                         |
| ----------------------- | ------------------------------------------------------------------------------------------------------------- |
| `image-1.png`           | A small political map view with the country panel and flags.                                                  |
| `image-2.png`           | A wide map view: country names, borders and a top bar.                                                        |
| `ylva-ljungqvist-*.jpg` | Panels of the same interface: war overview, production, commanders, events, division designer and the picker. |

When styling a new GrandFront panel or tab, open two or three of these beside
the spec for the current prompt.
