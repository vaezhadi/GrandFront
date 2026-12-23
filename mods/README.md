# GrandFront mods

A mod is a folder under `mods/` with three files the game reads:

| File                 | What it is                                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `regions.json`       | The regions of the map: id, name, continent, terrain, tile count, centroid, land neighbors, sea crossings and base population. |
| `region-grid.bin`    | Which region every map tile is in, as a compact run-length file. See `packages/engine-lib/src/regions/RegionGrid.ts`.          |
| `scenario_1936.json` | Who owns which regions on the start date, with the clock and each country's flag, colour and ideology.                         |

The engine and client contain no country or region data. They read these files
and check them with the schemas in
`packages/engine-api/src/regions/RegionSchemas.ts` and the cross-checks in
`packages/engine-lib/src/regions/RegionWorld.ts`.

## How the game reads a mod

`src/client/regions/BaseMod.ts` fetches `mods/base/regions.json`,
`mods/base/region-grid.bin` and `mods/base/scenario_1936.json` as public assets,
validates them and joins them into one `RegionWorld` plus its `WorldClock`:

- The country picker (`#grandfront`) paints the scenario's ownership on its own
  canvas, straight from the grid, and hands the picked country to the game (see
  "Starting a game").
- `RegionController` uploads the grid to the renderer, which draws the regions'
  **borders only** (`RegionPass`) above the pixel territory, highlights the
  region under the cursor and opens the region panel on click. A region is a
  state drawn on the map, never a block of colour: the ground inside it belongs
  to whoever the engine says owns it, tile by tile.
- `region-panel` shows the clicked state: its name, terrain, tiles and
  population, the scenario country that held it in 1936, and who holds its
  ground now — with the war and alliance orders for that player.
- `world-clock` shows the scenario's date and time in the top bar; the game's
  tick count is mapped onto `WorldClock`, whose pace is `ticksPerDay`.

Only the runtime files are published (`HASHED_PUBLIC_ASSET_GLOBS` in
`src/server/PublicAssetManifest.ts`); `source/` is generator input and is not
part of a build. A dev server serves the repository it runs from, so there it
can be fetched like any other file in the tree. A grid only covers the map it was generated for, so the overlay is
skipped on any other map.

## The base mod

`mods/base/` is the 1936 world. It is generated, not hand-edited. Its sources
live in `mods/base/source/`:

| Source                | What it is                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| `territories.json`    | Which 1936 territory every land tile belongs to.                                                 |
| `territory-grid.json` | The rasterised result of `territories.json`, written by `npm run gen-territories`.               |
| `regions.json`        | The region seeds: a name, a longitude/latitude and a rough mid-1930s population for each region. |
| `sea-crossings.json`  | Named sea links between regions, such as the English Channel and the Strait of Gibraltar.        |
| `scenario_1936.json`  | The 1936 countries by the territories they hold.                                                 |

Regenerate the mod with:

```sh
npm run gen-regions
npm run gen-regions -- --check   # fail if the files are out of date
```

`scripts/generate-regions.ts` grows the regions from their seeds, works out
their borders and sea crossings, expands the scenario's territories into
regions, and validates the result. The same inputs always give the same files.

## Territories

`territories.json` groups present-day provinces (by ISO 3166-2 code, or a whole
country by its three-letter code) into 1936 territories, then applies patches
that redraw the borders that have moved since. The base provinces are Natural
Earth 1:10m admin-1 states and provinces (public domain, commit
`ca96624a56bd078437bca8184e78163e5039ad19`), named in the file. Antarctica is
unplayable and has no regions.

`npm run gen-territories` rasterises `territories.json` into
`territory-grid.json`. It downloads the Natural Earth file from the GitHub API
unless `--source <path>` is given.

## Regions

Region ids are lower-case words joined by underscores, made from the region
name unless `id` is given. The order of `regions.json` matters: value `n` in
`region-grid.bin` is the region at index `n - 1`, and `0` is no region.

`tileCount` counts land tiles only; rivers and lakes inside a region belong to
it in the grid but not in the count. `centroid` is always a tile of the region.
`neighbors` are regions sharing a land or river border; `seaCrossings` are
regions reached over a strait or sea lane. Every region is reachable from every
other by those links.

Populations are rough mid-1930s estimates for play, not census figures. Borders
are present-day provinces with hand-drawn corrections, so they are close to
1936 rather than exact.

## Scenario

`scenario_1936.json` starts on `1936-01-01` with 4 ticks per day (00:00, 06:00,
12:00 and 18:00). A country has a three-letter code, a display name, a flag
(the file name in `resources/flags/` without `.svg`), a hex color, an ideology,
a capital region and the regions it owns.
`overlord` marks dominions, protectorates and puppets.

The source `scenario_1936.json` lists countries by territory; the generator
expands that into the `ownedRegionIds` of the generated file.

## Starting a game

A 1936 game is an OpenFront game that starts with the scenario's ownership
already on its map. `src/client/grandfront/ScenarioSetup.ts` turns the picked
country into a singleplayer `GameStartInfo` plus a `ScenarioStart`
(`packages/engine-api/src/game/ScenarioStart.ts`): the countries, their capitals
and what each starts with, and one country number per tile, read from
`region-grid.bin`, the scenario and the regions and nothing else.

`applyScenarioStart` (`packages/engine/src/game/ScenarioStart.ts`) is the only
engine code that knows about a scenario. It paints the tiles through the same
`Player.conquer` path an attack takes, gives each country its capital, its
troops and its cities, takes the picked country over for the player, and ends
the spawn phase. It adds no execution of its own, so from tick 0 on the game is the pixel
engine: attacks take tiles one at a time, and the mod's regions are not
consulted again.

What a country starts with comes from the population of the regions it holds:
`ScenarioSetup.ts` sums their `basePopulation` and hands the engine one man per
500 people as starting troops, and a capital of a country over 30 million people
starts at city level 2, over 100 million at level 3. The engine clamps the
troops to its own floor and ceiling, so a great power starts strong and a minor
state starts with enough to defend itself. From then on it is ordinary
OpenFront: cities, ports, factories, trains and troops are built and fought for
in the pixel engine.

## Controls in a 1936 game

The engine's keybinds are the game's, with one exception: a scenario game pauses
on `Space`, as a strategy game does, and holds the alternate view (which
OpenFront puts on `Space`) on `V` instead. `src/client/grandfront/ScenarioMode.ts`
carries the flag, `ClientGameRunner` sets it from the scenario start a client
game was created with, and `InputHandler` reads it for those two keys only — a
stock game, a replay or the editor keeps `Space` for the view. Speed is `1x`–`5x`
on `,` and `.`, and the clock under the HUD runs four ticks to the day from
`1936-01-01 00:00`.
