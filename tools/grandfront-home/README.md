# GrandFront home stage assets

The main menu (`<play-page>`) is the illustrated war-room stage from the
supplied template: the general at the map desk with the GRAND FRONT plate,
and the two riveted SINGLE PLAYER / MULTIPLAYER plates overlaid where the
template bakes them. This tool turns the supplied artwork into the shipped
assets under `resources/images/grandfront/home/`.

## Sources (./source/)

User-supplied originals, kept here so the build is reproducible:

- `Gemini_Generated_Image_31099b118d5163fa.jpeg` — the template mockup
  (1344x756). Shipped as `stage.webp`; its baked-in logo plate and menu
  plates are covered pixel-for-pixel by the live elements.
- `Gemini_Generated_Image_ea705e02de764131.png` — the SINGLE PLAYER /
  MULTIPLAYER plate pair on transparent. Split at the canvas midpoint and
  cropped to each plate's alpha bounding box.
- `Gemini_Generated_Image_968938b8137d4315.png` — a MULTIPLAYER plate with
  the brass COMING SOON tag. Only the tag is used (see below), so the two
  menu plates remain the matched pair from the previous file.

## Processing

`make_home_assets.py` (needs Pillow + SciPy, e.g. `pip install pillow scipy`):

- All supplied PNGs carry a faint alpha haze (values <= 10) over the whole
  canvas, so alpha is thresholded at 24 and re-feathered before cropping.
- Plates: tight alpha-bbox crop + 3px pad, WebP q92.
- Tag: the tag's bright brass (border + stencil letters) is segmented by
  warm colour (`R - B > 26`) against the neutral steel plate; the dark
  olive face barely passes, so the silhouette is the convex hull of the
  warm pixels (the border sits on the tag's edge), clipped to the source's
  opaque region, dilated 2px and feathered. Lossless WebP.
- Stage: the template JPEG re-encoded as WebP q88.

Run it from the repo root:

```
python3 tools/grandfront-home/make_home_assets.py
```

It prints the measured CSS percentages and rewrites `manifest.json`
(source files, output sizes, and the template geometry the percentages
were derived from).

## Geometry

Measured from the template JPEG (frame-edge row/column profiles, verified
against enlarged crops): the baked SINGLE PLAYER plate occupies
x 410-660, y 654-727 and MULTIPLAYER x 681-931, y 654-727 (of 1344x756);
the baked COMING SOON tag spans x 828-964, y 636-699. The live plates are
sized ~3px larger per side so no baked edge can peek out. The stage box in
`grandfront.css` is always the artwork's 16:9 (covering the viewport on
landscape, fitting the width on portrait), which keeps the overlays
registered at any window shape.
