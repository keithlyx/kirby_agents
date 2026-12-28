#!/usr/bin/env python3
"""Procedural sprite-sheet & portrait generator for all 39 canonical Kirby cast members.

Outputs for each cast ID into `public/assets/cast/<id>/`:
  - portrait.png : 32x32 logical -> 128x128 RGBA PNG (4x NEAREST, transparent bg)
  - sheet.png    : 9 horizontal frames of 26x32 logical -> 936x128 RGBA PNG (4x NEAREST)
                   [idle_front, sit_work_a, sit_work_b, walk_side_a, walk_side_b,
                    deliver_carry, celebrate_hop, rest_sleep, fail_slump]

Also optionally generates a contact sheet when run with `--contact-sheet <path>`.
"""
from __future__ import annotations

import argparse
import os
import shutil
from dataclasses import dataclass
from typing import Tuple
from PIL import Image, ImageDraw

from pixel_art import (
    CAST_DIR,
    OUTLINE,
    SCALE,
    Grid,
    autoline,
    draw_mini_star,
    shade,
    tint,
)
from cast_specs import CAST_SPECS, FRAME_NAMES, CastSpec

FRAME_W, FRAME_H = 26, 32
PORTRAIT_W, PORTRAIT_H = 32, 32

WHITE = (255, 255, 255)
CREAM_PAPER = (255, 248, 232)
CREAM_PAPER_SH = (222, 204, 168)
GOLD = (255, 214, 78)
GOLD_HI = (255, 246, 188)
GOLD_SH = (208, 148, 30)
SWEAT = (92, 200, 255)
SWEAT_HI = (220, 248, 255)
RIBBON_RED = (232, 74, 96)


@dataclass(frozen=True)
class PoseCtx:
    frame_idx: int
    name: str
    dy: int
    arm_mode: str    # idle, work_a, work_b, walk_a, walk_b, carry, cheer, sleep, slump
    foot_mode: str   # stand, sit, walk_a, walk_b, hop, sleep, slump
    mood: str        # idle, work, carry, happy, sleep, dizzy
    side: bool


POSES: Tuple[PoseCtx, ...] = (
    PoseCtx(0, "idle_front",     0, "idle",   "stand",  "idle",  False),
    PoseCtx(1, "sit_work_a",     0, "work_a", "sit",    "work",  False),
    PoseCtx(2, "sit_work_b",     1, "work_b", "sit",    "work",  False),
    PoseCtx(3, "walk_side_a",   -1, "walk_a", "walk_a", "idle",  True),
    PoseCtx(4, "walk_side_b",    0, "walk_b", "walk_b", "idle",  True),
    PoseCtx(5, "deliver_carry",  0, "carry",  "stand",  "carry", False),
    PoseCtx(6, "celebrate_hop", -3, "cheer",  "hop",    "happy", False),
    PoseCtx(7, "rest_sleep",     1, "sleep",  "sleep",  "sleep", False),
    PoseCtx(8, "fail_slump",     2, "slump",  "slump",  "dizzy", False),
)


# ---------------------------------------------------------------------------
# Shared facial expressions, props, and badges
# ---------------------------------------------------------------------------
def draw_eye_single(
    g: Grid,
    x: int,
    y: int,
    spec: CastSpec,
    mood: str,
    tall: int = 3,
    wide: int = 2,
) -> None:
    """Draw one expressive pixel eye at top-left (x, y)."""
    if mood == "happy":
        # Cheerful '^' arc
        g.set(x, y + 1, OUTLINE)
        if wide >= 2:
            g.set(x + 1, y, OUTLINE)
            g.set(x + 2, y + 1, OUTLINE)
        else:
            g.set(x, y, OUTLINE)
            g.set(x + 1, y + 1, OUTLINE)
        return
    if mood == "sleep":
        # Peaceful 'u' arc
        g.set(x, y + 1, OUTLINE)
        g.set(x + 1, y + 2, OUTLINE)
        if wide >= 2:
            g.set(x + 2, y + 1, OUTLINE)
        return
    if mood == "dizzy":
        # Cute 'x' eye
        g.set(x, y, OUTLINE)
        g.set(x + 2, y, OUTLINE)
        g.set(x + 1, y + 1, OUTLINE)
        g.set(x, y + 2, OUTLINE)
        g.set(x + 2, y + 2, OUTLINE)
        return

    # Standard bright Kirby-style oval eye
    if spec.eye_glow:
        g.rect(x, y, x + wide - 1, y + tall - 1, spec.eye)
        g.set(x, y, spec.eye_accent)
        return

    g.rect(x, y, x + wide - 1, y + tall - 1, spec.eye)
    # Glossy white highlight at top
    g.set(x, y, WHITE)
    if tall >= 3:
        # Colored iris glow at bottom
        g.hline(x, x + wide - 1, y + tall - 1, spec.eye_accent)
        if wide >= 2:
            g.set(x, y + 1, spec.eye)
            g.set(x + 1, y, WHITE if tall >= 4 else spec.eye)


def draw_eyes(
    g: Grid,
    cx: int,
    ey: int,
    spec: CastSpec,
    mood: str,
    side: bool = False,
    spread: int = 3,
    tall: int = 3,
    wide: int = 2,
) -> None:
    if side:
        # Facing right: show near eye shifted forward
        ex = cx + 2
        draw_eye_single(g, ex, ey, spec, mood, tall=tall, wide=wide)
        # Subtle hint of far eye edge on idle
        if mood not in ("happy", "sleep", "dizzy"):
            g.vline(cx + 5, ey, ey + tall - 2, spec.eye)
    else:
        draw_eye_single(g, cx - spread, ey, spec, mood, tall=tall, wide=wide)
        draw_eye_single(g, cx + spread - wide + 1, ey, spec, mood, tall=tall, wide=wide)


def draw_cheeks(g: Grid, cx: int, cy: int, color: Tuple[int, int, int], side: bool = False, spread: int = 5) -> None:
    if side:
        g.hline(cx + 1, cx + 2, cy, color)
    else:
        g.hline(cx - spread, cx - spread + 1, cy, color)
        g.hline(cx + spread - 1, cx + spread, cy, color)


def draw_mouth(g: Grid, cx: int, my: int, mood: str, side: bool = False) -> None:
    mx = cx + 4 if side else cx
    if mood == "happy":
        g.hline(mx - 1, mx + 1, my, (214, 70, 102))
        g.set(mx, my + 1, (255, 134, 158))
    elif mood == "sleep":
        g.set(mx, my, OUTLINE)
    elif mood == "dizzy":
        g.set(mx - 1, my + 1, OUTLINE)
        g.set(mx, my, OUTLINE)
        g.set(mx + 1, my + 1, OUTLINE)
    elif mood == "work":
        g.set(mx, my, OUTLINE)
    elif mood == "carry":
        g.hline(mx - 1, mx, my, (214, 70, 102))
    else:
        # Cute small smile
        g.set(mx, my, (176, 62, 92))


def draw_sweatdrop(g: Grid, x: int, y: int) -> None:
    g.set(x, y - 1, SWEAT)
    g.rect(x - 1, y, x + 1, y + 1, SWEAT)
    g.set(x, y + 2, SWEAT)
    g.set(x, y, SWEAT_HI)


def draw_celebrate_sparkles(g: Grid) -> None:
    # Left & right crisp tiny 3x3 sparkles
    for sx, sy in ((3, 4), (22, 5)):
        g.set(sx, sy, GOLD_HI)
        g.set(sx - 1, sy, GOLD)
        g.set(sx + 1, sy, GOLD)
        g.set(sx, sy - 1, GOLD)
        g.set(sx, sy + 1, GOLD)


def draw_scroll(g: Grid, cx: int, cy: int) -> None:
    """Cream star-stamped scroll/document carried in deliver_carry."""
    # Rolled scroll top & bottom bars
    g.rect(cx - 5, cy - 3, cx + 5, cy + 3, CREAM_PAPER)
    g.hline(cx - 5, cx + 5, cy - 3, CREAM_PAPER_SH)
    g.hline(cx - 5, cx + 5, cy + 3, CREAM_PAPER_SH)
    g.vline(cx - 5, cy - 3, cy + 3, CREAM_PAPER_SH)
    g.vline(cx + 5, cy - 3, cy + 3, CREAM_PAPER_SH)
    # Rolled wooden ends
    g.vline(cx - 6, cy - 2, cy + 2, GOLD_SH)
    g.vline(cx + 6, cy - 2, cy + 2, GOLD_SH)
    # Text lines
    g.hline(cx - 3, cx + 3, cy - 1, (196, 178, 148))
    g.hline(cx - 3, cx + 2, cy + 1, (196, 178, 148))
    # Golden star wax seal in center
    g.rect(cx - 1, cy - 1, cx + 1, cy + 1, GOLD)
    g.set(cx, cy - 2, GOLD)
    g.set(cx, cy + 2, RIBBON_RED)
    g.set(cx, cy, GOLD_HI)


def draw_badge_pin(g: Grid, cx: int, cy: int, spec: CastSpec, big: bool = False) -> None:
    """Draw a distinct miniature emblem pin (for Star Puff & Spray Paint variants)."""
    badge = spec.badge
    if not badge:
        return
    c = spec.badge_color
    hi = spec.badge_hi
    sh = shade(c, 0.70)

    if badge in ("star", "silver_star"):
        draw_mini_star(g, cx, cy, c, hi)
        if big:
            g.set(cx, cy, hi)
    elif badge == "wave":
        g.ellipse(cx, cy, 2.3, 2.3, c)
        g.hline(cx - 2, cx + 2, cy + 1, sh)
        g.set(cx - 1, cy - 1, WHITE)
        g.set(cx, cy, hi)
        g.set(cx + 1, cy - 1, hi)
    elif badge == "leaf":
        g.ellipse(cx, cy, 2.5, 1.8, c)
        g.line(cx - 2, cy + 1, cx + 2, cy - 1, hi)
        g.set(cx - 2, cy + 2, sh)
    elif badge == "moon":
        g.disc(cx, cy, 2, c)
        g.set(cx + 1, cy - 1, spec.body)
        g.set(cx + 2, cy, spec.body)
        g.set(cx + 1, cy, spec.body)
        g.set(cx - 1, cy - 1, hi)
    elif badge == "heart":
        g.set(cx - 1, cy - 1, c)
        g.set(cx + 1, cy - 1, c)
        g.hline(cx - 2, cx + 2, cy, c)
        g.hline(cx - 1, cx + 1, cy + 1, c)
        g.set(cx, cy + 2, sh)
        g.set(cx - 1, cy - 1, hi)
    elif badge == "snow":
        g.hline(cx - 2, cx + 2, cy, c)
        g.vline(cx, cy - 2, cy + 2, c)
        g.set(cx - 1, cy - 1, hi)
        g.set(cx + 1, cy - 1, hi)
        g.set(cx - 1, cy + 1, hi)
        g.set(cx + 1, cy + 1, hi)
        g.set(cx, cy, WHITE)
    elif badge == "sun":
        g.disc(cx, cy, 2, c)
        g.set(cx, cy - 3, hi)
        g.set(cx, cy + 3, hi)
        g.set(cx - 3, cy, hi)
        g.set(cx + 3, cy, hi)
        g.set(cx, cy, WHITE)
    elif badge == "swirl":
        g.disc(cx, cy, 2, c)
        g.set(cx, cy, sh)
        g.set(cx + 1, cy, sh)
        g.set(cx - 1, cy - 1, WHITE)
    elif badge == "sparkle":
        g.vline(cx, cy - 2, cy + 2, c)
        g.hline(cx - 2, cx + 2, cy, c)
        g.set(cx, cy, WHITE)
        g.set(cx - 1, cy - 1, hi)
    elif badge == "citrus":
        g.disc(cx, cy, 2, c)
        g.set(cx, cy - 1, WHITE)
        g.set(cx - 1, cy, WHITE)
        g.set(cx + 1, cy + 1, hi)
    elif badge == "gem":
        g.set(cx, cy - 2, hi)
        g.hline(cx - 1, cx + 1, cy - 1, hi)
        g.hline(cx - 2, cx + 2, cy, c)
        g.hline(cx - 1, cx + 1, cy + 1, sh)
        g.set(cx, cy + 2, sh)
    elif badge == "crown":
        g.hline(cx - 2, cx + 2, cy + 1, c)
        g.hline(cx - 2, cx + 2, cy, c)
        g.set(cx - 2, cy - 1, hi)
        g.set(cx, cy - 2, hi)
        g.set(cx + 2, cy - 1, hi)
        g.set(cx, cy, WHITE)
    elif badge == "cherry":
        g.disc(cx - 1, cy + 1, 1, c)
        g.disc(cx + 2, cy + 1, 1, c)
        g.line(cx - 1, cy, cx + 1, cy - 2, sh)
        g.line(cx + 2, cy, cx + 1, cy - 2, sh)
        g.set(cx - 1, cy, hi)


# ---------------------------------------------------------------------------
# Shared round-body primitives (feet, arms, shaded sphere)
# ---------------------------------------------------------------------------
def draw_shaded_sphere(
    g: Grid,
    cx: int,
    cy: int,
    rx: float,
    ry: float,
    base: Tuple[int, int, int],
    hi: Tuple[int, int, int],
    sh: Tuple[int, int, int],
) -> None:
    """Draw a plush 3-tone shaded Dreamland sphere."""
    g.ellipse(cx, cy, rx, ry, base)
    # Soft underside crescent shadow
    for y in range(int(cy - ry) - 1, int(cy + ry) + 2):
        for x in range(int(cx - rx) - 1, int(cx + rx) + 2):
            if g.get(x, y)[3] > 0:
                nx = (x - cx) / max(1.0, rx)
                ny = (y - cy) / max(1.0, ry)
                if nx * nx + ny * ny <= 1.05:
                    if ny > 0.42 or (nx > 0.48 and ny > 0.05):
                        g.set(x, y, sh)
                    elif nx < -0.18 and ny < -0.25 and (nx + 0.32) ** 2 + (ny + 0.42) ** 2 <= 0.24:
                        g.set(x, y, hi)


