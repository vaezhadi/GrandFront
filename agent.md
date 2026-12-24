# Agent rules for GrandFront

These rules are mandatory for any change made to this repository,
whether by a human or by an AI agent. If a change would break one of
them, stop and rework the change — do not ship it anyway.

## 1. No hardcoding — everything is modifiable via mods

**Hardcoding is strictly prohibited.** Everything in the game that a
mod author could reasonably want to vary must be data, supplied by a
mod, and read by the engine/client through the mod APIs — never baked
into code.

In particular, never hardcode in client or engine code:

- countries, nations, or factions (their codes, names, colours,
  ideologies, capitals, territories, or strength);
- flags or any other artwork selection tied to a specific country;
- regions, borders, terrain, populations, or start dates;
- scenario-specific balance numbers presented as game content.

Instead, read the value from the mod:

- Scenario content lives in `mods/base/source/` (the hand-authored
  source: `scenario_1936.json` with territories, `territories.json`,
  …). `mods/base/*.json` next to it is **generated** by
  `npm run gen-regions` — edit the source, then regenerate; never
  hand-edit generated output.
- A country's flag is its `flag` stem in the scenario data
  (`ScenarioCountry.flag`), resolved to `flags/<stem>.svg` through the
  shared helpers (`flagUrl` in `src/client/scenario/FlagUrl.ts`, and
  the `nationFlag` wire field → `cosmetics.flag` in `GameView`).
  A new surface that displays a country must use that stem from the
  scenario/mod data it was handed — never a per-country code-to-flag
  table in the component.
- Display identity in the HUD (name, colour, code, ideology, flag)
  comes from the resolved scenario country (`countryOf(...)` in
  `CountryMenu`, `ScenarioCountry` in the picker), falling back to the
  player's own view data only where a scenario country does not exist.
  Fallbacks must be generic (colour chip, emblem), never a guess at a
  specific country.

The test for a change: _could a mod author change this behaviour by
editing mod data alone, without touching `src/`?_ If not, the change
is wrong. Generic engine mechanics (physics, rendering, input,
transport) are code; game content is mods.

## 2. Flags specifically

- Flag artwork files live in `resources/flags/<stem>.svg` and are
  shared by maps, cosmetics, and languages — do not delete or repurpose
  a stem another surface uses; repoint scenario data instead.
- The 1936 scenario's flags are historical artwork downloaded per
  `tools/grandfront-flags/manifest.json` (source + validity interval
  per flag). A flag shown for a 1936 country must be the flag in use
  on the scenario start date (`mods/base/scenario_1936.json`
  `startDate`). `tests/grandfront/ScenarioFlags1936.test.ts` pins this.
- Every surface that shows a country displays its flag resolved from
  scenario data: the country picker (rows + preview), the country
  menu plaque, diplomacy and war rows, the region panel holder line,
  and the stock panels via the `nationFlag` plumbing. A surface with
  no valid flag stem degrades to its colour/emblem chip — it must
  never substitute a different country's flag.

## 3. Standing constraints

- This is a live production game: zero-regression tolerance. Run the
  affected test suites, typecheck, oxlint and oxfmt, and
  `npm run gen-regions -- --check` before considering any change done.
- Tests derive expectations from mod data where the behaviour is mod
  data (don't paste a country's flag/colours into a test as a magic
  expectation when the point is the plumbing).
- `docs/ui-reference/` is reference-only; never copy it into `src/`,
  `resources/`, or a bundle.
