# GrandFront country colours HOI4 pass

Every country in the 1936 scenario renders in the fixed colour Hearts of
Iron IV assigns it on the political map (`common/countries/colors.txt`,
`color`, not `color_ui`). The values live in mod data —
`ScenarioCountry.color` in `mods/base/source/scenario_1936.json` — never in
code, per `agent.md`. The engine threads the colour to the renderer the
same way it threads a nation's flag (`PlayerInfo.nationColor` →
`PlayerUpdate.nationColor` → the player's colour cosmetic), so a mod that
recolours a country recolours the map, the HUD chips and replays alike.

## Provenance

`manifest.json` records, per country code, the colour, the HOI4 tag it was
taken from, and its source. Vanilla values were cross-checked across three
independent public mirrors of HOI4's `colors.txt`; all three agree on every
tag used here. HSV entries were converted to sRGB at full precision.

Judgement calls, also recorded in the manifest:

- **Shared vanilla defaults kept.** HOI4 leaves many minor nations at the
  same default colours (e.g. `#9882bf`, `#abbe98`). They are kept as-is:
  the point of the pass is HOI4's assignments, defaults included.
- **DNZ (Free City of Danzig)** has no HOI4 tag at all — in vanilla 1936
  the territory is German and Polish. The mod's existing colour is kept.
- **DEI (Dutch East Indies)** has no entry in the vanilla mirrors
  consulted, so Kaiserreich's `colors.txt` value (`#ff8000`) is used.
- Our codes differ from HOI4 tags where the mod predates them (`GBR` for
  HOI4 `ENG`, `CHN` for `CHI`, ...); the manifest's `hoi4Tag` column is the
  mapping. `AUT` takes HOI4 `AUS` (Austria) while `AUS` (Australia) takes
  HOI4 `AST`; `IRN` and `PER` both take HOI4 `PER`.

## Changing a colour

Edit `manifest.json`, then:

```
python3 tools/grandfront-colors/apply_colors.py
npm run gen-regions
```

`tests/grandfront/ScenarioColors1936.test.ts` fails if the scenario data
and the manifest disagree.
