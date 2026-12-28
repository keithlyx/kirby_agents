#!/usr/bin/env python3
"""Automated visual & structural QA verifier for Waddle Dee Town (Kirby Agents) pixel art.

Checks:
  1. All 39 canonical Kirby cast directories exist (and no stale non-canonical folders remain)
     with portrait.png (128x128 RGBA) & sheet.png (936x128 RGBA).
  2. All 18 outdoor Waddle Dee Town / Green Greens assets exist in `public/assets/town/`
     in RGBA mode with exact expected pixel dimensions (including sky_hills_backdrop.png
     at 1280x184) and non-zero opaque pixels.
  3. Clean transparent background on every cast portrait & sheet:
     - All 4 corners transparent (alpha == 0).
     - Opaque pixel ratio strictly within [0.15, 0.85].
  4. All 9 frames in every sheet.png are non-empty, feet align near bottom anchor
     (logical y in 27..31) on standing/walking frames, and animation poses differ:
     - sit_work_a != sit_work_b
     - walk_side_a != walk_side_b
     - celebrate_hop != idle_front
     - deliver_carry != idle_front
     - rest_sleep != idle_front
     - fail_slump != idle_front
  5. Perceptual uniqueness across all 30 primary worker portraits (slots 01-30)
     downsampled to 16x16 RGBA — every pair must exceed a strict mean RGBA distance
     threshold so no two characters collide visually.
"""
from __future__ import annotations

import os
import sys
from typing import Dict, List, Tuple
from PIL import Image

from pixel_art import CAST_DIR, SCALE, TOWN_DIR
from cast_specs import CAST_SPECS, FRAME_NAMES

EXPECTED_PORTRAIT_SIZE = (128, 128)
EXPECTED_SHEET_SIZE = (936, 128)
FRAME_W_PX = 104
FRAME_H_PX = 128

EXPECTED_TOWN_ASSETS: Dict[str, Tuple[int, int]] = {
    "sky_hills_backdrop.png": (1280, 184),
    "grass_tile.png": (128, 128),
    "plaza_tile.png": (128, 128),
    "stall_pink.png": (224, 152),
    "stall_mint.png": (224, 152),
    "stump_stool.png": (96, 112),
    "kirby_pavilion.png": (352, 184),
    "kirby_cushion.png": (120, 144),
    "star_pad.png": (152, 104),
    "cafe_cart.png": (256, 184),
    "picnic_plaza.png": (384, 224),
    "picnic_blanket.png": (112, 72),
    "whispy_tree.png": (176, 248),
    "star_lantern_post.png": (96, 176),
    "town_signpost.png": (112, 136),
    "flower_bush.png": (96, 112),
    "star_barrel.png": (80, 96),
    "festive_banner.png": (320, 88),
}


def opaque_ratio(img: Image.Image) -> float:
    alpha = img.getchannel("A")
    data = alpha.tobytes()
    opaque = sum(1 for a in data if a > 0)
    return opaque / len(data)


def corners_transparent(img: Image.Image) -> bool:
    w, h = img.size
    px = img.load()
    return all(px[x, y][3] == 0 for x, y in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)))


def frame_bytes_diff(f1: Image.Image, f2: Image.Image) -> int:
    b1, b2 = f1.tobytes(), f2.tobytes()
    diff_px = 0
    for i in range(0, len(b1), 4):
        if b1[i : i + 4] != b2[i : i + 4]:
            diff_px += 1
    return diff_px


def bottom_opaque_logical_y(frame: Image.Image) -> int:
    alpha = frame.getchannel("A")
    bbox = alpha.getbbox()
    if not bbox:
        return -1
    return (bbox[3] - 1) // SCALE


def rgba_distance_16x16(img_a: Image.Image, img_b: Image.Image) -> float:
    """Mean per-pixel RGBA L1 distance (normalized to 0..255 per channel) on 16x16 thumbnails."""
    ba = img_a.tobytes()
    bb = img_b.tobytes()
    total = 0
    for x, y in zip(ba, bb):
        total += abs(x - y)
    return total / len(ba)


