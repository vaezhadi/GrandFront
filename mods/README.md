# GrandFront mods

A mod is a folder under `mods/` with four files the game reads:

| File                 | What it is                                                                                                                                               |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `regions.json`       | The regions of the map: id, name, continent, terrain, tile count, centroid, land neighbors, sea crossings and base population.                           |
| `region-grid.bin`    | Which region every map tile is in, as a compact run-length file. See `packages/engine-lib/src/regions/RegionGrid.ts`.                                    |
| `scenario_1936.json` | Who owns which regions on the start date, with the clock, manpower settings and each country's starting divisions.                                       |
| `divisions.json`     | The division templates (`infantry`, `armor`, `mountaineer`) and the combat rules they fight under. Read by the scenario pipeline; see "Starting a game". |

The engine and client contain no country or region data. They read these files
and check them with the schemas in
`packages/engine-api/src/regions/RegionSchemas.ts` and the cross-checks in
`packages/engine-lib/src/regions/RegionWorld.ts`.

## How the game reads a mod

`src/client/regions/BaseMod.ts` fetches `mods/base/regions.json`,
`mods/base/region-grid.bin`, `mods/base/scenario_1936.json` and
`mods/base/divisions.json` as public assets, validates them and joins them into
one `RegionWorld` plus its `WorldClock` and the divisions the scenario deploys:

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

Only the four runtime files are published (`HASHED_PUBLIC_ASSET_GLOBS` in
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
12:00 and 18:00) and 1000 manpower per division. A country has a three-letter
code, a display name, a flag (the file name in `resources/flags/` without
`.svg`), a hex color, an ideology, a capital region and the regions it owns.
`overlord` marks dominions, protectorates and puppets.

The source `scenario_1936.json` lists countries by territory; the generator
expands that into the `ownedRegionIds` of the generated file.

## Divisions

`divisions.json` is the mod's army list, and every number a fight is decided by.