def draw_oval_feet(
    g: Grid,
    cx: int,
    base_y: int,
    shoe: Tuple[int, int, int],
    shoe_sh: Tuple[int, int, int],
    pose: PoseCtx,
    spread: int = 4,
    rx: float = 3.2,
    ry: float = 1.9,
) -> None:
    """Draw cozy oval Dreamland feet anchored at y = 29..30 on standing/walking."""
    fm = pose.foot_mode
    if fm == "walk_a":
        # Back foot (darker) tucked left, front foot extended right
        g.ellipse(cx - 4, base_y - 1, rx, ry, shoe_sh)
        g.ellipse(cx + 4, base_y, rx + 0.4, ry, shoe)
        g.hline(cx + 2, cx + 6, base_y + 1, shoe_sh)
    elif fm == "walk_b":
        # Opposite stride
        g.ellipse(cx + 3, base_y - 1, rx, ry, shoe_sh)
        g.ellipse(cx - 3, base_y, rx + 0.4, ry, shoe)
        g.hline(cx - 5, cx - 1, base_y + 1, shoe_sh)
    elif fm == "hop":
        # Lifted cheerfully off ground (base_y already shifted up by -3)
        g.ellipse(cx - spread, base_y, rx, ry, shoe)
        g.ellipse(cx + spread, base_y - 1, rx, ry, shoe)
        g.hline(cx - spread - 1, cx - spread + 1, base_y + 1, shoe_sh)
    elif fm == "sit":
        # Feet tucked slightly forward
        g.ellipse(cx - spread + 1, base_y, rx, ry, shoe)
        g.ellipse(cx + spread - 1, base_y, rx, ry, shoe)
        g.hline(cx - spread, cx - spread + 2, base_y + 1, shoe_sh)
        g.hline(cx + spread - 2, cx + spread, base_y + 1, shoe_sh)
    elif fm == "sleep":
        # Relaxed splayed feet
        g.ellipse(cx - spread - 1, base_y, rx + 0.3, ry, shoe)
        g.ellipse(cx + spread + 1, base_y, rx + 0.3, ry, shoe)
        g.hline(cx - spread - 2, cx - spread, base_y + 1, shoe_sh)
        g.hline(cx + spread, cx + spread + 2, base_y + 1, shoe_sh)
    elif fm == "slump":
        # Anchored firmly on ground while body slumps over them
        g.ellipse(cx - spread - 1, 29, rx, ry, shoe)
        g.ellipse(cx + spread + 1, 29, rx, ry, shoe)
        g.hline(cx - spread - 2, cx - spread + 1, 30, shoe_sh)
        g.hline(cx + spread - 1, cx + spread + 2, 30, shoe_sh)
    else:
        # Stand
        g.ellipse(cx - spread, base_y, rx, ry, shoe)
        g.ellipse(cx + spread, base_y, rx, ry, shoe)
        g.hline(cx - spread - 2, cx - spread + 1, base_y + 1, shoe_sh)
        g.hline(cx + spread - 1, cx + spread + 2, base_y + 1, shoe_sh)


def draw_stubby_arms(
    g: Grid,
    cx: int,
    cy: int,
    color: Tuple[int, int, int],
    sh: Tuple[int, int, int],
    pose: PoseCtx,
    reach: int = 7,
) -> None:
    """Draw cute stubby arms matching all 9 animation poses."""
    am = pose.arm_mode
    if pose.side:
        # Single near arm swinging along side
        ax = cx - 2 if am == "walk_a" else cx + 1
        ay = cy + 1 if am == "walk_a" else cy + 2
        g.ellipse(ax, ay, 2.3, 2.0, color)
        g.hline(ax - 1, ax + 1, ay + 1, sh)
        return

    if am == "work_a":
        # Hands lifted up typing
        g.ellipse(cx - reach, cy - 2, 2.2, 1.9, color)
        g.ellipse(cx + reach, cy - 3, 2.2, 1.9, color)
    elif am == "work_b":
        # Hands tapping lower
        g.ellipse(cx - reach, cy + 1, 2.2, 1.9, color)
        g.ellipse(cx + reach, cy + 0, 2.2, 1.9, color)
    elif am == "cheer":
        # Both arms raised high!
        g.ellipse(cx - reach, cy - 4, 2.3, 2.2, color)
        g.ellipse(cx + reach, cy - 4, 2.3, 2.2, color)
    elif am == "carry":
        # Arms tucked inward holding scroll
        g.ellipse(cx - reach + 2, cy + 2, 2.1, 1.9, color)
        g.ellipse(cx + reach - 2, cy + 2, 2.1, 1.9, color)
    elif am == "sleep":
        # Cozy tucked low
        g.ellipse(cx - reach + 1, cy + 3, 2.0, 1.7, sh)
        g.ellipse(cx + reach - 1, cy + 3, 2.0, 1.7, sh)
    elif am == "slump":
        # Droopy low arms
        g.ellipse(cx - reach, cy + 4, 2.2, 1.7, sh)
        g.ellipse(cx + reach, cy + 4, 2.2, 1.7, sh)
    else:
        # Idle friendly posture
        g.ellipse(cx - reach, cy + 0, 2.2, 2.0, color)
        g.ellipse(cx + reach, cy + 0, 2.2, 2.0, color)
        g.set(cx - reach, cy + 1, sh)
        g.set(cx + reach, cy + 1, sh)


# ---------------------------------------------------------------------------
# 25 Distinct Character Frame Renderers (26x32 logical grid)
# ---------------------------------------------------------------------------
def _draw_puff_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    body_cy = 20 + dy

    draw_oval_feet(g, cx, foot_y, spec.shoe, spec.shoe_sh, pose, spread=4)
    draw_stubby_arms(g, cx, body_cy, spec.body, spec.body_sh, pose, reach=8)
    draw_shaded_sphere(g, cx, body_cy, 7.2, 7.0, spec.body, spec.body_hi, spec.body_sh)

    draw_eyes(g, cx, body_cy - 2, spec, pose.mood, side=pose.side, spread=3, tall=3, wide=2)
    draw_cheeks(g, cx, body_cy + 1, spec.cheek, side=pose.side, spread=5)
    draw_mouth(g, cx, body_cy + 2, pose.mood, side=pose.side)

    # Signature pin badge perched cleanly on upper-right temple
    bx = cx + 1 if pose.side else cx + 5
    by = body_cy - 6
    draw_badge_pin(g, bx, by, spec)


def _draw_spear_scout_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    body_cy = 20 + dy

    # Mini wooden spear held diagonally behind/beside body
    if pose.side:
        g.line(cx - 8, body_cy + 3, cx + 7, body_cy - 8, spec.accent3)
        g.triangle(cx + 6, body_cy - 9, cx + 9, body_cy - 10, cx + 8, body_cy - 6, spec.extra["tip"])
    else:
        sx = cx + 9
        sy_top = max(4, body_cy - 12)
        g.vline(sx, sy_top + 4, min(29, body_cy + 8), spec.accent3)
        g.vline(sx - 1, sy_top + 5, min(28, body_cy + 7), spec.accent3_sh)
        g.triangle(sx - 1, sy_top + 4, sx + 1, sy_top + 4, sx, sy_top, spec.extra["tip"])
        g.set(sx, sy_top + 2, spec.extra["tip_sh"])

    draw_oval_feet(g, cx, foot_y, spec.shoe, spec.shoe_sh, pose, spread=4)
    draw_stubby_arms(g, cx, body_cy, spec.body, spec.body_sh, pose, reach=7)
    draw_shaded_sphere(g, cx, body_cy, 7.0, 6.8, spec.body, spec.body_hi, spec.body_sh)

    # Cream Waddle Dee face mask
    if pose.side:
        g.ellipse(cx + 3, body_cy, 3.8, 4.4, spec.accent2)
    else:
        g.ellipse(cx, body_cy + 1, 5.2, 4.3, spec.accent2)
        g.ellipse(cx - 2, body_cy - 1, 2.5, 2.3, spec.accent2)
        g.ellipse(cx + 2, body_cy - 1, 2.5, 2.3, spec.accent2)

    # Cobalt bandana wrapping forehead + fluttering tails!
    band_y = body_cy - 5
    g.rect(cx - 6, band_y, cx + 6, band_y + 2, spec.accent1)
    g.hline(cx - 5, cx + 5, band_y, spec.extra["band_hi"])
    g.hline(cx - 6, cx + 6, band_y + 2, spec.accent1_sh)
    if pose.side:
        # Trailing tails streaming left
        g.line(cx - 6, band_y + 1, cx - 10, band_y - 1, spec.accent1)
        g.line(cx - 6, band_y + 2, cx - 10, band_y + 3, spec.accent1_sh)
        g.set(cx - 11, band_y - 1, spec.accent1)
        g.set(cx - 11, band_y + 3, spec.accent1)
    else:
        # Knot & two cute tails on left side
        g.rect(cx - 9, band_y - 1, cx - 7, band_y + 1, spec.accent1)
        g.line(cx - 8, band_y, cx - 11, band_y - 2, spec.accent1)
        g.line(cx - 8, band_y + 1, cx - 11, band_y + 3, spec.accent1_sh)

    draw_eyes(g, cx, body_cy - 1, spec, pose.mood, side=pose.side, spread=3, tall=3, wide=2)
    draw_cheeks(g, cx, body_cy + 2, spec.cheek, side=pose.side, spread=4)


def _draw_masked_blade_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    body_cy = 20 + dy

    # Flowing violet cape behind body
    if pose.side:
        g.triangle(cx - 2, body_cy - 6, cx - 10, body_cy + 6, cx + 2, body_cy + 6, spec.accent2)
        g.line(cx - 3, body_cy - 5, cx - 10, body_cy + 6, spec.accent2_sh)
    else:
        g.triangle(cx - 8, body_cy - 4, cx - 10, body_cy + 7, cx + 10, body_cy + 7, spec.accent2)
        g.triangle(cx + 8, body_cy - 4, cx - 10, body_cy + 7, cx + 10, body_cy + 7, spec.accent2)
        g.hline(cx - 9, cx + 9, body_cy + 7, spec.accent2_sh)

    draw_oval_feet(g, cx, foot_y, spec.shoe, spec.shoe_sh, pose, spread=4)
    # Metallic pauldrons on shoulders
    if not pose.side:
        g.ellipse(cx - 7, body_cy - 1, 2.5, 2.2, spec.extra["pauldron"])
        g.ellipse(cx + 7, body_cy - 1, 2.5, 2.2, spec.extra["pauldron"])
        g.hline(cx - 8, cx - 6, body_cy - 2, spec.accent3)
        g.hline(cx + 6, cx + 8, body_cy - 2, spec.accent3)
    draw_stubby_arms(g, cx, body_cy + 1, spec.body, spec.body_sh, pose, reach=8)

    # Deep navy sphere body
    draw_shaded_sphere(g, cx, body_cy, 6.8, 6.8, spec.body, spec.body_hi, spec.body_sh)

    # Iconic silver curved knight mask with T-slit visor
    if pose.side:
        g.ellipse(cx + 3, body_cy - 1, 3.8, 5.2, spec.accent1)
        g.vline(cx + 6, body_cy - 4, body_cy + 2, spec.accent1_sh)
        # Dark visor slit + glowing yellow eye
        g.rect(cx + 2, body_cy - 2, cx + 6, body_cy, spec.extra["visor_bg"])
        draw_eye_single(g, cx + 3, body_cy - 2, spec, pose.mood, tall=2, wide=2)
    else:
        g.ellipse(cx, body_cy - 1, 5.6, 5.4, spec.accent1)
        g.hline(cx - 4, cx + 4, body_cy - 5, WHITE)
        g.hline(cx - 4, cx + 4, body_cy + 4, spec.accent1_sh)
        # Dark T-visor cutout
        g.rect(cx - 4, body_cy - 2, cx + 4, body_cy, spec.extra["visor_bg"])
        g.rect(cx - 1, body_cy - 1, cx + 1, body_cy + 3, spec.extra["visor_bg"])
        # Glowing yellow eyes inside visor
        if pose.mood in ("happy", "sleep", "dizzy"):
            draw_eyes(g, cx, body_cy - 2, spec, pose.mood, side=False, spread=3, tall=2, wide=2)
        else:
            g.rect(cx - 3, body_cy - 2, cx - 2, body_cy - 1, spec.eye)
            g.rect(cx + 2, body_cy - 2, cx + 3, body_cy - 1, spec.eye)
            g.set(cx - 3, body_cy - 2, spec.eye_accent)
            g.set(cx + 2, body_cy - 2, spec.eye_accent)


