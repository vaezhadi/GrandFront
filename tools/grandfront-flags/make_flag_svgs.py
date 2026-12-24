#!/usr/bin/env python3
"""Embed downloaded historical flag images as resources/flags/<stem>.svg.

The game resolves every flag as `flags/<stem>.svg` (scenario start,
editor picker, stock HUD), and the region generator verifies that file
exists. The historical artwork sourced for the 1936 scenario (see
manifest.json in this directory) is distributed as PNG renders, so each
download is embedded verbatim (resized to at most 640px, re-encoded
losslessly as PNG) inside a minimal SVG document. Browsers render the
embedded image identically; no flag plumbing changes.

Usage: make_flag_svgs.py <downloads-dir> <flags-out-dir>
"""

import base64
import io
import json
import sys
from pathlib import Path

from PIL import Image

MAX_EDGE = 640


def png_bytes(path: Path) -> tuple[bytes, int, int]:
    image = Image.open(path)
    if getattr(image, "is_animated", False):
        image.seek(0)
    if image.mode not in ("RGB", "RGBA"):
        image = image.convert("RGBA" if "transparency" in image.info or image.mode in ("LA", "RGBA") else "RGB")
    image.thumbnail((MAX_EDGE, MAX_EDGE), Image.LANCZOS)
    out = io.BytesIO()
    image.save(out, format="PNG", optimize=True)
    return out.getvalue(), image.width, image.height


def main() -> int:
    if len(sys.argv) != 3:
        print(__doc__)
        return 2
    downloads = Path(sys.argv[1])
    out_dir = Path(sys.argv[2])
    manifest = json.loads((Path(__file__).parent / "manifest.json").read_text())
    for entry in manifest["flags"]:
        data, width, height = png_bytes(downloads / entry["file"])
        encoded = base64.b64encode(data).decode()
        svg = (
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" '
            f'width="{width}" height="{height}">\n'
            f'<!-- Historical flag of {", ".join(entry["countries"])} '
            f'({entry["validity"]}). Source: {entry["source"]}. '
            "Downloaded render embedded unchanged (resized <=640px, lossless PNG). -->\n"
            f'<image width="{width}" height="{height}" preserveAspectRatio="none" '
            f'href="data:image/png;base64,{encoded}"/>\n'
            "</svg>\n"
        )
        target = out_dir / f'{entry["stem"]}.svg'
        target.write_text(svg)
        print(f'{target}  {width}x{height}  {len(data)} bytes embedded')
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
