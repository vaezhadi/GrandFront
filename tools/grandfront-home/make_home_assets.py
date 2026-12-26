#!/usr/bin/env python3
"""Build the GrandFront home-stage assets from the supplied artwork.

Inputs (in ./source/, the user-supplied originals):
  - template JPEG:  the full home mockup (war-room scene with the logo plate
    and the two menu plates baked in). Shipped as the stage background; the
    live plates are overlaid exactly on the baked ones.
  - plates PNG:     SINGLE PLAYER / MULTIPLAYER plate pair on transparent.
  - multiplayer PNG: MULTIPLAYER plate with the brass COMING SOON tag; only
    the tag is used, cut out by warm-colour segmentation (the tag face,
    border and stencil letters are brass/olive where the plate is neutral
    steel), so the two menu plates stay a matched pair.

Outputs (resources/images/grandfront/home/):
  stage.webp         template scene, WebP q88
  single-player.webp left plate of the pair, cropped to its alpha bbox
  multiplayer.webp   right plate of the pair, cropped to its alpha bbox
  coming-soon.webp   the brass tag, transparent background, lossless WebP

All supplied PNGs carry a faint alpha haze (values <= 10) across the whole
canvas, so alpha is thresholded at 24 and re-feathered before cropping.

Geometry is recorded in manifest.json: where the baked plates sit in the
template (measured from the JPEG) and the percentages PlayPage/grandfront.css
derive from them.
"""

import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage
from scipy.spatial import ConvexHull

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
OUT = REPO / "resources/images/grandfront/home"
SRC = HERE / "source"

TEMPLATE_NAME = "Gemini_Generated_Image_31099b118d5163fa.jpeg"
PLATES_NAME = "Gemini_Generated_Image_ea705e02de764131.png"
TAG_NAME = "Gemini_Generated_Image_968938b8137d4315.png"

ALPHA_FLOOR = 24  # supplied PNGs haze the whole canvas at alpha <= 10


def cleaned_alpha(rgba: Image.Image) -> np.ndarray:
    """Alpha with the haze floor removed and edges feathered ~1px."""
    a = np.asarray(rgba.getchannel("A")).astype(np.float32)
    a = np.clip((a - ALPHA_FLOOR) * 255.0 / (255 - ALPHA_FLOOR), 0, 255)
    img = Image.fromarray(a.astype(np.uint8), "L").filter(
        ImageFilter.GaussianBlur(0.7)
    )
    return np.asarray(img).astype(np.float32)


def crop_to_alpha(rgba: Image.Image, alpha: np.ndarray, pad: int) -> Image.Image:
    out = rgba.copy()
    out.putalpha(Image.fromarray(alpha.astype(np.uint8), "L"))
    ys, xs = np.where(alpha > 8)
    x0 = max(0, int(xs.min()) - pad)
    x1 = min(rgba.width, int(xs.max()) + 1 + pad)
    y0 = max(0, int(ys.min()) - pad)
    y1 = min(rgba.height, int(ys.max()) + 1 + pad)
    return out.crop((x0, y0, x1, y1))


def largest_component(mask: np.ndarray) -> np.ndarray:
    lab, n = ndimage.label(mask)
    if n == 0:
        raise SystemExit("segmentation found no component")
    sizes = ndimage.sum(mask, lab, range(1, n + 1))
    return lab == int(np.argmax(sizes)) + 1


