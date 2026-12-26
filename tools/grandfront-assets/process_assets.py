#!/usr/bin/env python3
"""GrandFront HUD artwork: post-process generated sources into shipped assets.

Asset-first pipeline (see tools/grandfront-assets/README.md): the painterly
sources are generated outside the game (AI image generation), then this script
turns them into the files the client ships:

- textures  -> seamless 512px WebP tiles (edge-blended so the wrap is invisible,
               level-adjusted to sit under the HUD's dark gradients)
- emblem    -> transparent PNG (magenta chroma-keyed with despill + a 1px
               alpha erosion so no magenta halo survives, tight-cropped)

Symbolic icons are not processed here: they are verified Lucide SVGs vendored
under resources/images/grandfront/icons/ (ISC, LICENSE-lucide.txt alongside).

Usage:  process_assets.py [source_dir] [out_dir]
Defaults: ~/gf-assets  resources/images/grandfront (from the repo root).
Requires Pillow + NumPy (pip install pillow numpy).
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / "gf-assets"
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("resources/images/grandfront")


def seam_blend(img: np.ndarray, band: int = 48) -> np.ndarray:
    """Blend opposite edges linearly so the tile wraps without a visible seam."""
    out = img.copy()
    h, w = img.shape[:2]
    ramp = np.linspace(0.0, 1.0, band, dtype=np.float32)[None, :, None]
    # Horizontal wrap: left edge fades into the right edge's continuation.
    out[:, :band] = img[:, :band] * ramp + img[:, -band:] * (1.0 - ramp)
    out[:, -band:] = img[:, -band:] * (1.0 - ramp) + img[:, :band] * ramp
    # Vertical wrap, same treatment on the blended result.
    ramp_v = np.linspace(0.0, 1.0, band, dtype=np.float32)[:, None, None]
    top = out[:band].copy()
    bottom = out[-band:].copy()
    out[:band] = top * ramp_v + bottom * (1.0 - ramp_v)
    out[-band:] = bottom * (1.0 - ramp_v) + top * ramp_v
    return out


def flatten_vignette(arr: np.ndarray) -> np.ndarray:
    """Divide out broad lighting gradients (generated sources vignette), keep grain."""
    lum = Image.fromarray(arr.astype(np.uint8)).convert("L").filter(ImageFilter.GaussianBlur(96))
    low = np.asarray(lum).astype(np.float32) / 255.0
    return arr / np.maximum(low[:, :, None], 0.12) * float(low.mean())


def texture(name: str, adjust) -> None:
    src = Image.open(SRC / f"{name}-source.png").convert("RGB")
    side = min(src.size)
    src = src.crop(((src.width - side) // 2, (src.height - side) // 2,
                    (src.width + side) // 2, (src.height + side) // 2))
    src = src.resize((512, 512), Image.LANCZOS)
    arr = flatten_vignette(np.asarray(src).astype(np.float32))
    arr = adjust(seam_blend(arr))
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    img = img.filter(ImageFilter.UnsharpMask(radius=2, percent=68, threshold=2))
    dest = OUT / "textures" / f"{name}.webp"
    dest.parent.mkdir(parents=True, exist_ok=True)
    img.save(dest, "WEBP", quality=84, method=6)
    mean = float(np.asarray(img).mean())
    print(f"{dest}: 512x512 webp, mean luminance {mean:.1f}/255, {dest.stat().st_size/1024:.0f} KB")


def key_out_magenta(src: Image.Image) -> Image.Image:
    """True alpha from a flat #FF00FF backdrop: distance key + despill + erode."""
    rgb = np.asarray(src.convert("RGB")).astype(np.float32)
    key = np.array([255.0, 0.0, 255.0], dtype=np.float32)
    dist = np.sqrt(((rgb - key) ** 2).sum(axis=2))
    alpha = np.clip((dist - 36.0) / (150.0 - 36.0), 0.0, 1.0)
    # Despill: magenta spill inflates R and B far above G on edge pixels.
    g = rgb[:, :, 1]
    cap = np.maximum(g * 1.18, 24.0)
    rgb[:, :, 0] = np.minimum(rgb[:, :, 0], np.where(alpha < 0.999, cap, rgb[:, :, 0]))
    rgb[:, :, 2] = np.minimum(rgb[:, :, 2], np.where(alpha < 0.999, cap, rgb[:, :, 2]))
    rgba = np.dstack([rgb, alpha * 255.0]).astype(np.uint8)
    img = Image.fromarray(rgba, "RGBA")
    # Erode alpha by 1px to cut any remaining contaminated fringe pixel.
    a = img.getchannel("A").filter(ImageFilter.MinFilter(3))
    img.putalpha(a)
    bbox = img.getbbox()
    assert bbox is not None, "emblem keyed out to nothing"
    pad = 8
    bbox = (max(0, bbox[0] - pad), max(0, bbox[1] - pad),
            min(img.width, bbox[2] + pad), min(img.height, bbox[3] + pad))
    img = img.crop(bbox)
    img.thumbnail((320, 320), Image.LANCZOS)
    return img