def _draw_hammer_king_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    torso_y = 22 + dy
    head_y = 14 + dy

    draw_oval_feet(g, cx, foot_y, spec.shoe, spec.shoe_sh, pose, spread=4, rx=3.3, ry=1.8)

    # Plump crimson royal coat + white fur trim + yellow belly
    g.ellipse(cx, torso_y, 7.6, 6.2, spec.accent1)
    g.hline(cx - 7, cx + 7, torso_y + 5, spec.accent2)  # white fur hem
    if not pose.side:
        g.ellipse(cx, torso_y + 1, 4.0, 4.4, spec.extra["belly"])
        # Vertical white fur trim framing coat opening
        g.vline(cx - 4, torso_y - 3, torso_y + 5, spec.accent2)
        g.vline(cx + 4, torso_y - 3, torso_y + 5, spec.accent2)
        # Red & gold patterned royal sash
        g.rect(cx - 4, torso_y + 2, cx + 4, torso_y + 4, spec.accent3)
        g.set(cx - 2, torso_y + 3, spec.accent1)
        g.set(cx, torso_y + 3, spec.accent1)
        g.set(cx + 2, torso_y + 3, spec.accent1)
    else:
        g.rect(cx + 3, torso_y - 2, cx + 6, torso_y + 4, spec.extra["belly"])
        g.vline(cx + 2, torso_y - 3, torso_y + 5, spec.accent2)

    draw_stubby_arms(g, cx, torso_y - 1, spec.accent1, spec.accent1_sh, pose, reach=8)

    # White fluffy collar
    g.hline(cx - 5, cx + 5, head_y + 4, spec.accent2)

    # Regal blue penguin head
    draw_shaded_sphere(g, cx, head_y, 5.4, 4.8, spec.body, spec.body_hi, spec.body_sh)

    # Iconic crimson pom-pom crown cap (top at y >= 4 in idle!)
    cap_y = head_y - 5
    g.ellipse(cx, cap_y, 5.2, 2.8, spec.accent1)
    g.hline(cx - 5, cx + 5, cap_y + 1, spec.accent3)  # gold crown band
    g.hline(cx - 4, cx + 4, cap_y + 2, spec.accent2)  # white fur brim
    g.disc(cx, cap_y - 3, 2, spec.extra["pom"])       # white fluffy pom-pom

    # Eyes & golden penguin beak
    draw_eyes(g, cx, head_y - 2, spec, pose.mood, side=pose.side, spread=3, tall=2, wide=2)
    if pose.side:
        g.triangle(cx + 4, head_y, cx + 9, head_y + 1, cx + 4, head_y + 3, spec.accent3)
        g.hline(cx + 5, cx + 8, head_y + 2, spec.accent3_sh)
    else:
        g.ellipse(cx, head_y + 2, 3.2, 1.8, spec.accent3)
        g.hline(cx - 2, cx + 2, head_y + 3, spec.accent3_sh)


def _draw_meadow_helper_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    body_cy = 20 + dy

    draw_oval_feet(g, cx, foot_y, spec.shoe, spec.shoe_sh, pose, spread=4)
    draw_stubby_arms(g, cx, body_cy, spec.body, spec.body_sh, pose, reach=7)
    draw_shaded_sphere(g, cx, body_cy, 7.1, 6.9, spec.body, spec.body_hi, spec.body_sh)

    # Cream heart-shaped Waddle Dee face mask
    if pose.side:
        g.ellipse(cx + 3, body_cy, 3.8, 4.5, spec.accent1)
    else:
        g.ellipse(cx, body_cy + 1, 5.4, 4.4, spec.accent1)
        g.ellipse(cx - 2, body_cy - 1, 2.6, 2.5, spec.accent1)
        g.ellipse(cx + 2, body_cy - 1, 2.6, 2.5, spec.accent1)

    # Cheerful little Dreamland meadow sprout leaf on crown (unique silhouette!)
    top_y = body_cy - 8
    g.vline(cx, top_y - 1, top_y + 1, spec.accent2_sh)
    g.ellipse(cx - 2, top_y - 2, 2.2, 1.3, spec.accent2)
    g.ellipse(cx + 2, top_y - 2, 2.2, 1.3, spec.accent2)
    g.set(cx - 2, top_y - 3, tint(spec.accent2, 0.4))

    draw_eyes(g, cx, body_cy - 2, spec, pose.mood, side=pose.side, spread=3, tall=3, wide=2)
    draw_cheeks(g, cx, body_cy + 2, spec.cheek, side=pose.side, spread=4)


def _draw_cape_mystic_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    hem_y = 28 + (dy if pose.foot_mode == "hop" else 0)
    head_y = 14 + dy

    # Flowing wizard cloak body reaching clean bottom anchor y=28..29
    if pose.side:
        g.triangle(cx, head_y + 2, cx - 7, hem_y + 1, cx + 6, hem_y + 1, spec.body)
        g.hline(cx - 6, cx + 5, hem_y, spec.accent1)  # gold hem trim
    else:
        g.triangle(cx, head_y + 1, cx - 8, hem_y + 1, cx + 8, hem_y + 1, spec.body)
        g.triangle(cx, head_y + 3, cx - 5, hem_y, cx + 5, hem_y, spec.extra["inner_cape"])
        g.hline(cx - 8, cx + 8, hem_y, spec.accent1)  # gold robe hem
        g.hline(cx - 7, cx + 7, hem_y + 1, spec.body_sh)

    # Striped yellow-and-red scarf around collar
    sy = head_y + 5
    g.rect(cx - 6, sy, cx + 6, sy + 2, spec.accent1)
    for x in range(cx - 5, cx + 6, 3):
        g.vline(x, sy, sy + 2, spec.accent2)

    # Royal blue wizard hood with twin pointed ear tips!
    draw_shaded_sphere(g, cx, head_y, 6.2, 5.4, spec.body, spec.body_hi, spec.body_sh)
    # Twin iconic hood ears
    g.triangle(cx - 6, head_y - 2, cx - 2, head_y - 4, cx - 6, head_y - 9, spec.body)
    g.triangle(cx + 6, head_y - 2, cx + 2, head_y - 4, cx + 6, head_y - 9, spec.body)
    g.line(cx - 5, head_y - 4, cx - 6, head_y - 8, spec.accent1)  # gold ear trim
    g.line(cx + 5, head_y - 4, cx + 6, head_y - 8, spec.accent1)
    g.hline(cx - 4, cx + 4, head_y - 5, spec.accent1)            # forehead gold trim

    # Dark shadowed face opening + glowing golden eyes
    if pose.side:
        g.ellipse(cx + 3, head_y + 1, 3.0, 3.6, spec.extra["hood_dark"])
    else:
        g.ellipse(cx, head_y + 1, 4.4, 3.8, spec.extra["hood_dark"])
    draw_eyes(g, cx, head_y - 1, spec, pose.mood, side=pose.side, spread=3, tall=3, wide=2)

    # Floating white mittens
    draw_stubby_arms(g, cx, head_y + 8, spec.accent3, spec.accent3_sh, pose, reach=8)


def _draw_blob_buddy_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    body_cy = 21 + dy

    # Bouncy gelatinous base anchored at bottom
    if pose.foot_mode in ("walk_a", "walk_b"):
        shift = 2 if pose.foot_mode == "walk_a" else -2
        g.ellipse(cx + shift, foot_y - 1, 7.2, 2.4, spec.shoe)
    else:
        g.ellipse(cx, foot_y - 1, 7.6, 2.4, spec.shoe)

    # Plump cobalt-blue droplet body + top wavy curl crest
    draw_shaded_sphere(g, cx, body_cy, 7.6, 7.4, spec.body, spec.body_hi, spec.body_sh)
    # Droplet curl on top
    g.triangle(cx - 3, body_cy - 6, cx + 3, body_cy - 6, cx + 1, body_cy - 12, spec.body)
    g.set(cx + 2, body_cy - 11, spec.body)
    g.set(cx + 3, body_cy - 10, spec.body_hi)
    # Glossy liquid highlight dots
    g.rect(cx - 4, body_cy - 4, cx - 3, body_cy - 3, spec.accent3)

    # Stubby blue blob arms
    draw_stubby_arms(g, cx, body_cy + 1, spec.body, spec.body_sh, pose, reach=8)

    # Goofy uneven oversized white eyes!
    if pose.mood in ("happy", "sleep", "dizzy"):
        draw_eyes(g, cx, body_cy - 2, spec, pose.mood, side=pose.side, spread=3, tall=3, wide=2)
    elif pose.side:
        g.disc(cx + 3, body_cy - 2, 2, spec.accent2)
        g.set(cx + 4, body_cy - 2, OUTLINE)
    else:
        # Left eye slightly higher, right eye slightly lower for lovable goofy expression
        g.disc(cx - 3, body_cy - 3, 2, spec.accent2)
        g.disc(cx + 3, body_cy - 2, 2, spec.accent2)
        g.set(cx - 2, body_cy - 3, OUTLINE)
        g.set(cx + 2, body_cy - 1, OUTLINE)

    # Playful pink tongue sticking out!
    tx = cx + 5 if pose.side else cx + 1
    ty = body_cy + 2
    g.ellipse(tx, ty + 1, 2.2, 2.8, spec.accent1)
    g.vline(tx, ty, ty + 2, spec.accent1_sh)
    g.set(tx - 1, ty + 1, tint(spec.accent1, 0.35))


def _draw_sky_sprite_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    body_cy = 21 + dy
    head_y = 16 + dy

    # Fluffy curled pastel-teal & cream tail on right/back
    tail_x = cx - 7 if pose.side else cx + 7
    g.ellipse(tail_x, body_cy + 2, 3.2, 3.8, spec.body)
    g.ellipse(tail_x, body_cy + 1, 2.0, 2.2, spec.accent2)

    # Hovering dainty paws anchored cleanly near bottom
    draw_oval_feet(g, cx, foot_y, spec.shoe, spec.shoe_sh, pose, spread=3, rx=2.4, ry=1.5)

    # Slender cute teal torso + cream belly
    draw_shaded_sphere(g, cx, body_cy + 1, 5.2, 5.6, spec.body, spec.body_hi, spec.body_sh)
    if not pose.side:
        g.ellipse(cx, body_cy + 2, 2.8, 3.2, spec.accent2)
    draw_stubby_arms(g, cx, body_cy, spec.body, spec.body_sh, pose, reach=6)

    # Oversized iconic Elfilin ears (left tall full ear, right tall ear with V-notch!)
    # Left ear
    g.ellipse(cx - 6, head_y - 6, 3.2, 6.2, spec.body)
    g.ellipse(cx - 6, head_y - 6, 1.6, 4.0, spec.accent1)
    # Right ear (notched!)
    g.ellipse(cx + 6, head_y - 6, 3.2, 6.2, spec.body)
    g.ellipse(cx + 6, head_y - 6, 1.6, 4.0, spec.accent1)
    # Carve clear notch on outer right ear edge
    g.rect(cx + 7, head_y - 8, cx + 10, head_y - 6, None)
    g.set(cx + 6, head_y - 7, None)

    # Teal head
    draw_shaded_sphere(g, cx, head_y, 5.6, 4.8, spec.body, spec.body_hi, spec.body_sh)
    draw_eyes(g, cx, head_y - 1, spec, pose.mood, side=pose.side, spread=3, tall=3, wide=2)
    draw_cheeks(g, cx, head_y + 2, spec.cheek, side=pose.side, spread=4)
    draw_mouth(g, cx, head_y + 2, pose.mood, side=pose.side)


def _draw_meadow_hamster_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    body_cy = 20 + dy

    draw_oval_feet(g, cx, foot_y, spec.shoe, spec.shoe_sh, pose, spread=4, rx=2.8, ry=1.7)

    # Round tiny hamster ears on top
    g.disc(cx - 5, body_cy - 8, 2, spec.body)
    g.set(cx - 5, body_cy - 8, spec.accent2)
    g.disc(cx + 5, body_cy - 8, 2, spec.body)
    g.set(cx + 5, body_cy - 8, spec.accent2)

    # Plump pear-shaped golden-tan hamster body
    draw_shaded_sphere(g, cx, body_cy + 1, 7.8, 7.6, spec.body, spec.body_hi, spec.body_sh)
    draw_shaded_sphere(g, cx, body_cy - 3, 6.4, 5.2, spec.body, spec.body_hi, spec.body_sh)
    # Forehead & back stripe
    g.vline(cx, body_cy - 8, body_cy - 5, spec.accent3)

    # Big cozy cream belly & puffy hamster cheeks
    if pose.side:
        g.ellipse(cx + 4, body_cy + 2, 3.6, 5.2, spec.accent1)
        g.set(cx + 7, body_cy - 2, spec.accent2)  # button nose
    else:
        g.ellipse(cx, body_cy + 3, 5.4, 4.6, spec.accent1)
        g.ellipse(cx - 3, body_cy, 3.0, 2.2, spec.accent1)
        g.ellipse(cx + 3, body_cy, 3.0, 2.2, spec.accent1)
        g.rect(cx - 1, body_cy - 1, cx + 1, body_cy - 1, spec.accent2)  # cute pink nose

    draw_stubby_arms(g, cx, body_cy + 1, spec.body, spec.body_sh, pose, reach=8)
    draw_eyes(g, cx, body_cy - 4, spec, pose.mood, side=pose.side, spread=3, tall=2, wide=2)
    draw_cheeks(g, cx, body_cy, spec.cheek, side=pose.side, spread=5)
    draw_mouth(g, cx, body_cy + 1, pose.mood, side=pose.side)


