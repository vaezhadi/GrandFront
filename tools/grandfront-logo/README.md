# GrandFront logo

The game logo is the riveted steel plate reading GRAND FRONT, supplied as
RGBA artwork with transparency around the plate. `make_logo.py` derives
the shipped assets from it:

- `resources/images/grandfront/logo.webp` — nav bars, play page and the
  menu splash (both desktop and mobile), replacing the OpenFront logo.
  WebP because the steel texture is photographic (PNG is >1 MB).
- `proprietary/icons/icon512_maskable.png` / `icon512_rounded.png` — the
  installed-app (PWA) icons, same paths as the OpenFront monograms they
  replace.

To regenerate after replacing the artwork:

```
python3 tools/grandfront-logo/make_logo.py <artwork.png>
```

The old OpenFront logo files (`images/OpenFrontLogo.svg`,
`images/OpenFront.png`, `images/OF.png`) remain in the tree unused so any
stale reference still resolves. The tab favicon (`images/Favicon.svg`, a
warship glyph with no wordmark) is unchanged.