def emblem() -> None:
    src = Image.open(SRC / "emblem-source.png")
    img = key_out_magenta(src)
    dest = OUT / "textures" / "emblem.png"
    dest.parent.mkdir(parents=True, exist_ok=True)
    img.save(dest, "PNG", optimize=True)
    a = np.asarray(img.getchannel("A"))
    corners = [int(a[0, 0]), int(a[0, -1]), int(a[-1, 0]), int(a[-1, -1])]
    semi = int(((a > 8) & (a < 247)).sum())
    print(f"{dest}: {img.size[0]}x{img.size[1]} png rgba, corner alpha {corners}, "
          f"edge pixels {semi}, {dest.stat().st_size/1024:.0f} KB")
    assert corners == [0, 0, 0, 0], "emblem corners must be transparent"

    # Proof: emblem over the HUD steel colour and a checkerboard, so any
    # magenta halo or fake transparency reads immediately.
    proof = Image.new("RGB", (img.width * 2 + 24, img.height + 16), (18, 22, 27))
    proof.paste(img, (8, 8), img)
    check = Image.new("RGB", img.size, (128, 128, 128))
    carray = np.asarray(check).copy()
    tile = 16
    yy, xx = np.mgrid[0:img.height, 0:img.width]
    mask = (((xx // tile) + (yy // tile)) % 2).astype(bool)
    carray[mask] = (70, 70, 70)
    check = Image.fromarray(carray)
    check.paste(img, (0, 0), img)
    proof.paste(check, (8 + img.width + 8, 8))
    proof.save("/tmp/gf-emblem-proof.png")
    print("proof: /tmp/gf-emblem-proof.png")


def proof_tiles() -> None:
    tiles = {}
    for name in ("gunmetal", "olive", "parchment"):
        tiles[name] = Image.open(OUT / "textures" / f"{name}.webp").convert("RGB")
    sheet = Image.new("RGB", (512, 512))
    for i, name in enumerate(("gunmetal", "olive", "parchment")):
        t = tiles[name].resize((256, 256))
        sheet.paste(t, ((i % 2) * 256, (i // 2) * 256))
    # Fourth cell: 2x2 tiling of gunmetal at panel scale to expose any seam.
    g = tiles["gunmetal"].resize((128, 128))
    cell = Image.new("RGB", (256, 256))
    for y in (0, 128):
        for x in (0, 128):
            cell.paste(g, (x, y))
    sheet.paste(cell, (256, 256))
    sheet.save("/tmp/gf-texture-proof.png")
    print("proof: /tmp/gf-texture-proof.png")


if __name__ == "__main__":
    def desaturate(a: np.ndarray, keep: float) -> np.ndarray:
        lum = a.mean(axis=2, keepdims=True)
        return lum + (a - lum) * keep

    texture("gunmetal", lambda a: np.clip((a / 255.0) ** 0.82 * 255.0, 0, 255))
    texture("olive", lambda a: desaturate(a, 0.8))
    texture("parchment", lambda a: desaturate(a, 0.75) * 0.46)  # dark aged ground
    emblem()
    proof_tiles()