def _draw_tech_exec_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    head_y = 14 + dy
    torso_y = 23 + dy

    # Sleek futuristic flared white coat with pink hem anchored cleanly
    g.triangle(cx, torso_y - 5, cx - 7, foot_y, cx + 7, foot_y, spec.body)
    g.hline(cx - 7, cx + 7, foot_y - 1, spec.accent3)
    g.hline(cx - 6, cx + 6, foot_y, spec.accent3_sh)
    # Pink high tech collar + center gold/pink line
    g.hline(cx - 4, cx + 4, torso_y - 4, spec.accent3)
    g.vline(cx, torso_y - 3, foot_y - 2, spec.body_sh)

    # Floating white hands
    draw_stubby_arms(g, cx, torso_y - 1, spec.body, spec.body_sh, pose, reach=7)

    # Back lavender bob hair volume
    g.ellipse(cx, head_y, 7.2, 6.0, spec.accent1)
    # Flared curled bob ends on left/right
    g.ellipse(cx - 7, head_y + 3, 2.2, 2.4, spec.accent1)
    g.ellipse(cx + 7, head_y + 3, 2.2, 2.4, spec.accent1)
    g.set(cx - 7, head_y + 4, spec.accent1_sh)
    g.set(cx + 7, head_y + 4, spec.accent1_sh)

    # Pastel face
    skin = spec.extra["skin"]
    skin_sh = spec.extra["skin_sh"]
    if pose.side:
        g.ellipse(cx + 2, head_y + 1, 4.2, 4.4, skin)
    else:
        g.ellipse(cx, head_y + 1, 4.8, 4.5, skin)
        g.hline(cx - 3, cx + 3, head_y + 5, skin_sh)

    # Lavender bangs
    g.rect(cx - 5, head_y - 5, cx + 5, head_y - 2, spec.accent1)
    g.hline(cx - 4, cx + 4, head_y - 5, tint(spec.accent1, 0.35))
    g.set(cx - 2, head_y - 1, spec.accent1)
    g.set(cx + 2, head_y - 1, spec.accent1)

    draw_eyes(g, cx, head_y, spec, pose.mood, side=pose.side, spread=3, tall=3, wide=2)
    draw_cheeks(g, cx, head_y + 3, spec.cheek, side=pose.side, spread=4)

    # Sleek cyan side-visor over forehead/right eye!
    if pose.side:
        g.rect(cx + 2, head_y - 4, cx + 8, head_y - 2, spec.accent2)
        g.hline(cx + 3, cx + 7, head_y - 4, WHITE)
    else:
        g.rect(cx, head_y - 5, cx + 7, head_y - 2, spec.accent2)
        g.hline(cx + 1, cx + 6, head_y - 5, WHITE)
        g.hline(cx + 1, cx + 6, head_y - 2, spec.accent2_sh)


def _draw_jester_trickster_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    body_cy = 21 + dy

    draw_oval_feet(g, cx, foot_y, spec.shoe, spec.shoe_sh, pose, spread=4)

    # Round lavender body
    draw_shaded_sphere(g, cx, body_cy, 6.5, 6.2, spec.body, spec.body_hi, spec.body_sh)

    # Iconic split purple/crimson twin-tailed jester hat!
    hy = body_cy - 6
    # Left purple jester tail drooping outward with gold bell
    g.triangle(cx, hy - 3, cx - 10, hy - 5, cx - 4, hy + 2, spec.accent1)
    g.set(cx - 5, hy - 3, spec.extra["dot"])
    g.disc(cx - 10, hy - 4, 2, spec.accent3)
    g.set(cx - 10, hy - 5, spec.extra["pom"])
    # Right crimson jester tail drooping outward with gold bell
    g.triangle(cx, hy - 3, cx + 10, hy - 5, cx + 4, hy + 2, spec.accent2)
    g.set(cx + 5, hy - 3, spec.extra["dot"])
    g.disc(cx + 10, hy - 4, 2, spec.accent3)
    g.set(cx + 10, hy - 5, spec.extra["pom"])
    # Hat crown base
    g.rect(cx - 6, hy - 2, cx, hy + 1, spec.accent1)
    g.rect(cx + 1, hy - 2, cx + 6, hy + 1, spec.accent2)
    g.hline(cx - 6, cx + 6, hy + 1, spec.accent3)

    # Big crimson bow-tie at chin/neck!
    by = body_cy + 5
    g.triangle(cx, by, cx - 5, by - 2, cx - 5, by + 2, spec.accent2)
    g.triangle(cx, by, cx + 5, by - 2, cx + 5, by + 2, spec.accent2)
    g.rect(cx - 1, by - 1, cx + 1, by + 1, spec.accent3)

    draw_eyes(g, cx, body_cy - 2, spec, pose.mood, side=pose.side, spread=3, tall=3, wide=2)
    draw_cheeks(g, cx, body_cy + 1, spec.cheek, side=pose.side, spread=4)
    draw_mouth(g, cx, body_cy + 2, pose.mood, side=pose.side)


def _draw_bandit_mouse_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    head_y = 16 + dy
    torso_y = 23 + dy

    # Flowing crimson thief cape
    g.triangle(cx, torso_y - 5, cx - 8, foot_y, cx + 8, foot_y, spec.accent1)
    g.triangle(cx, torso_y - 2, cx - 4, foot_y, cx + 4, foot_y, spec.extra["inner_cape"])
    draw_oval_feet(g, cx, foot_y, spec.shoe, spec.shoe_sh, pose, spread=3, rx=2.5, ry=1.5)
    draw_stubby_arms(g, cx, torso_y, spec.accent1, spec.accent1_sh, pose, reach=7)

    # White mouse ears peeking out under fedora brim
    g.disc(cx - 6, head_y - 1, 2, spec.body)
    g.set(cx - 6, head_y - 1, spec.extra["ear_pink"])
    g.disc(cx + 6, head_y - 1, 2, spec.body)
    g.set(cx + 6, head_y - 1, spec.extra["ear_pink"])

    # Mouse head & pointed snout
    draw_shaded_sphere(g, cx, head_y + 1, 5.2, 4.6, spec.body, spec.body_hi, spec.body_sh)
    if pose.side:
        g.triangle(cx + 4, head_y, cx + 9, head_y + 2, cx + 4, head_y + 4, spec.body)
        g.set(cx + 9, head_y + 2, OUTLINE)

    # Tall crimson wide-brimmed fedora with golden star band!
    brim_y = head_y - 3
    g.hline(cx - 10, cx + 10, brim_y, spec.accent1)
    g.hline(cx - 9, cx + 9, brim_y + 1, spec.accent1_sh)
    g.rect(cx - 5, brim_y - 6, cx + 5, brim_y - 1, spec.accent1)
    g.hline(cx - 4, cx + 4, brim_y - 6, tint(spec.accent1, 0.25))
    # Yellow star hatband
    g.hline(cx - 5, cx + 5, brim_y - 2, spec.accent2)
    g.set(cx, brim_y - 3, GOLD_HI)
    g.set(cx, brim_y - 1, GOLD_HI)

    draw_eyes(g, cx, head_y, spec, pose.mood, side=pose.side, spread=3, tall=2, wide=2)
    # Gleaming silver monocle over right eye
    if not pose.side and pose.mood not in ("happy", "sleep", "dizzy"):
        g.ring(cx + 3, head_y + 1, 2, spec.accent3)
        g.set(cx + 2, head_y, WHITE)


def _draw_silk_weaver_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    head_y = 15 + dy
    torso_y = 23 + dy

    # Floating royal teal tunic + maroon-gold ruffled collar
    g.triangle(cx, torso_y - 4, cx - 6, foot_y, cx + 6, foot_y, spec.body)
    g.hline(cx - 5, cx + 5, foot_y - 1, spec.accent2)
    g.hline(cx - 6, cx + 6, torso_y - 3, spec.accent3)
    g.hline(cx - 5, cx + 5, torso_y - 2, spec.accent2)

    # Floating cream mittens
    draw_stubby_arms(g, cx, torso_y, spec.extra["mitten"], spec.accent1_sh, pose, reach=8)

    # Teal sprite head
    draw_shaded_sphere(g, cx, head_y, 5.8, 5.2, spec.body, spec.body_hi, spec.body_sh)

    # Twin curved golden horns + leafy green headband crown!
    g.line(cx - 4, head_y - 5, cx - 7, head_y - 10, spec.accent2)
    g.line(cx - 3, head_y - 5, cx - 6, head_y - 9, spec.accent2_sh)
    g.line(cx + 4, head_y - 5, cx + 7, head_y - 10, spec.accent2)
    g.line(cx + 3, head_y - 5, cx + 6, head_y - 9, spec.accent2_sh)
    g.hline(cx - 5, cx + 5, head_y - 5, spec.extra["leaf"])
    g.set(cx, head_y - 6, spec.extra["leaf"])

    # Shaggy white hair bangs tuft
    g.rect(cx - 5, head_y - 4, cx + 5, head_y - 2, spec.accent1)
    g.triangle(cx - 3, head_y - 2, cx, head_y - 2, cx - 1, head_y + 1, spec.accent1)
    g.triangle(cx + 1, head_y - 2, cx + 4, head_y - 2, cx + 2, head_y + 1, spec.accent1)

    draw_eyes(g, cx, head_y, spec, pose.mood, side=pose.side, spread=3, tall=3, wide=2)
    draw_cheeks(g, cx, head_y + 3, spec.cheek, side=pose.side, spread=4)


def _draw_chef_fry_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    body_cy = 21 + dy

    # Spatula held at right side
    if not pose.side:
        g.vline(cx + 9, body_cy - 5, body_cy + 2, spec.extra["handle"])
        g.rect(cx + 8, body_cy - 9, cx + 10, body_cy - 5, spec.accent3)
        g.set(cx + 9, body_cy - 7, spec.accent3_sh)

    draw_oval_feet(g, cx, foot_y, spec.shoe, spec.shoe_sh, pose, spread=4)
    draw_stubby_arms(g, cx, body_cy, spec.body, spec.body_sh, pose, reach=7)

    # Warm orange-apricot plump chef body
    draw_shaded_sphere(g, cx, body_cy, 7.2, 6.8, spec.body, spec.body_hi, spec.body_sh)

    # Crisp white chef apron + red neckerchief
    if not pose.side:
        g.rect(cx - 5, body_cy + 1, cx + 5, body_cy + 6, spec.accent1)
        g.hline(cx - 5, cx + 5, body_cy + 6, spec.accent1_sh)
        g.rect(cx - 2, body_cy + 3, cx + 2, body_cy + 5, spec.accent1_sh)  # apron pocket
        g.hline(cx - 4, cx + 4, body_cy + 1, spec.accent2)                # red tie band
    else:
        g.rect(cx + 1, body_cy + 1, cx + 6, body_cy + 6, spec.accent1)

    # Tall pleated white chef toque hat!
    hy = body_cy - 7
    g.rect(cx - 5, hy - 2, cx + 5, hy + 1, spec.accent1)
    g.hline(cx - 5, cx + 5, hy + 1, spec.accent1_sh)
    g.disc(cx - 3, hy - 4, 3, spec.accent1)
    g.disc(cx, hy - 5, 3, spec.accent1)
    g.disc(cx + 3, hy - 4, 3, spec.accent1)
    g.vline(cx - 2, hy - 5, hy - 1, spec.accent1_sh)
    g.vline(cx + 2, hy - 5, hy - 1, spec.accent1_sh)

    draw_eyes(g, cx, body_cy - 4, spec, pose.mood, side=pose.side, spread=3, tall=2, wide=2)
    draw_cheeks(g, cx, body_cy - 1, spec.cheek, side=pose.side, spread=5)
    draw_mouth(g, cx, body_cy - 1, pose.mood, side=pose.side)


def _draw_cyclops_scout_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    body_cy = 20 + dy

    draw_oval_feet(g, cx, foot_y, spec.shoe, spec.shoe_sh, pose, spread=4)
    draw_stubby_arms(g, cx, body_cy, spec.body, spec.body_sh, pose, reach=7)
    draw_shaded_sphere(g, cx, body_cy, 7.2, 7.0, spec.body, spec.body_hi, spec.body_sh)

    # Dual wispy top hair sprouts!
    top_y = body_cy - 7
    g.line(cx - 1, top_y, cx - 3, top_y - 4, spec.accent2)
    g.line(cx + 1, top_y, cx + 3, top_y - 4, spec.accent2)
    g.set(cx - 4, top_y - 4, spec.accent2)
    g.set(cx + 4, top_y - 4, spec.accent2)

    # Single giant expressive centered eye!
    ex = cx + 3 if pose.side else cx
    ey = body_cy - 1
    if pose.mood == "happy":
        g.line(ex - 3, ey + 1, ex, ey - 2, OUTLINE)
        g.line(ex, ey - 2, ex + 3, ey + 1, OUTLINE)
    elif pose.mood == "sleep":
        g.line(ex - 3, ey, ex, ey + 2, OUTLINE)
        g.line(ex, ey + 2, ex + 3, ey, OUTLINE)
    elif pose.mood == "dizzy":
        g.line(ex - 2, ey - 2, ex + 2, ey + 2, OUTLINE)
        g.line(ex - 2, ey + 2, ex + 2, ey - 2, OUTLINE)
    else:
        rx = 2.6 if pose.side else 4.2
        g.ellipse(ex, ey, rx, 3.8, spec.accent1)
        g.ellipse(ex, ey, max(1.6, rx - 1.5), 2.4, spec.eye_accent)
        g.ellipse(ex, ey, max(1.0, rx - 2.4), 1.6, spec.eye)
        g.set(ex - 1, ey - 1, WHITE)
        g.set(ex + 1, ey + 1, WHITE)

    draw_cheeks(g, cx, body_cy + 3, spec.cheek, side=pose.side, spread=5)


def _draw_cap_shroom_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    stem_y = 22 + dy
    cap_y = 14 + dy

    draw_oval_feet(g, cx, foot_y, spec.shoe, spec.shoe_sh, pose, spread=3, rx=2.6, ry=1.6)
    draw_stubby_arms(g, cx, stem_y + 1, spec.body, spec.body_sh, pose, reach=6)

    # Cozy cream mushroom stem body
    draw_shaded_sphere(g, cx, stem_y, 5.4, 5.6, spec.body, spec.body_hi, spec.body_sh)

    # Wide overhanging dome mushroom cap built on sub-grid so trim never clips stem/eyes!
    cap = Grid(FRAME_W, FRAME_H)
    cap.ellipse(cx, cap_y, 9.8, 6.2, spec.accent1)
    cap.rect(cx - 10, cap_y + 3, cx + 10, cap_y + 7, None)
    cap.hline(cx - 9, cx + 9, cap_y + 2, spec.accent1_sh)
    cap.hline(cx - 8, cx + 8, cap_y + 3, spec.accent3)  # underside gill lip
    cap.disc(cx - 5, cap_y - 1, 2, spec.accent2)
    cap.disc(cx + 5, cap_y - 1, 2, spec.accent2)
    cap.disc(cx, cap_y - 4, 2, spec.accent2)
    cap.set(cx - 5, cap_y - 2, tint(spec.accent2, 0.3))
    cap.set(cx, cap_y - 5, tint(spec.accent2, 0.3))
    g.paste(cap, 0, 0)

    # Peeking bright eyes & rosy cheeks right below cap rim
    draw_eyes(g, cx, stem_y - 2, spec, pose.mood, side=pose.side, spread=3, tall=3, wide=2)
    draw_cheeks(g, cx, stem_y + 2, spec.cheek, side=pose.side, spread=4)
    draw_mouth(g, cx, stem_y + 2, pose.mood, side=pose.side)