def extract_tag(rgba: Image.Image) -> tuple[Image.Image, dict]:
    """Cut the brass COMING SOON tag out of the multiplayer artwork."""
    arr = np.asarray(rgba.convert("RGB")).astype(int)
    alpha0 = np.asarray(rgba.getchannel("A"))
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    # Brass/olive tag vs neutral steel plate vs black backdrop: only the tag
    # is strongly warm (R >> B). Restricted to the tag's corner of the canvas.
    warm = (r - b > 26) & (r > 45) & (alpha0 > ALPHA_FLOOR)
    zone = np.zeros_like(warm)
    zone[:470, 600:] = warm[:470, 600:]
    mask = largest_component(zone)
    print(f"tag warm-mask component: {int(mask.sum())} px")
    if not 5_000 < int(mask.sum()) < 40_000:
        raise SystemExit(f"tag component size implausible: {mask.sum()}")
    # Only the bright brass (border + stencil letters) passes the warm test;
    # the dark olive face is barely warm. The tag is a rotated rectangle, so
    # its silhouette is the convex hull of those warm pixels (the border sits
    # on the tag's edge, so the hull lands on the true outline). Rasterize,
    # then keep only where the source is opaque-ish so the hull cannot invent
    # pixels over the backdrop past the tag's corners.
    ys, xs = np.where(mask)
    hull = ConvexHull(np.column_stack([xs, ys]))
    poly_img = Image.new("L", rgba.size, 0)
    ImageDraw.Draw(poly_img).polygon(
        [(float(xs[i]), float(ys[i])) for i in hull.vertices], fill=255
    )
    mask = (np.asarray(poly_img) > 0) & ndimage.binary_dilation(
        alpha0 > ALPHA_FLOOR, iterations=3
    )
    mask = ndimage.binary_fill_holes(mask)
    print(f"tag hull mask: {int(mask.sum())} px")
    if not 30_000 < int(mask.sum()) < 90_000:
        raise SystemExit(f"tag hull size implausible: {mask.sum()}")
    # The tag's dark outline against the steel falls below the warm
    # threshold; dilate a little so the silhouette includes it, then feather.
    mask = ndimage.binary_dilation(mask, iterations=2)
    soft = (
        np.asarray(
            Image.fromarray((mask * 255).astype(np.uint8), "L").filter(
                ImageFilter.GaussianBlur(1.0)
            )
        ).astype(np.float32)
        / 255.0
    )
    alpha = soft * cleaned_alpha(rgba)
    tag = crop_to_alpha(rgba, alpha, pad=6)
    ys, xs = np.where(mask)
    info = {
        "source_bbox_px": [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())],
        "output_px": [tag.width, tag.height],
    }
    return tag, info


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="verify only, write nothing")
    args = ap.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    manifest: dict = {"sources": [TEMPLATE_NAME, PLATES_NAME, TAG_NAME], "outputs": {}}

    # --- stage background -------------------------------------------------
    stage = Image.open(SRC / TEMPLATE_NAME).convert("RGB")
    manifest["template_px"] = [stage.width, stage.height]
    if not args.check:
        stage.save(OUT / "stage.webp", quality=88, method=6)
    manifest["outputs"]["stage.webp"] = {"px": [stage.width, stage.height]}

    # --- the plate pair ----------------------------------------------------
    plates = Image.open(SRC / PLATES_NAME).convert("RGBA")
    mid = plates.width // 2
    plate_info = {}
    for name, half_box in [
        ("single-player.webp", (0, 0, mid, plates.height)),
        ("multiplayer.webp", (mid, 0, plates.width, plates.height)),
    ]:
        half = plates.crop(half_box)
        cropped = crop_to_alpha(half, cleaned_alpha(half), pad=3)
        plate_info[name] = [cropped.width, cropped.height]
        if not args.check:
            cropped.save(OUT / name, quality=92, method=6)
        manifest["outputs"][name] = {"px": [cropped.width, cropped.height]}
    print("plates:", plate_info)

    # --- the COMING SOON tag ------------------------------------------------
    tag_src = Image.open(SRC / TAG_NAME).convert("RGBA")
    tag, tag_info = extract_tag(tag_src)
    if not args.check:
        tag.save(OUT / "coming-soon.webp", lossless=True, method=6)
    manifest["outputs"]["coming-soon.webp"] = tag_info
    print("tag:", tag_info)

    # --- template geometry (measured from the JPEG; see manifest) -----------
    # Baked plate bounding boxes in the 1344x756 template, from frame-edge
    # row/column profiles and crop verification. The live plates are sized
    # ~3px larger per side so no baked edge can peek out from under them.
    tw, th = stage.width, stage.height
    sp = (410, 654, 660, 727)  # x0, y0, x1, y1
    mp = (681, 654, 931, 727)
    expand_x, expand_y = 3, 2

    def pct_box(box):
        x0, y0, x1, y1 = box
        x0 -= expand_x
        x1 += expand_x
        y0 -= expand_y
        y1 += expand_y
        return {
            "left_pct": round(x0 / tw * 100, 3),
            "top_pct": round(y0 / th * 100, 3),
            "width_pct": round((x1 - x0) / tw * 100, 3),
            "height_pct": round((y1 - y0) / th * 100, 3),
        }

    manifest["template_geometry_px"] = {"single_player": sp, "multiplayer": mp}
    manifest["css_pct"] = {
        "single_player": pct_box(sp),
        "multiplayer": pct_box(mp),
    }
    # Tag placement inside the multiplayer wrapper, from its template bbox
    # (x 828-964, y 636-699) relative to the expanded multiplayer box.
    mx0, my0 = mp[0] - expand_x, mp[1] - expand_y
    mw, mh = (mp[2] - mp[0]) + 2 * expand_x, (mp[3] - mp[1]) + 2 * expand_y
    manifest["css_pct"]["coming_soon_in_multiplayer"] = {
        "left_pct": round((828 - mx0) / mw * 100, 2),
        "top_pct": round((636 - my0) / mh * 100, 2),
        "width_pct": round((964 - 828) / mw * 100, 2),
    }
    print(json.dumps(manifest["css_pct"], indent=2))

    if not args.check:
        (HERE / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
        print(f"wrote {OUT} and {HERE / 'manifest.json'}")


if __name__ == "__main__":
    main()
