#!/usr/bin/env python3
"""Build the GrandFront logo assets from the provided artwork.

Input: the steel-plate GRAND FRONT artwork (RGBA PNG, transparent around
the plate). Outputs:

- resources/images/grandfront/logo.webp — the plate, cropped to its alpha
  bounding box, scaled to 1200px wide and encoded as WebP (the steel
  texture is photographic; PNG would be over a megabyte). Used in the nav
  bars, the play page and the menu splash (desktop + mobile).
- proprietary/icons/icon512_maskable.png / icon512_rounded.png — the plate
  composited on black in a 512x512 canvas (maskable uses the safe 80%
  width; rounded fills 94%).

The OpenFront logo files these replace stay in the tree unused, so any
missed reference still resolves.
"""

import pathlib
import sys

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT_LOGO = ROOT / "resources/images/grandfront/logo.webp"
OUT_MASKABLE = ROOT / "proprietary/icons/icon512_maskable.png"
OUT_ROUNDED = ROOT / "proprietary/icons/icon512_rounded.png"


def icon(plate: Image.Image, fill_width: float) -> Image.Image:
    canvas = Image.new("RGBA", (512, 512), (0, 0, 0, 255))
    target_w = round(512 * fill_width)
    target_h = round(plate.height * target_w / plate.width)
    resized = plate.resize((target_w, target_h), Image.LANCZOS)
    canvas.paste(
        resized,
        ((512 - target_w) // 2, (512 - target_h) // 2),
        resized,
    )
    return canvas.convert("RGB")


def main() -> None:
    if len(sys.argv) != 2:
        print("usage: make_logo.py <artwork.png>", file=sys.stderr)
        sys.exit(1)
    art = Image.open(sys.argv[1]).convert("RGBA")
    bbox = art.getchannel("A").getbbox()
    if bbox is None:
        print("artwork has no visible content", file=sys.stderr)
        sys.exit(1)
    pad = 10
    box = (
        max(0, bbox[0] - pad),
        max(0, bbox[1] - pad),
        min(art.width, bbox[2] + pad),
        min(art.height, bbox[3] + pad),
    )
    plate = art.crop(box)
    logo = plate.resize(
        (1200, round(plate.height * 1200 / plate.width)), Image.LANCZOS
    )
    OUT_LOGO.parent.mkdir(parents=True, exist_ok=True)
    logo.save(OUT_LOGO, "WEBP", quality=84, method=6)
    icon(plate, 0.8).save(OUT_MASKABLE, optimize=True)
    icon(plate, 0.94).save(OUT_ROUNDED, optimize=True)
    print(f"wrote {OUT_LOGO.relative_to(ROOT)} ({logo.width}x{logo.height})")
    print(f"wrote {OUT_MASKABLE.relative_to(ROOT)}")
    print(f"wrote {OUT_ROUNDED.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