def _draw_boulder_buddy_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    body_cy = 20 + dy

    draw_oval_feet(g, cx, foot_y, spec.shoe, spec.shoe_sh, pose, spread=4, rx=3.0, ry=1.8)
    draw_stubby_arms(g, cx, body_cy + 1, spec.body, spec.body_sh, pose, reach=8)

    # Chunky faceted octagonal rock body!
    g.rect(cx - 6, body_cy - 7, cx + 6, body_cy + 6, spec.body)
    g.rect(cx - 8, body_cy - 4, cx + 8, body_cy + 4, spec.body)
    g.rect(cx - 4, body_cy - 8, cx + 4, body_cy + 7, spec.body)
    # Crisp angular stone highlight & shadow facets
    g.triangle(cx - 6, body_cy - 7, cx, body_cy - 8, cx - 7, body_cy - 2, spec.accent2)
    g.triangle(cx + 6, body_cy + 6, cx, body_cy + 7, cx + 7, body_cy, spec.body_sh)
    g.line(cx - 4, body_cy + 3, cx + 4, body_cy + 6, spec.body_sh)

    # Mossy green headband with side knot + golden emblem
    hy = body_cy - 5
    g.rect(cx - 7, hy, cx + 7, hy + 2, spec.accent1)
    g.hline(cx - 7, cx + 7, hy + 2, spec.accent1_sh)
    g.rect(cx - 1, hy, cx + 1, hy + 2, spec.accent3)  # gold emblem
    # Headband knot tails on right
    g.line(cx + 7, hy + 1, cx + 10, hy - 1, spec.accent1)
    g.line(cx + 7, hy + 2, cx + 10, hy + 3, spec.accent1_sh)

    # Determined brows & eyes
    draw_eyes(g, cx, body_cy - 1, spec, pose.mood, side=pose.side, spread=3, tall=3, wide=2)
    if pose.mood not in ("happy", "sleep", "dizzy") and not pose.side:
        g.line(cx - 4, body_cy - 2, cx - 1, body_cy - 1, OUTLINE)
        g.line(cx + 4, body_cy - 2, cx + 1, body_cy - 1, OUTLINE)


def _draw_fighter_joe_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    head_y = 15 + dy
    torso_y = 23 + dy

    draw_oval_feet(g, cx, foot_y, spec.shoe, spec.shoe_sh, pose, spread=3, rx=2.6, ry=1.7)

    # Royal-blue sleeveless martial vest
    g.rect(cx - 5, torso_y - 3, cx + 5, torso_y + 4, spec.accent3)
    g.vline(cx, torso_y - 3, torso_y + 4, spec.accent3_sh)
    g.hline(cx - 5, cx + 5, torso_y + 3, spec.accent2)  # crimson belt
    # Arms with red martial wristbands
    draw_stubby_arms(g, cx, torso_y - 1, spec.body, spec.body_sh, pose, reach=7)
    if not pose.side:
        g.vline(cx - 6, torso_y - 2, torso_y, spec.accent2)
        g.vline(cx + 6, torso_y - 2, torso_y, spec.accent2)

    # Pale peach face
    draw_shaded_sphere(g, cx, head_y, 5.2, 4.8, spec.body, spec.body_hi, spec.body_sh)

    # Bold spiky pale-gold martial-arts hair!
    hy = head_y - 4
    g.rect(cx - 5, hy - 2, cx + 5, hy + 1, spec.accent1)
    g.triangle(cx - 6, hy, cx - 2, hy - 1, cx - 6, hy - 6, spec.accent1)
    g.triangle(cx - 3, hy - 1, cx + 1, hy - 1, cx - 1, hy - 7, spec.accent1)
    g.triangle(cx, hy - 1, cx + 4, hy - 1, cx + 2, hy - 7, spec.accent1)
    g.triangle(cx + 2, hy, cx + 6, hy, cx + 6, hy - 6, spec.accent1)
    g.hline(cx - 4, cx + 4, hy - 2, tint(spec.accent1, 0.35))

    # Crimson headband + fluttering ribbons
    g.rect(cx - 5, hy, cx + 5, hy + 1, spec.accent2)
    g.line(cx - 5, hy + 1, cx - 9, hy - 1, spec.accent2)
    g.line(cx - 5, hy + 1, cx - 9, hy + 2, spec.accent2_sh)

    draw_eyes(g, cx, head_y - 1, spec, pose.mood, side=pose.side, spread=3, tall=2, wide=2)
    draw_cheeks(g, cx, head_y + 2, spec.cheek, side=pose.side, spread=4)


def _draw_star_hero_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    head_y = 14 + dy
    torso_y = 23 + dy

    # Bright scarlet billowing superhero cape!
    if pose.side:
        g.triangle(cx - 1, torso_y - 4, cx - 10, foot_y - 1, cx + 1, foot_y - 1, spec.accent2)
    else:
        g.triangle(cx - 6, torso_y - 4, cx - 10, foot_y - 1, cx + 10, foot_y - 1, spec.accent2)
        g.triangle(cx + 6, torso_y - 4, cx - 10, foot_y - 1, cx + 10, foot_y - 1, spec.accent2)
        g.hline(cx - 9, cx + 9, foot_y - 1, spec.accent2_sh)

    draw_oval_feet(g, cx, foot_y, spec.shoe, spec.shoe_sh, pose, spread=3, rx=2.6, ry=1.7)
    # White hero suit torso
    g.rect(cx - 4, torso_y - 3, cx + 4, torso_y + 4, spec.body)
    g.hline(cx - 4, cx + 4, torso_y + 2, spec.accent1)  # gold utility belt
    draw_stubby_arms(g, cx, torso_y - 1, spec.body, spec.body_sh, pose, reach=6)

    # Giant five-pointed golden star mask/helmet!
    g.disc(cx, head_y, 5, spec.accent1)
    g.triangle(cx - 3, head_y - 3, cx + 3, head_y - 3, cx, head_y - 10, spec.accent1)     # top point
    g.triangle(cx - 3, head_y - 3, cx - 3, head_y + 2, cx - 10, head_y - 2, spec.accent1) # left point
    g.triangle(cx + 3, head_y - 3, cx + 3, head_y + 2, cx + 10, head_y - 2, spec.accent1) # right point
    g.triangle(cx - 4, head_y + 2, cx, head_y + 2, cx - 6, head_y + 6, spec.accent1_sh)   # lower-left point
    g.triangle(cx + 4, head_y + 2, cx, head_y + 2, cx + 6, head_y + 6, spec.accent1_sh)   # lower-right point
    g.set(cx, head_y - 7, GOLD_HI)

    # Dark horizontal visor slit + glowing cyan eyes
    if pose.side:
        g.rect(cx + 1, head_y - 2, cx + 6, head_y, spec.accent3)
        draw_eye_single(g, cx + 3, head_y - 2, spec, pose.mood, tall=2, wide=2)
    else:
        g.rect(cx - 4, head_y - 2, cx + 4, head_y, spec.accent3)
        draw_eyes(g, cx, head_y - 2, spec, pose.mood, side=False, spread=3, tall=2, wide=2)


def _draw_fox_sprite_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    body_cy = 20 + dy

    # Fluffy swooping fox tail behind
    tx = cx - 7 if pose.side else cx + 7
    g.ellipse(tx, body_cy + 3, 3.6, 3.2, spec.body)
    g.ellipse(tx + (0 if pose.side else 1), body_cy + 1, 2.0, 1.8, spec.accent1)

    # Tucked tiny paws anchored neatly at bottom
    draw_oval_feet(g, cx, foot_y, spec.shoe, spec.shoe_sh, pose, spread=3, rx=2.5, ry=1.5)
    draw_stubby_arms(g, cx, body_cy + 1, spec.body, spec.body_sh, pose, reach=7)

    # Pointed triangular fox ears with dark tips!
    g.triangle(cx - 6, body_cy - 4, cx - 1, body_cy - 6, cx - 7, body_cy - 13, spec.body)
    g.triangle(cx + 6, body_cy - 4, cx + 1, body_cy - 6, cx + 7, body_cy - 13, spec.body)
    g.triangle(cx - 5, body_cy - 5, cx - 3, body_cy - 6, cx - 6, body_cy - 10, spec.accent1)
    g.triangle(cx + 5, body_cy - 5, cx + 3, body_cy - 6, cx + 6, body_cy - 10, spec.accent1)
    # Dark tips
    g.rect(cx - 7, body_cy - 13, cx - 6, body_cy - 11, spec.accent2)
    g.rect(cx + 6, body_cy - 13, cx + 7, body_cy - 11, spec.accent2)

    # Burnt-orange cat-fox body
    draw_shaded_sphere(g, cx, body_cy, 6.8, 6.8, spec.body, spec.body_hi, spec.body_sh)

    # Cream muzzle + cute cat 'w' smile
    if pose.side:
        g.ellipse(cx + 4, body_cy + 2, 3.2, 2.8, spec.accent1)
        g.set(cx + 7, body_cy + 1, spec.accent2)
    else:
        g.ellipse(cx, body_cy + 2, 4.4, 3.2, spec.accent1)
        g.set(cx, body_cy + 1, spec.accent2)  # little nose
        g.set(cx - 1, body_cy + 2, spec.accent2)
        g.set(cx + 1, body_cy + 2, spec.accent2)

    draw_eyes(g, cx, body_cy - 2, spec, pose.mood, side=pose.side, spread=3, tall=3, wide=2)
    draw_cheeks(g, cx, body_cy + 1, spec.cheek, side=pose.side, spread=5)


def _draw_night_owl_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    body_cy = 19 + dy

    # Golden owl talons anchored cleanly
    draw_oval_feet(g, cx, foot_y, spec.shoe, spec.shoe_sh, pose, spread=3, rx=2.6, ry=1.5)

    # Folded wing edges / flapping wings on cheer or work
    wing_dy = -3 if pose.arm_mode == "cheer" else (-1 if pose.arm_mode == "work_a" else 1)
    if not pose.side:
        g.ellipse(cx - 8, body_cy + wing_dy, 2.4, 4.4, spec.accent3)
        g.ellipse(cx + 8, body_cy + wing_dy, 2.4, 4.4, spec.accent3)
    else:
        g.ellipse(cx - 2, body_cy + 2, 3.8, 4.6, spec.accent3)

    # Plum-lavender oval owl body
    draw_shaded_sphere(g, cx, body_cy, 6.8, 8.2, spec.body, spec.body_hi, spec.body_sh)

    # Tufted owl ear plumes at top corners!
    g.triangle(cx - 6, body_cy - 6, cx - 2, body_cy - 7, cx - 7, body_cy - 12, spec.accent3)
    g.triangle(cx + 6, body_cy - 6, cx + 2, body_cy - 7, cx + 7, body_cy - 12, spec.accent3)

    # Scalloped cream chest feathers
    if not pose.side:
        g.ellipse(cx, body_cy + 3, 4.8, 4.6, spec.accent1)
        for bx in (cx - 2, cx, cx + 2):
            g.set(bx, body_cy + 2, spec.accent1_sh)
            g.set(bx, body_cy + 4, spec.accent1_sh)
    else:
        g.ellipse(cx + 4, body_cy + 3, 2.6, 4.2, spec.accent1)

    # Expressive golden feather brows & hooked beak!
    draw_eyes(g, cx, body_cy - 4, spec, pose.mood, side=pose.side, spread=3, tall=3, wide=2)
    if not pose.side:
        g.line(cx - 5, body_cy - 6, cx - 1, body_cy - 5, spec.accent2)
        g.line(cx + 5, body_cy - 6, cx + 1, body_cy - 5, spec.accent2)
        g.triangle(cx - 2, body_cy - 1, cx + 2, body_cy - 1, cx, body_cy + 2, spec.accent2)
    else:
        g.triangle(cx + 5, body_cy - 2, cx + 9, body_cy, cx + 5, body_cy + 1, spec.accent2)


def _draw_ocean_sunfish_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    body_cy = 20 + dy

    # Bottom fin / tail fin anchor at y = 28..30
    g.ellipse(cx - 3, foot_y - 1, 2.6, 1.6, spec.accent3)
    g.ellipse(cx + 3, foot_y - 1, 2.6, 1.6, spec.accent3)

    # Tall swept dorsal fin crest on top!
    g.triangle(cx - 3, body_cy - 6, cx + 3, body_cy - 6, cx - 2, body_cy - 13, spec.accent3)
    g.line(cx - 1, body_cy - 7, cx - 1, body_cy - 11, spec.body_hi)

    # Side pectoral fins
    draw_stubby_arms(g, cx, body_cy + 1, spec.accent3, spec.shoe_sh, pose, reach=8)

    # Plump sky-blue fish body + pale belly
    draw_shaded_sphere(g, cx, body_cy, 7.6, 7.2, spec.body, spec.body_hi, spec.body_sh)
    g.ellipse(cx, body_cy + 4, 5.2, 2.6, spec.accent2)

    # Big wide eyes
    draw_eyes(g, cx, body_cy - 3, spec, pose.mood, side=pose.side, spread=4, tall=3, wide=2)
    draw_cheeks(g, cx, body_cy + 1, spec.cheek, side=pose.side, spread=5)

    # Iconic plump coral-pink lips!
    lx = cx + 6 if pose.side else cx
    ly = body_cy + 1
    g.ellipse(lx, ly, 3.0, 2.0, spec.accent1)
    g.hline(lx - 2, lx + 2, ly, spec.accent1_sh)

    # Cute floating water bubble beside head
    g.disc(cx + 8, body_cy - 8, 2, spec.accent2)
    g.set(cx + 7, body_cy - 9, WHITE)