`templates` are the kinds of division a country fields. Each has an id and a
name, a `manpowerCost` (men taken from the country's pool to raise one), its
`maxStrength` (a fresh division's full complement), `softAttack` — what it adds
to an attack — `defense` — what it adds while holding — `speed` (map tiles it
covers per tick when marching) and a terrain modifier for `plains`, `highland`
and `mountain`.

| Template      | Strength | Attack | Defense | Speed | Terrain                        |
| ------------- | -------- | ------ | ------- | ----- | ------------------------------ |
| `infantry`    | 100      | 12     | 18      | 4     | plains best                    |
| `armor`       | 100      | 24     | 14      | 8     | plains bonus, mountain penalty |
| `mountaineer` | 100      | 14     | 20      | 4     | mountain and highland bonus    |

`rules` are everything the combat and fatigue maths reads. Nothing in the
engine or the client hard-codes a tuning number: change a value here and the
whole system moves with it.

```jsonc
"rules": {
  "navalLandingPenalty": 0.4,   // an attack across the sea fights this much weaker
  "fatigue": {
    "perTickInBattle": 7,       // fatigue a division gains per tick in a fight
    "terrainGain": { "plains": 1, "highland": 1.4, "mountain": 2.2 },
    "losingMultiplier": 2.5,    // extra fatigue while being pushed back
    "max": 100,
    "whiteAt": 25,              // stage thresholds, in fatigue
    "yellowAt": 55,
    "redAt": 85,
    "reinforcementMinShare": 0.25, // gain is divided by friendly density
    "reinforcementMaxShare": 2,    // ... between these two bounds
    "restTicks": 4,             // one day, four ticks, to clear to fresh
    "whiteAttack": 0.1,         // the share of an attack a skull costs
    "whiteDefense": 0.05,
    "yellowAttack": 1,          // 1 = all of it: yellow cannot attack at all
    "yellowDefense": 0.25,
    "yellowPureDefenseBonus": 0.15, // ... but a pure defender gets this back
    "redAttack": 1,
    "redDefense": 0.45
  },
  "push": {
    "pushThreshold": 60,        // a score at or above this moves the line
    "maxPushTilesPerTick": 6,   // fastest a front can move
    "frontRadius": 28,          // how far around a battle the front is read
    "frontRefreshTicks": 4,
    "flankBonus": 0.1,          // per extra direction of attack
    "maxDirections": 4,
    "superiorityWeight": 0.5,   // how much more troops than the other side count
    "superiorityCap": 0.5,
    "citySupportRadius": 32,    // friendly cities near the front, and what each
    "citySupportBonus": 0.1,    // ... adds
    "factorySupportRadius": 32,
    "factorySupportBonus": 0.05,
    "outnumberedBelow": 0.5,    // below this share of divisions, a penalty
    "outnumberedPenalty": 0.2,
    "terrainDefense": { "plains": 0, "highland": 0.1, "mountain": 0.2 },
    "terrainAttack": { "plains": 0, "highland": 0.15, "mountain": 0.3 },
    "attritionPerTick": 0.02,   // strength lost per tick of fighting
    "strengthRecoveryPerTick": 0.01,
    "moveTilesPerTick": 1,      // badges march this fast behind the line
    "aiAttackSuperiority": 1.6  // how much of an edge a bot needs to attack
  }
}
```

### How a battle is decided

Every tick, each contested front is scored from the two sides' effective
attack and defense. A side's power is the sum over its engaged groups of
`softAttack` (or `defense`) × divisions × strength, each multiplied by every
modifier that applies: the terrain of the fought-over ground, the navy penalty
for a landing, the flanking bonus for attacking from more than one direction,
friendly cities and factories within support radius, the troop-density
superiority bonus, the outnumbered penalty and the skulls' attack and defense
cuts. The bureau in the engine returns those modifiers as a list, which is the
only thing the HUD's breakdown panel draws.

    score = 100 × attackerPower / (attackerPower + defenderPower)

A score of `pushThreshold` (60) or more means the attacker is pushing; 40 or
below hands the line to the defender; anything between is a stalemate where
nobody moves. The stronger side takes
`round(maxPushTilesPerTick × |score − 50| / 50)` tiles a tick — the line
moves through the pixel map, one tile at a time, never through a region.

### The three skulls

`fatigue` climbs every tick a group is in battle, faster in the hills and
mountains (`terrainGain`) and much faster while it is the side being pushed
(`losingMultiplier`). Reinforcements thin it out: the gain is divided by how
densely friendly divisions stand on that border, so a crowded front costs each
division less (`reinforcementMinShare`…`reinforcementMaxShare`). Four ticks —
one day — out of offensive combat clears it all the way back to fresh
(`restTicks`).

| Stage        | Threshold (`whiteAt`/`yellowAt`/`redAt`) | What it does                                                                                                                                                                                                                           |
| ------------ | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fresh        | below 25                                 | nothing; no icon                                                                                                                                                                                                                       |
| White skull  | 25                                       | `whiteAttack` / `whiteDefense` shaved off: a dent, still an army                                                                                                                                                                       |
| Yellow skull | 55                                       | cannot attack at all (`yellowAttack: 1` means the whole attack is lost) — it may still follow an advancing line, but it adds nothing — and `yellowDefense` is cut; a group that is purely defending gets `yellowPureDefenseBonus` back |
| Red skull    | 85                                       | `redAttack` and `redDefense` gone: on the edge of collapse, and the line moves through it                                                                                                                                              |

The badge on the map therefore carries one skull, white, yellow or red, and no
other meter: there are deliberately no organisation or strength bars.

A saved game carries the templates and rules it was played with, so a
restored game keeps its armies even though it is never handed the scenario
again.

The scenario's starting army lives in each country's `divisions`:
`{ template, count, regionId }`, where `regionId` must be one of the regions
that country owns. The generator places majors' divisions on their capitals and
borders and gives every country at least two infantry divisions; a country's
pool of manpower is `manpowerPerDivision` men per division it can raise.

## Starting a game

A 1936 game is an OpenFront game that starts with the scenario's ownership
already on its map. `src/client/grandfront/ScenarioSetup.ts` turns the picked
country into a singleplayer `GameStartInfo` plus a `ScenarioStart`
(`packages/engine-api/src/game/ScenarioStart.ts`): the countries, their capitals
and starting armies, and one country number per tile, read from
`region-grid.bin` and the scenario and nothing else.

`applyScenarioStart` (`packages/engine/src/game/ScenarioStart.ts`) is the only
engine code that knows about a scenario. It paints the tiles through the same
`Player.conquer` path an attack takes, gives each country its capital, its army
and its cities, takes the picked country over for the player, and ends the spawn
phase. It adds no execution of its own, so from tick 0 on the game is the pixel
engine: attacks take tiles one at a time, and the mod's regions are not
consulted again.

So `divisions.json`'s `divisions` size each country's starting army (1000 men
per division) and its capital city's level; the `rules` above are what
`packages/engine/src/divisions/` reads every tick to decide where the pixel
front moves.

## Controls in a 1936 game

Armies are ordered on the map, not from a menu:

- **Left-click** a division badge to select that group; **shift-click** adds or
  removes one, so a group of them can be picked.
- **Right-click** a tile of your own to march the selected groups there, or an
  enemy-held border while at war to put them on the offensive. Friendly groups
  already sitting on a war border engage on their own.
- Need more men? With a group selected, the bar at the bottom of the screen
  raises a new division of a chosen template from the nearest city you own,
  paid for out of your manpower.
- A **battle bubble** — the circle with a 0–100 score — sits on the middle of a
  contested border: green while your side is winning, red while you are being
  pushed back. Click it for the breakdown, which lists every modifier behind
  that number as an advantage (green) or a deficit (red).

The engine's keybinds are the game's, with one exception: a scenario game pauses
on `Space`, as a strategy game does, and holds the alternate view (which
OpenFront puts on `Space`) on `V` instead. `src/client/grandfront/ScenarioMode.ts`
carries the flag, `ClientGameRunner` sets it from the scenario start a client
game was created with, and `InputHandler` reads it for those two keys only — a
stock game, a replay or the editor keeps `Space` for the view. Speed is `1x`–`5x`
on `,` and `.`, and the clock under the HUD runs four ticks to the day from
`1936-01-01 00:00`.
