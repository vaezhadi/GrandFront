# GrandFront HUD artwork

The HUD's surfaces and emblem are produced assets, not CSS approximations.
This folder holds the pipeline that turns outside artwork into the files the
client ships under `resources/images/grandfront/`.

## What ships

| File                      | What it is                                                      | Used by                                                        |
| ------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------- |
| `textures/gunmetal.webp`  | Brushed dark gunmetal plate (generated, made seamless)          | `.gf-panel`, stock `.hud-panel` under `body.gf-1936`           |
| `textures/olive.webp`     | Weathered olive-drab painted steel (generated, made seamless)   | The country-menu drawer                                        |
| `textures/parchment.webp` | Dark aged parchment ground (generated, made seamless)           | `.gf-panel-inset` fields                                       |
| `textures/emblem.png`     | Brass eagle-and-shield crest, true alpha (generated, keyed out) | Country-menu header plaque                                     |
| `icons/*.svg`             | Lucide symbolic icons (vendored, ISC)                           | Every GrandFront glyph: tabs, stats, build bar, clock controls |

## Sources

- **Painterly artwork** (textures + emblem): generated with an image model
  from text prompts (kept in git history with this pass), on a flat
  `#FF00FF` backdrop for the emblem so it can be keyed cleanly. The raw
  generations live outside the repo (`~/gf-assets/` by default) and are not
  shipped; only the processed output is committed.
- **Symbolic icons**: [Lucide](https://lucide.dev) (`lucide-static`), vendored
  SVG files — professionally drawn, consistent 24px grid — with their ISC
  licence in `resources/images/grandfront/icons/LICENSE-lucide.txt`.
  They are drawn tinted by CSS mask (`currentColor`), so one file serves the
  cream idle and brass active states.

## Pipeline

`process_assets.py` (Pillow + NumPy) deterministically turns the sources
into the shipped textures/emblem:

1. Centre-crop square, resize to the 512px tile.
2. Flatten broad lighting gradients (sources vignette), keep the grain.
3. Edge-blend opposite borders so the tile wraps invisibly.
4. Tone: gunmetal gamma-lifted, olive/parchment desaturated, parchment
   darkened to an aged ground for dark inset fields.
5. Unsharp pass to restore grain lost in downscaling; WebP q84.
6. Emblem: distance-key the magenta with despill, erode alpha 1px to cut
   fringe, tight-crop with padding. Asserts all four corners are fully
   transparent and writes proof sheets (emblem on steel + checkerboard,
   2×2 texture tiling) for visual inspection before integration.

Run it with:

```sh
python3 -m venv /tmp/gfvenv && /tmp/gfvenv/bin/pip install pillow numpy
/tmp/gfvenv/bin/python tools/grandfront-assets/process_assets.py [src_dir] [out_dir]
```

Regenerate the painterly sources with the same prompts, key the emblem,
inspect the proof sheets, and only then integrate. Icons are replaced by
re-vendoring files and updating `ICON_FILES` in
`src/client/hud/grandfront/Icons.ts` — never by hand-drawing new glyphs.