def _draw_canvas_painter_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    head_y = 15 + dy
    torso_y = 23 + dy

    # Paintbrush held at side
    if not pose.side:
        g.vline(cx + 9, torso_y - 6, torso_y + 2, spec.extra["brush"])
        g.rect(cx + 8, torso_y - 9, cx + 10, torso_y - 6, spec.accent3)
        g.set(cx + 9, torso_y - 9, tint(spec.accent3, 0.35))

    draw_oval_feet(g, cx, foot_y, spec.shoe, spec.shoe_sh, pose, spread=3, rx=2.5, ry=1.6)

    # Emerald artist smock with red ribbon bow
    g.triangle(cx, torso_y - 4, cx - 6, foot_y - 1, cx + 6, foot_y - 1, spec.body)
    g.hline(cx - 5, cx + 5, foot_y - 2, spec.body_sh)
    g.rect(cx - 2, torso_y - 3, cx + 2, torso_y - 1, spec.accent3)  # red neck ribbon
    draw_stubby_arms(g, cx, torso_y, spec.accent2, spec.accent2_sh, pose, reach=7)

    # Brunette bob haircut
    g.ellipse(cx, head_y, 6.2, 5.4, spec.accent1)
    # Peach face
    if pose.side:
        g.ellipse(cx + 2, head_y + 1, 3.8, 4.0, spec.accent2)
    else:
        g.ellipse(cx, head_y + 1, 4.4, 4.0, spec.accent2)
    # Bangs
    g.rect(cx - 5, head_y - 4, cx + 5, head_y - 2, spec.accent1)

    # Forest-green angled beret perched jauntily on top!
    by = head_y - 5
    g.ellipse(cx - 1, by, 7.0, 2.8, spec.extra["beret"])
    g.hline(cx - 6, cx + 3, by + 2, spec.extra["beret_sh"])
    g.vline(cx - 2, by - 4, by - 2, spec.extra["beret_sh"])  # beret stem nub

    draw_eyes(g, cx, head_y, spec, pose.mood, side=pose.side, spread=3, tall=2, wide=2)
    draw_cheeks(g, cx, head_y + 3, spec.cheek, side=pose.side, spread=4)


def _draw_ruby_fairy_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    head_y = 16 + dy
    torso_y = 23 + dy

    # Translucent-look pearly-white fairy wings flaring outward on left & right!
    w_dy = -1 if pose.frame_idx % 2 == 0 else 1
    if not pose.side:
        g.ellipse(cx - 8, torso_y - 2 + w_dy, 3.4, 2.8, spec.accent3)
        g.ellipse(cx + 8, torso_y - 2 + w_dy, 3.4, 2.8, spec.accent3)
        g.set(cx - 8, torso_y - 3 + w_dy, WHITE)
        g.set(cx + 8, torso_y - 3 + w_dy, WHITE)
    else:
        g.ellipse(cx - 6, torso_y - 2 + w_dy, 3.8, 2.8, spec.accent3)
        g.set(cx - 6, torso_y - 3 + w_dy, WHITE)

    draw_oval_feet(g, cx, foot_y, spec.shoe, spec.shoe_sh, pose, spread=3, rx=2.4, ry=1.5)

    # Crimson & white fairy dress
    g.triangle(cx, torso_y - 4, cx - 6, foot_y - 1, cx + 6, foot_y - 1, spec.accent1)
    g.hline(cx - 5, cx + 5, foot_y - 2, spec.body)
    draw_stubby_arms(g, cx, torso_y - 1, spec.extra["skin"], spec.extra["skin_sh"], pose, reach=6)

    # Berry-pink hair + peach face
    g.ellipse(cx, head_y, 6.2, 5.2, spec.accent2)
    if pose.side:
        g.ellipse(cx + 2, head_y + 1, 3.8, 3.8, spec.extra["skin"])
    else:
        g.ellipse(cx, head_y + 1, 4.4, 3.8, spec.extra["skin"])
    g.rect(cx - 5, head_y - 4, cx + 5, head_y - 2, spec.accent2)

    # Oversized iconic crimson bow crowning head!
    by = head_y - 6
    g.triangle(cx, by, cx - 7, by - 4, cx - 7, by + 3, spec.accent1)
    g.triangle(cx, by, cx + 7, by - 4, cx + 7, by + 3, spec.accent1)
    g.hline(cx - 6, cx - 2, by - 2, tint(spec.accent1, 0.3))
    g.hline(cx + 2, cx + 6, by - 2, tint(spec.accent1, 0.3))
    g.disc(cx, by, 2, spec.accent1_sh)

    draw_eyes(g, cx, head_y, spec, pose.mood, side=pose.side, spread=3, tall=2, wide=2)
    draw_cheeks(g, cx, head_y + 3, spec.cheek, side=pose.side, spread=4)


def _draw_frost_buddy_frame(g: Grid, spec: CastSpec, pose: PoseCtx) -> None:
    cx, dy = 13, pose.dy
    foot_y = 29 + (dy if pose.foot_mode == "hop" else 0)
    bot_y = 24 + dy
    head_y = 15 + dy

    # Snow base anchored cleanly at y = 29..30
    draw_shaded_sphere(g, cx, bot_y, 7.2, 5.4, spec.body, spec.body_hi, spec.extra["ice_sh"])
    # Blue pebble buttons on snow belly
    if not pose.side:
        g.set(cx, bot_y - 1, spec.accent3)
        g.set(cx, bot_y + 2, spec.accent3)
    draw_stubby_arms(g, cx, bot_y - 2, spec.body, spec.extra["ice_sh"], pose, reach=8)

    # Upper snow head
    draw_shaded_sphere(g, cx, head_y, 5.6, 5.0, spec.body, spec.body_hi, spec.extra["ice_sh"])

    # Ribbed red winter bucket hat!
    hy = head_y - 5
    g.rect(cx - 5, hy - 4, cx + 5, hy + 1, spec.accent1)
    g.hline(cx - 6, cx + 6, hy + 1, spec.accent1_sh)
    g.hline(cx - 5, cx + 5, hy - 1, WHITE)  # crisp white winter stripe
    g.vline(cx - 2, hy - 4, hy - 2, spec.accent1_sh)
    g.vline(cx + 2, hy - 4, hy - 2, spec.accent1_sh)

    draw_eyes(g, cx, head_y - 1, spec, pose.mood, side=pose.side, spread=3, tall=2, wide=2)
    draw_cheeks(g, cx, head_y + 2, spec.cheek, side=pose.side, spread=4)

    # Bright orange protruding carrot nose!
    if pose.side:
        g.triangle(cx + 4, head_y, cx + 9, head_y + 1, cx + 4, head_y + 2, spec.accent2)
    else:
        g.triangle(cx - 1, head_y + 1, cx + 4, head_y + 2, cx - 1, head_y + 3, spec.accent2)
        g.set(cx, head_y + 1, tint(spec.accent2, 0.35))


FRAME_DISPATCH = {
    "star_puff": _draw_puff_frame,
    "puff_variant": _draw_puff_frame,
    "spear_scout": _draw_spear_scout_frame,
    "masked_blade": _draw_masked_blade_frame,
    "hammer_king": _draw_hammer_king_frame,
    "meadow_helper": _draw_meadow_helper_frame,
    "cape_mystic": _draw_cape_mystic_frame,
    "blob_buddy": _draw_blob_buddy_frame,
    "sky_sprite": _draw_sky_sprite_frame,
    "meadow_hamster": _draw_meadow_hamster_frame,
    "tech_exec": _draw_tech_exec_frame,
    "jester_trickster": _draw_jester_trickster_frame,
    "bandit_mouse": _draw_bandit_mouse_frame,
    "silk_weaver": _draw_silk_weaver_frame,
    "chef_fry": _draw_chef_fry_frame,
    "cyclops_scout": _draw_cyclops_scout_frame,
    "cap_shroom": _draw_cap_shroom_frame,
    "boulder_buddy": _draw_boulder_buddy_frame,
    "fighter_joe": _draw_fighter_joe_frame,
    "star_hero": _draw_star_hero_frame,
    "fox_sprite": _draw_fox_sprite_frame,
    "night_owl": _draw_night_owl_frame,
    "ocean_sunfish": _draw_ocean_sunfish_frame,
    "canvas_painter": _draw_canvas_painter_frame,
    "ruby_fairy": _draw_ruby_fairy_frame,
    "frost_buddy": _draw_frost_buddy_frame,
}


def render_frame(spec: CastSpec, pose: PoseCtx) -> Grid:
    g = Grid(FRAME_W, FRAME_H)
    renderer = FRAME_DISPATCH[spec.archetype]
    renderer(g, spec, pose)

    # Carry scroll in front of character on deliver_carry
    if pose.name == "deliver_carry":
        draw_scroll(g, 13, 22)

    # Add 1px crisp warm-plum outline around character & held prop
    autoline(g, OUTLINE)

    # Overlay crisp floating FX (sparkles / sweatdrop) cleanly outside outline
    if pose.name == "celebrate_hop":
        draw_celebrate_sparkles(g)
    elif pose.name == "fail_slump":
        draw_sweatdrop(g, 21, 9)

    return g


def render_sheet(spec: CastSpec) -> Grid:
    sheet = Grid(FRAME_W * len(POSES), FRAME_H)
    for i, pose in enumerate(POSES):
        frame = render_frame(spec, pose)
        sheet.paste(frame, i * FRAME_W, 0)
    return sheet