def main() -> int:
    errors: List[str] = []
    primary_thumbs: Dict[str, Image.Image] = {}
    all_thumbs: Dict[str, Image.Image] = {}

    # 0. Check no stale cast directories exist
    expected_cast_ids = {s.id for s in CAST_SPECS}
    if os.path.isdir(CAST_DIR):
        actual_cast_dirs = {
            e for e in os.listdir(CAST_DIR) if os.path.isdir(os.path.join(CAST_DIR, e))
        }
        stale = sorted(actual_cast_dirs - expected_cast_ids)
        if stale:
            errors.append(f"[cast] found stale non-canonical directories: {', '.join(stale)}")
    else:
        errors.append(f"[cast] directory missing: {CAST_DIR}")

    # 1. Verify all 39 canonical Kirby cast sprites
    for spec in CAST_SPECS:
        cdir = os.path.join(CAST_DIR, spec.id)
        p_path = os.path.join(cdir, "portrait.png")
        s_path = os.path.join(cdir, "sheet.png")

        if not os.path.isfile(p_path):
            errors.append(f"[{spec.id}] missing portrait.png")
            continue
        if not os.path.isfile(s_path):
            errors.append(f"[{spec.id}] missing sheet.png")
            continue

        p_img = Image.open(p_path)
        if p_img.mode != "RGBA":
            errors.append(f"[{spec.id}] portrait.png mode={p_img.mode}, expected RGBA")
        if p_img.size != EXPECTED_PORTRAIT_SIZE:
            errors.append(f"[{spec.id}] portrait.png size={p_img.size}, expected {EXPECTED_PORTRAIT_SIZE}")
        if not corners_transparent(p_img):
            errors.append(f"[{spec.id}] portrait.png corners are not all transparent")
        pr = opaque_ratio(p_img)
        if not (0.15 <= pr <= 0.85):
            errors.append(f"[{spec.id}] portrait.png opaque ratio={pr:.3f} outside [0.15, 0.85]")

        thumb = p_img.resize((16, 16), Image.Resampling.BILINEAR)
        all_thumbs[spec.id] = thumb
        if 1 <= spec.slot <= 30:
            primary_thumbs[spec.id] = thumb

        s_img = Image.open(s_path)
        if s_img.mode != "RGBA":
            errors.append(f"[{spec.id}] sheet.png mode={s_img.mode}, expected RGBA")
        if s_img.size != EXPECTED_SHEET_SIZE:
            errors.append(f"[{spec.id}] sheet.png size={s_img.size}, expected {EXPECTED_SHEET_SIZE}")
        if not corners_transparent(s_img):
            errors.append(f"[{spec.id}] sheet.png corners are not all transparent")
        sr = opaque_ratio(s_img)
        if not (0.15 <= sr <= 0.85):
            errors.append(f"[{spec.id}] sheet.png opaque ratio={sr:.3f} outside [0.15, 0.85]")

        # Slice all 9 frames
        frames: List[Image.Image] = []
        for idx, fname in enumerate(FRAME_NAMES):
            crop = s_img.crop((idx * FRAME_W_PX, 0, (idx + 1) * FRAME_W_PX, FRAME_H_PX))
            frames.append(crop)
            fr = opaque_ratio(crop)
            if fr < 0.12:
                errors.append(f"[{spec.id}] frame {idx} ({fname}) looks empty (opaque={fr:.3f})")
            if fname in ("idle_front", "walk_side_a", "walk_side_b", "deliver_carry"):
                by = bottom_opaque_logical_y(crop)
                if not (27 <= by <= 31):
                    errors.append(f"[{spec.id}] frame {idx} ({fname}) foot anchor y={by} outside [27..31]")

        # Verify distinct animation poses
        required_pairs = [
            (1, 2, "sit_work_a vs sit_work_b"),
            (3, 4, "walk_side_a vs walk_side_b"),
            (0, 6, "idle_front vs celebrate_hop"),
            (0, 5, "idle_front vs deliver_carry"),
            (0, 7, "idle_front vs rest_sleep"),
            (0, 8, "idle_front vs fail_slump"),
        ]
        for a, b, label in required_pairs:
            diff = frame_bytes_diff(frames[a], frames[b])
            if diff < 32:
                errors.append(f"[{spec.id}] pose diff too small for {label}: {diff} px")

    # 2. Verify all 18 outdoor Waddle Dee Town assets
    for fname, expected_size in EXPECTED_TOWN_ASSETS.items():
        t_path = os.path.join(TOWN_DIR, fname)
        if not os.path.isfile(t_path):
            errors.append(f"[town] missing {fname}")
            continue
        t_img = Image.open(t_path)
        if t_img.mode != "RGBA":
            errors.append(f"[town/{fname}] mode={t_img.mode}, expected RGBA")
        if t_img.size != expected_size:
            errors.append(f"[town/{fname}] size={t_img.size}, expected {expected_size}")
        tr = opaque_ratio(t_img)
        if tr <= 0.05:
            errors.append(f"[town/{fname}] nearly empty (opaque ratio={tr:.3f})")

    # 3. Perceptual uniqueness check across all 30 primary worker portraits (01-30)
    min_pair_dist = float("inf")
    min_pair = ("", "")
    ids_30 = [s.id for s in CAST_SPECS if 1 <= s.slot <= 30]
    for i in range(len(ids_30)):
        for j in range(i + 1, len(ids_30)):
            a, b = ids_30[i], ids_30[j]
            if a in primary_thumbs and b in primary_thumbs:
                d = rgba_distance_16x16(primary_thumbs[a], primary_thumbs[b])
                if d < min_pair_dist:
                    min_pair_dist = d
                    min_pair = (a, b)
                if d < 12.0:
                    errors.append(f"[uniqueness] portraits {a} and {b} too similar (16x16 L1={d:.2f} < 12.0)")

    # Also check all 39 portraits have no accidental duplicates
    min_all_dist = float("inf")
    min_all_pair = ("", "")
    all_ids = [s.id for s in CAST_SPECS]
    for i in range(len(all_ids)):
        for j in range(i + 1, len(all_ids)):
            a, b = all_ids[i], all_ids[j]
            if a in all_thumbs and b in all_thumbs:
                d = rgba_distance_16x16(all_thumbs[a], all_thumbs[b])
                if d < min_all_dist:
                    min_all_dist = d
                    min_all_pair = (a, b)
                if d < 8.0:
                    errors.append(f"[uniqueness-all] portraits {a} and {b} too similar (16x16 L1={d:.2f} < 8.0)")

    if errors:
        print(f"FAIL: {len(errors)} sprite QA issue(s) found:")
        for e in errors:
            print(f"  - {e}")
        return 1

    print(f"PASS: Verified {len(CAST_SPECS)} canonical Kirby cast sprites (portraits 128x128 + 9-frame sheets 936x128) & {len(EXPECTED_TOWN_ASSETS)} outdoor town assets.")
    print(f"  Closest primary worker pair (01-30): {min_pair[0]} vs {min_pair[1]} (16x16 RGBA L1 = {min_pair_dist:.2f})")
    print(f"  Closest overall pair (00-38):        {min_all_pair[0]} vs {min_all_pair[1]} (16x16 RGBA L1 = {min_all_dist:.2f})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