# ---------------------------------------------------------------------------
# 32x32 Bust Portrait Renderer (legible at 28-32px sidebar & crisp at 128x128)
# ---------------------------------------------------------------------------
def render_portrait(spec: CastSpec) -> Grid:
    """Render a bold, centered 32x32 logical portrait with transparent corners."""
    g = Grid(PORTRAIT_W, PORTRAIT_H)
    cx = 16
    arch = spec.archetype

    if arch in ("star_puff", "puff_variant"):
        # Plush large Star Puff portrait with big glossy eyes & prominent pin badge
        cy = 18
        g.ellipse(cx - 10, cy + 2, 3.0, 2.6, spec.body)
        g.ellipse(cx + 10, cy + 2, 3.0, 2.6, spec.body)
        g.ellipse(cx - 6, cy + 9, 4.0, 2.4, spec.shoe)
        g.ellipse(cx + 6, cy + 9, 4.0, 2.4, spec.shoe)
        draw_shaded_sphere(g, cx, cy, 10.2, 9.8, spec.body, spec.body_hi, spec.body_sh)
        draw_eyes(g, cx, cy - 3, spec, "idle", spread=4, tall=4, wide=2)
        draw_cheeks(g, cx, cy + 2, spec.cheek, spread=7)
        draw_mouth(g, cx, cy + 3, "happy")
        # Prominent upper-right badge pin so every Spray Paint variant pops!
        draw_badge_pin(g, cx + 8, cy - 9, spec, big=True)

    elif arch == "spear_scout":
        cy = 18
        # Diagonal spear tip & shaft behind
        g.line(25, 28, 25, 9, spec.accent3)
        g.triangle(23, 10, 27, 10, 25, 4, spec.extra["tip"])
        draw_shaded_sphere(g, cx, cy, 9.6, 9.4, spec.body, spec.body_hi, spec.body_sh)
        # Cream Waddle Dee mask
        g.ellipse(cx, cy + 2, 7.2, 5.8, spec.accent2)
        g.ellipse(cx - 3, cy - 1, 3.4, 3.0, spec.accent2)
        g.ellipse(cx + 3, cy - 1, 3.4, 3.0, spec.accent2)
        # Bold cobalt bandana + trailing tails
        g.rect(cx - 9, cy - 8, cx + 9, cy - 4, spec.accent1)
        g.hline(cx - 8, cx + 8, cy - 8, spec.extra["band_hi"])
        g.hline(cx - 9, cx + 9, cy - 4, spec.accent1_sh)
        g.triangle(cx - 9, cy - 6, cx - 14, cy - 10, cx - 12, cy - 3, spec.accent1)
        g.triangle(cx - 9, cy - 5, cx - 14, cy - 1, cx - 10, cy - 1, spec.accent1_sh)
        draw_eyes(g, cx, cy - 2, spec, "idle", spread=4, tall=4, wide=2)
        draw_cheeks(g, cx, cy + 3, spec.cheek, spread=6)

    elif arch == "masked_blade":
        cy = 18
        # High-collared violet cape
        g.triangle(cx, cy - 4, cx - 13, 29, cx + 13, 29, spec.accent2)
        g.ellipse(cx - 10, cy + 2, 3.4, 3.0, spec.extra["pauldron"])
        g.ellipse(cx + 10, cy + 2, 3.4, 3.0, spec.extra["pauldron"])
        g.hline(cx - 11, cx - 9, cy, spec.accent3)
        g.hline(cx + 9, cx + 11, cy, spec.accent3)
        draw_shaded_sphere(g, cx, cy, 9.4, 9.4, spec.body, spec.body_hi, spec.body_sh)
        # Silver mask + T-visor
        g.ellipse(cx, cy - 1, 7.8, 7.4, spec.accent1)
        g.hline(cx - 5, cx + 5, cy - 7, WHITE)
        g.hline(cx - 5, cx + 5, cy + 6, spec.accent1_sh)
        g.rect(cx - 6, cy - 3, cx + 6, cy, spec.extra["visor_bg"])
        g.rect(cx - 1, cy - 1, cx + 1, cy + 5, spec.extra["visor_bg"])
        g.rect(cx - 5, cy - 2, cx - 3, cy - 1, spec.eye)
        g.rect(cx + 3, cy - 2, cx + 5, cy - 1, spec.eye)
        g.set(cx - 5, cy - 2, spec.eye_accent)
        g.set(cx + 3, cy - 2, spec.eye_accent)

    elif arch == "hammer_king":
        # Crimson fur shoulders + regal blue head + pom-pom crown
        g.ellipse(cx, 26, 11.0, 5.2, spec.accent1)
        g.hline(cx - 9, cx + 9, 22, spec.accent2)
        g.ellipse(cx, 27, 5.0, 3.2, spec.extra["belly"])
        draw_shaded_sphere(g, cx, 16, 7.8, 6.8, spec.body, spec.body_hi, spec.body_sh)
        # Crown cap
        g.ellipse(cx, 9, 7.4, 3.8, spec.accent1)
        g.hline(cx - 7, cx + 7, 10, spec.accent3)
        g.hline(cx - 6, cx + 6, 11, spec.accent2)
        g.disc(cx, 5, 2, spec.extra["pom"])
        draw_eyes(g, cx, 13, spec, "idle", spread=4, tall=3, wide=2)
        # Golden beak
        g.ellipse(cx, 19, 4.6, 2.4, spec.accent3)
        g.hline(cx - 3, cx + 3, 20, spec.accent3_sh)

    elif arch == "meadow_helper":
        cy = 19
        draw_shaded_sphere(g, cx, cy, 9.8, 9.4, spec.body, spec.body_hi, spec.body_sh)
        g.ellipse(cx, cy + 2, 7.4, 6.0, spec.accent1)
        g.ellipse(cx - 3, cy - 1, 3.6, 3.4, spec.accent1)
        g.ellipse(cx + 3, cy - 1, 3.6, 3.4, spec.accent1)
        # Prominent cheerful twin-leaf sprout on top
        g.vline(cx, 5, 10, spec.accent2_sh)
        g.ellipse(cx - 3, 6, 3.2, 1.8, spec.accent2)
        g.ellipse(cx + 3, 6, 3.2, 1.8, spec.accent2)
        g.set(cx - 3, 5, tint(spec.accent2, 0.4))
        draw_eyes(g, cx, cy - 3, spec, "idle", spread=4, tall=4, wide=2)
        draw_cheeks(g, cx, cy + 3, spec.cheek, spread=6)

    elif arch == "cape_mystic":
        # Striped scarf & shoulders + iconic twin-eared wizard hood
        g.triangle(cx, 18, cx - 11, 29, cx + 11, 29, spec.body)
        g.rect(cx - 8, 22, cx + 8, 25, spec.accent1)
        for x in range(cx - 7, cx + 8, 3):
            g.vline(x, 22, 25, spec.accent2)
        draw_shaded_sphere(g, cx, 15, 8.6, 7.4, spec.body, spec.body_hi, spec.body_sh)
        g.triangle(cx - 8, 12, cx - 2, 9, cx - 9, 3, spec.body)
        g.triangle(cx + 8, 12, cx + 2, 9, cx + 9, 3, spec.body)
        g.line(cx - 7, 10, cx - 8, 4, spec.accent1)
        g.line(cx + 7, 10, cx + 8, 4, spec.accent1)
        g.hline(cx - 6, cx + 6, 8, spec.accent1)
        g.ellipse(cx, 16, 6.2, 5.2, spec.extra["hood_dark"])
        draw_eyes(g, cx, 14, spec, "idle", spread=4, tall=4, wide=2)

    elif arch == "blob_buddy":
        cy = 19
        draw_shaded_sphere(g, cx, cy, 10.2, 9.6, spec.body, spec.body_hi, spec.body_sh)
        g.triangle(cx - 4, 11, cx + 4, 11, cx + 2, 3, spec.body)
        g.set(cx + 3, 5, spec.body_hi)
        g.rect(cx - 6, 13, cx - 4, 15, spec.accent3)
        # Big goofy uneven eyes
        g.disc(cx - 4, 15, 3, spec.accent2)
        g.disc(cx + 4, 16, 3, spec.accent2)
        g.rect(cx - 4, 14, cx - 3, 15, OUTLINE)
        g.rect(cx + 3, 16, cx + 4, 17, OUTLINE)
        # Playful pink tongue
        g.ellipse(cx + 1, 24, 3.0, 3.6, spec.accent1)
        g.vline(cx + 1, 22, 26, spec.accent1_sh)

    elif arch == "sky_sprite":
        cy = 19
        # Oversized ears (right ear notched!)
        g.ellipse(cx - 8, 10, 4.2, 7.6, spec.body)
        g.ellipse(cx - 8, 10, 2.2, 4.8, spec.accent1)
        g.ellipse(cx + 8, 10, 4.2, 7.6, spec.body)
        g.ellipse(cx + 8, 10, 2.2, 4.8, spec.accent1)
        g.rect(cx + 9, 7, cx + 13, 10, None)
        g.set(cx + 8, 8, None)
        g.ellipse(cx, 26, 6.4, 4.2, spec.body)
        g.ellipse(cx, 27, 3.4, 2.6, spec.accent2)
        draw_shaded_sphere(g, cx, cy, 8.2, 7.0, spec.body, spec.body_hi, spec.body_sh)
        draw_eyes(g, cx, cy - 2, spec, "idle", spread=4, tall=4, wide=2)
        draw_cheeks(g, cx, cy + 2, spec.cheek, spread=6)
        draw_mouth(g, cx, cy + 3, "happy")

    elif arch == "meadow_hamster":
        cy = 19
        g.disc(cx - 7, 9, 3, spec.body)
        g.disc(cx - 7, 9, 1, spec.accent2)
        g.disc(cx + 7, 9, 3, spec.body)
        g.disc(cx + 7, 9, 1, spec.accent2)
        draw_shaded_sphere(g, cx, cy + 1, 10.4, 9.6, spec.body, spec.body_hi, spec.body_sh)
        g.vline(cx, 9, 13, spec.accent3)
        g.ellipse(cx, 24, 7.2, 5.2, spec.accent1)
        g.ellipse(cx - 4, 20, 4.0, 3.0, spec.accent1)
        g.ellipse(cx + 4, 20, 4.0, 3.0, spec.accent1)
        g.rect(cx - 1, 18, cx + 1, 19, spec.accent2)
        draw_eyes(g, cx, 14, spec, "idle", spread=4, tall=3, wide=2)
        draw_cheeks(g, cx, 19, spec.cheek, spread=7)

    elif arch == "tech_exec":
        g.triangle(cx, 20, cx - 9, 29, cx + 9, 29, spec.body)
        g.hline(cx - 6, cx + 6, 23, spec.accent3)
        g.ellipse(cx, 15, 9.6, 7.8, spec.accent1)
        g.ellipse(cx - 9, 20, 3.0, 3.0, spec.accent1)
        g.ellipse(cx + 9, 20, 3.0, 3.0, spec.accent1)
        g.ellipse(cx, 17, 6.6, 6.0, spec.extra["skin"])
        g.rect(cx - 7, 9, cx + 7, 13, spec.accent1)
        g.hline(cx - 6, cx + 6, 9, tint(spec.accent1, 0.35))
        draw_eyes(g, cx, 15, spec, "idle", spread=4, tall=3, wide=2)
        draw_cheeks(g, cx, 19, spec.cheek, spread=5)
        # Sleek cyan side visor
        g.rect(cx, 8, cx + 10, 13, spec.accent2)
        g.hline(cx + 1, cx + 9, 8, WHITE)
        g.hline(cx + 1, cx + 9, 13, spec.accent2_sh)

    elif arch == "jester_trickster":
        cy = 19
        draw_shaded_sphere(g, cx, cy, 8.6, 8.2, spec.body, spec.body_hi, spec.body_sh)
        # Wide split purple/crimson jester hat + bells
        g.triangle(cx, 9, cx - 13, 6, cx - 5, 14, spec.accent1)
        g.set(cx - 7, 9, spec.extra["dot"])
        g.disc(cx - 12, 8, 2, spec.accent3)
        g.triangle(cx, 9, cx + 13, 6, cx + 5, 14, spec.accent2)
        g.set(cx + 7, 9, spec.extra["dot"])
        g.disc(cx + 12, 8, 2, spec.accent3)
        g.rect(cx - 8, 9, cx, 13, spec.accent1)
        g.rect(cx + 1, 9, cx + 8, 13, spec.accent2)
        g.hline(cx - 8, cx + 8, 13, spec.accent3)
        # Big red bow tie
        g.triangle(cx, 27, cx - 7, 24, cx - 7, 29, spec.accent2)
        g.triangle(cx, 27, cx + 7, 24, cx + 7, 29, spec.accent2)
        g.rect(cx - 1, 26, cx + 1, 28, spec.accent3)
        draw_eyes(g, cx, 16, spec, "idle", spread=4, tall=4, wide=2)
        draw_cheeks(g, cx, 21, spec.cheek, spread=6)

    elif arch == "bandit_mouse":
        g.triangle(cx, 20, cx - 11, 29, cx + 11, 29, spec.accent1)
        g.disc(cx - 8, 16, 3, spec.body)
        g.disc(cx - 8, 16, 1, spec.extra["ear_pink"])
        g.disc(cx + 8, 16, 3, spec.body)
        g.disc(cx + 8, 16, 1, spec.extra["ear_pink"])
        draw_shaded_sphere(g, cx, 19, 7.2, 6.4, spec.body, spec.body_hi, spec.body_sh)
        # Tall crimson wide-brimmed fedora
        g.hline(cx - 13, cx + 13, 13, spec.accent1)
        g.hline(cx - 12, cx + 12, 14, spec.accent1_sh)
        g.rect(cx - 7, 5, cx + 7, 12, spec.accent1)
        g.hline(cx - 7, cx + 7, 10, spec.accent2)
        g.hline(cx - 7, cx + 7, 11, spec.accent2)
        draw_mini_star(g, cx, 10, GOLD_HI)
        draw_eyes(g, cx, 17, spec, "idle", spread=4, tall=3, wide=2)
        g.ring(cx + 4, 18, 2, spec.accent3)
        g.set(cx + 3, 17, WHITE)

    elif arch == "silk_weaver":
        g.triangle(cx, 21, cx - 9, 29, cx + 9, 29, spec.body)
        g.rect(cx - 8, 23, cx + 8, 25, spec.accent3)
        g.hline(cx - 7, cx + 7, 25, spec.accent2)
        draw_shaded_sphere(g, cx, 17, 8.0, 7.2, spec.body, spec.body_hi, spec.body_sh)
        # Curved golden horns & leafy crown
        g.triangle(cx - 6, 11, cx - 3, 11, cx - 9, 3, spec.accent2)
        g.triangle(cx + 6, 11, cx + 3, 11, cx + 9, 3, spec.accent2)
        g.rect(cx - 7, 10, cx + 7, 11, spec.extra["leaf"])
        # Shaggy white tuft bangs
        g.rect(cx - 7, 12, cx + 7, 15, spec.accent1)
        g.triangle(cx - 4, 15, cx, 15, cx - 2, 19, spec.accent1)
        g.triangle(cx + 1, 15, cx + 5, 15, cx + 3, 19, spec.accent1)
        draw_eyes(g, cx, 17, spec, "idle", spread=4, tall=3, wide=2)
        draw_cheeks(g, cx, 21, spec.cheek, spread=5)

    elif arch == "chef_fry":
        draw_shaded_sphere(g, cx, 21, 9.2, 8.2, spec.body, spec.body_hi, spec.body_sh)
        g.rect(cx - 6, 24, cx + 6, 29, spec.accent1)
        g.hline(cx - 6, cx + 6, 24, spec.accent2)
        # Tall pleated white chef toque!
        g.rect(cx - 7, 9, cx + 7, 14, spec.accent1)
        g.hline(cx - 7, cx + 7, 14, spec.accent1_sh)
        g.disc(cx - 4, 7, 4, spec.accent1)
        g.disc(cx, 6, 4, spec.accent1)
        g.disc(cx + 4, 7, 4, spec.accent1)
        g.vline(cx - 3, 5, 12, spec.accent1_sh)
        g.vline(cx + 3, 5, 12, spec.accent1_sh)
        draw_eyes(g, cx, 16, spec, "idle", spread=4, tall=3, wide=2)
        draw_cheeks(g, cx, 20, spec.cheek, spread=6)
        draw_mouth(g, cx, 21, "happy")

    elif arch == "cyclops_scout":
        cy = 19
        draw_shaded_sphere(g, cx, cy, 10.0, 9.6, spec.body, spec.body_hi, spec.body_sh)
        g.line(cx - 2, 10, cx - 5, 4, spec.accent2)
        g.line(cx + 2, 10, cx + 5, 4, spec.accent2)
        g.set(cx - 6, 4, spec.accent2)
        g.set(cx + 6, 4, spec.accent2)
        # Huge iconic centered single eye!
        g.ellipse(cx, cy - 1, 5.8, 5.2, spec.accent1)
        g.ellipse(cx, cy - 1, 3.8, 3.6, spec.eye_accent)
        g.ellipse(cx, cy - 1, 2.2, 2.2, spec.eye)
        g.rect(cx - 2, cy - 3, cx - 1, cy - 2, WHITE)
        g.set(cx + 2, cy + 1, WHITE)
        draw_cheeks(g, cx, cy + 5, spec.cheek, spread=7)

    elif arch == "cap_shroom":
        draw_shaded_sphere(g, cx, 22, 7.6, 7.0, spec.body, spec.body_hi, spec.body_sh)
        # Giant overhanging spotted mushroom cap built on sub-grid
        cap = Grid(PORTRAIT_W, PORTRAIT_H)
        cap.ellipse(cx, 13, 13.4, 8.4, spec.accent1)
        cap.rect(cx - 14, 17, cx + 14, 23, None)
        cap.hline(cx - 13, cx + 13, 16, spec.accent1_sh)
        cap.hline(cx - 11, cx + 11, 17, spec.accent3)
        cap.disc(cx - 7, 12, 3, spec.accent2)
        cap.disc(cx + 7, 12, 3, spec.accent2)
        cap.disc(cx, 8, 3, spec.accent2)
        cap.set(cx - 7, 11, tint(spec.accent2, 0.35))
        cap.set(cx, 7, tint(spec.accent2, 0.35))
        g.paste(cap, 0, 0)
        draw_eyes(g, cx, 19, spec, "idle", spread=4, tall=4, wide=2)
        draw_cheeks(g, cx, 24, spec.cheek, spread=5)
        draw_mouth(g, cx, 25, "happy")

    elif arch == "boulder_buddy":
        cy = 18
        g.rect(cx - 9, cy - 9, cx + 9, cy + 9, spec.body)
        g.rect(cx - 11, cy - 5, cx + 11, cy + 6, spec.body)
        g.rect(cx - 6, cy - 11, cx + 6, cy + 10, spec.body)
        g.triangle(cx - 9, cy - 9, cx, cy - 11, cx - 10, cy - 2, spec.accent2)
        g.triangle(cx + 9, cy + 9, cx, cy + 10, cx + 10, cy + 1, spec.body_sh)
        # Mossy green headband + gold center emblem
        g.rect(cx - 10, cy - 7, cx + 10, cy - 4, spec.accent1)
        g.hline(cx - 10, cx + 10, cy - 4, spec.accent1_sh)
        g.rect(cx - 2, cy - 7, cx + 2, cy - 4, spec.accent3)
        draw_eyes(g, cx, cy - 1, spec, "idle", spread=4, tall=4, wide=2)
        g.line(cx - 6, cy - 3, cx - 2, cy - 1, OUTLINE)
        g.line(cx + 6, cy - 3, cx + 2, cy - 1, OUTLINE)

    elif arch == "fighter_joe":
        g.rect(cx - 7, 24, cx + 7, 29, spec.accent3)
        draw_shaded_sphere(g, cx, 19, 7.2, 6.4, spec.body, spec.body_hi, spec.body_sh)
        # Spiky pale-gold hair
        g.rect(cx - 7, 10, cx + 7, 14, spec.accent1)
        g.triangle(cx - 9, 13, cx - 3, 11, cx - 10, 4, spec.accent1)
        g.triangle(cx - 4, 11, cx + 1, 11, cx - 2, 3, spec.accent1)
        g.triangle(cx, 11, cx + 5, 11, cx + 3, 3, spec.accent1)
        g.triangle(cx + 3, 12, cx + 9, 13, cx + 10, 4, spec.accent1)
        # Crimson headband + flying tails
        g.rect(cx - 7, 12, cx + 7, 14, spec.accent2)
        g.line(cx - 7, 13, cx - 13, 10, spec.accent2)
        g.line(cx - 7, 14, cx - 13, 16, spec.accent2_sh)
        draw_eyes(g, cx, 17, spec, "idle", spread=4, tall=3, wide=2)
        draw_cheeks(g, cx, 21, spec.cheek, spread=5)

    elif arch == "star_hero":
        # Scarlet cape shoulders + giant 5-point golden star mask!
        g.triangle(cx, 20, cx - 12, 29, cx + 12, 29, spec.accent2)
        g.rect(cx - 5, 23, cx + 5, 29, spec.body)
        cy = 16
        g.disc(cx, cy, 7, spec.accent1)
        g.triangle(cx - 4, cy - 4, cx + 4, cy - 4, cx, 3, spec.accent1)
        g.triangle(cx - 4, cy - 4, cx - 4, cy + 3, 3, cy - 2, spec.accent1)
        g.triangle(cx + 4, cy - 4, cx + 4, cy + 3, 29, cy - 2, spec.accent1)
        g.triangle(cx - 6, cy + 3, cx, cy + 3, cx - 8, cy + 9, spec.accent1_sh)
        g.triangle(cx + 6, cy + 3, cx, cy + 3, cx + 8, cy + 9, spec.accent1_sh)
        g.rect(cx - 6, cy - 2, cx + 6, cy + 1, spec.accent3)
        draw_eyes(g, cx, cy - 2, spec, "idle", spread=4, tall=3, wide=2)

    elif arch == "fox_sprite":
        cy = 19
        # Tall pointed ears with dark tips
        g.triangle(cx - 9, 14, cx - 2, 11, cx - 10, 3, spec.body)
        g.triangle(cx + 9, 14, cx + 2, 11, cx + 10, 3, spec.body)
        g.triangle(cx - 7, 13, cx - 4, 11, cx - 8, 6, spec.accent1)
        g.triangle(cx + 7, 13, cx + 4, 11, cx + 8, 6, spec.accent1)
        g.rect(cx - 10, 3, cx - 8, 6, spec.accent2)
        g.rect(cx + 8, 3, cx + 10, 6, spec.accent2)
        draw_shaded_sphere(g, cx, cy, 9.4, 8.8, spec.body, spec.body_hi, spec.body_sh)
        g.ellipse(cx, 23, 6.2, 4.2, spec.accent1)
        g.set(cx, 21, spec.accent2)
        g.set(cx - 1, 22, spec.accent2)
        g.set(cx + 1, 22, spec.accent2)
        draw_eyes(g, cx, 16, spec, "idle", spread=4, tall=4, wide=2)
        draw_cheeks(g, cx, 20, spec.cheek, spread=7)

    elif arch == "night_owl":
        cy = 18
        g.ellipse(cx - 10, 22, 3.2, 6.0, spec.accent3)
        g.ellipse(cx + 10, 22, 3.2, 6.0, spec.accent3)
        draw_shaded_sphere(g, cx, cy, 9.6, 10.6, spec.body, spec.body_hi, spec.body_sh)
        g.triangle(cx - 8, 10, cx - 2, 8, cx - 10, 3, spec.accent3)
        g.triangle(cx + 8, 10, cx + 2, 8, cx + 10, 3, spec.accent3)
        g.ellipse(cx, 24, 6.6, 5.2, spec.accent1)
        for bx in (cx - 3, cx, cx + 3):
            g.set(bx, 23, spec.accent1_sh)
            g.set(bx, 26, spec.accent1_sh)
        draw_eyes(g, cx, 13, spec, "idle", spread=4, tall=4, wide=2)
        g.line(cx - 7, 11, cx - 2, 12, spec.accent2)
        g.line(cx + 7, 11, cx + 2, 12, spec.accent2)
        g.triangle(cx - 3, 18, cx + 3, 18, cx, 22, spec.accent2)

    elif arch == "ocean_sunfish":
        cy = 19
        # Tall dorsal crest + pectoral fins
        g.triangle(cx - 4, 11, cx + 4, 11, cx - 3, 3, spec.accent3)
        g.ellipse(cx - 11, 21, 3.0, 2.4, spec.accent3)
        g.ellipse(cx + 11, 21, 3.0, 2.4, spec.accent3)
        draw_shaded_sphere(g, cx, cy, 10.2, 9.2, spec.body, spec.body_hi, spec.body_sh)
        g.ellipse(cx, 25, 6.8, 3.0, spec.accent2)
        draw_eyes(g, cx, 15, spec, "idle", spread=5, tall=4, wide=2)
        draw_cheeks(g, cx, 20, spec.cheek, spread=7)
        g.ellipse(cx, 21, 4.2, 2.6, spec.accent1)
        g.hline(cx - 3, cx + 3, 21, spec.accent1_sh)
        g.disc(26, 7, 2, spec.accent2)
        g.set(25, 6, WHITE)

    elif arch == "canvas_painter":
        g.triangle(cx, 22, cx - 8, 29, cx + 8, 29, spec.body)
        g.rect(cx - 2, 23, cx + 2, 25, spec.accent3)
        # Brunette bob + peach face
        g.ellipse(cx, 17, 8.6, 7.2, spec.accent1)
        g.ellipse(cx, 19, 6.2, 5.4, spec.accent2)
        g.rect(cx - 7, 11, cx + 7, 15, spec.accent1)
        # Angled forest-green beret
        g.ellipse(cx - 1, 9, 9.6, 3.8, spec.extra["beret"])
        g.hline(cx - 8, cx + 5, 12, spec.extra["beret_sh"])
        g.vline(cx - 2, 3, 5, spec.extra["beret_sh"])
        # Paintbrush tip at right
        g.vline(27, 16, 28, spec.extra["brush"])
        g.rect(26, 12, 28, 16, spec.accent3)
        draw_eyes(g, cx, 17, spec, "idle", spread=4, tall=3, wide=2)
        draw_cheeks(g, cx, 21, spec.cheek, spread=5)

    elif arch == "ruby_fairy":
        # Pearly wings + dress + berry-pink hair + giant crimson bow!
        g.ellipse(cx - 11, 21, 4.0, 3.4, spec.accent3)
        g.ellipse(cx + 11, 21, 4.0, 3.4, spec.accent3)
        g.triangle(cx, 22, cx - 7, 29, cx + 7, 29, spec.accent1)
        g.ellipse(cx, 18, 8.4, 6.8, spec.accent2)
        g.ellipse(cx, 20, 6.0, 5.0, spec.extra["skin"])
        g.rect(cx - 7, 13, cx + 7, 16, spec.accent2)
        # Giant crimson bow
        g.triangle(cx, 9, cx - 10, 4, cx - 10, 13, spec.accent1)
        g.triangle(cx, 9, cx + 10, 4, cx + 10, 13, spec.accent1)
        g.disc(cx, 9, 2, spec.accent1_sh)
        draw_eyes(g, cx, 18, spec, "idle", spread=4, tall=3, wide=2)
        draw_cheeks(g, cx, 22, spec.cheek, spread=5)

    elif arch == "frost_buddy":
        # Snowman chest + round snow head + red ribbed winter hat + carrot nose
        draw_shaded_sphere(g, cx, 27, 9.2, 4.6, spec.body, spec.body_hi, spec.extra["ice_sh"])
        g.set(cx, 26, spec.accent3)
        draw_shaded_sphere(g, cx, 18, 8.0, 7.0, spec.body, spec.body_hi, spec.extra["ice_sh"])
        g.rect(cx - 7, 5, cx + 7, 12, spec.accent1)
        g.hline(cx - 8, cx + 8, 12, spec.accent1_sh)
        g.hline(cx - 7, cx + 7, 9, WHITE)
        draw_eyes(g, cx, 16, spec, "idle", spread=4, tall=3, wide=2)
        draw_cheeks(g, cx, 20, spec.cheek, spread=6)
        # Bright orange carrot nose!
        g.triangle(cx - 1, 18, cx + 6, 19, cx - 1, 21, spec.accent2)

    autoline(g, OUTLINE)
    return g


def build_contact_sheet(out_path: str) -> None:
    """Create a labeled contact sheet of all 39 canonical Kirby portraits."""
    cols = 8
    rows = (len(CAST_SPECS) + cols - 1) // cols
    cell_w, cell_h = 156, 174
    canvas = Image.new("RGBA", (cols * cell_w + 16, rows * cell_h + 16), (255, 248, 242, 255))
    draw = ImageDraw.Draw(canvas)

    for idx, spec in enumerate(CAST_SPECS):
        r, c = divmod(idx, cols)
        x0 = 8 + c * cell_w
        y0 = 8 + r * cell_h
        # Soft pastel card backdrop
        draw.rounded_rectangle(
            [x0 + 4, y0 + 4, x0 + cell_w - 4, y0 + cell_h - 4],
            radius=12,
            fill=(248, 240, 252, 255),
            outline=(216, 198, 228, 255),
            width=2,
        )
        p_path = os.path.join(CAST_DIR, spec.id, "portrait.png")
        p_img = Image.open(p_path).convert("RGBA")
        canvas.alpha_composite(p_img, (x0 + (cell_w - 128) // 2, y0 + 8))
        name_label = f"{spec.slot:02d} {spec.name}"
        slug_label = spec.id
        draw.text((x0 + 10, y0 + 140), name_label, fill=(52, 34, 68, 255))
        draw.text((x0 + 10, y0 + 154), slug_label, fill=(124, 102, 144, 255))

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    canvas.save(out_path, format="PNG")
    print(f"Contact sheet saved -> {out_path} ({canvas.size[0]}x{canvas.size[1]})")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate all 39 canonical Kirby cast sprites.")
    parser.add_argument("--contact-sheet", default="", help="Optional output path for 39-portrait contact sheet PNG")
    args = parser.parse_args()

    # Remove stale non-canonical folders in CAST_DIR so only the 39 canonical slugs exist
    valid_ids = {s.id for s in CAST_SPECS}
    os.makedirs(CAST_DIR, exist_ok=True)
    for entry in os.listdir(CAST_DIR):
        full = os.path.join(CAST_DIR, entry)
        if os.path.isdir(full) and entry not in valid_ids:
            shutil.rmtree(full)

    print(f"Generating {len(CAST_SPECS)} canonical Kirby cast sprites (scale={SCALE}x)...")
    for spec in CAST_SPECS:
        char_dir = os.path.join(CAST_DIR, spec.id)
        os.makedirs(char_dir, exist_ok=True)

        portrait = render_portrait(spec)
        p_path = portrait.save(os.path.join(char_dir, "portrait.png"), scale=SCALE)

        sheet = render_sheet(spec)
        s_path = sheet.save(os.path.join(char_dir, "sheet.png"), scale=SCALE)

        print(f"  [{spec.slot:02d}] {spec.id:20s} ({spec.name:18s}) -> portrait={os.path.basename(p_path)} (128x128), sheet={os.path.basename(s_path)} (936x128)")

    if args.contact_sheet:
        build_contact_sheet(args.contact_sheet)

    print(f"Done: {len(CAST_SPECS)} cast characters generated in {CAST_DIR}")


if __name__ == "__main__":
    main()
