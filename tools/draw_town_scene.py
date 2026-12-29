#!/usr/bin/env python3
"""Procedural outdoor Waddle Dee Town & Green Greens pixel-art generator.

Generates 18 lush outdoor Kirby Dream Land pixel-art assets into
`public/assets/town/` at 4x Image.NEAREST scale (RGBA PNGs) sharing the
cohesive warm-plum 1px outline `(44, 30, 56)`.
"""
from __future__ import annotations

import math
import os
from typing import Callable, Dict, Tuple

from pixel_art import (
    OUTLINE,
    SCALE,
    TOWN_DIR,
    Grid,
    autoline,
    draw_mini_star,
    hex_rgb,
    mix,
    shade,
    tint,
)

# ---------------------------------------------------------------------------
# Waddle Dee Town / Green Greens Daylight Pastel Palette
# ---------------------------------------------------------------------------
PAL = {
    # Bright Dream Land Sky & Sunlit Clouds
    "sky_top": hex_rgb("#8BD8FF"),
    "sky_upper": hex_rgb("#9EE1FF"),
    "sky_mid": hex_rgb("#B6EAFF"),
    "sky_low": hex_rgb("#D4F3FF"),
    "cloud": hex_rgb("#FFFFFF"),
    "cloud_warm": hex_rgb("#FFFDF6"),
    "cloud_sh": hex_rgb("#CFEAFA"),

    # Green Greens Grass & Rolling Checkered Hills
    "grass_base": hex_rgb("#7EE081"),
    "grass_alt": hex_rgb("#68CC6E"),
    "grass_hi": hex_rgb("#A2F29E"),
    "grass_sh": hex_rgb("#48A856"),
    "grass_deep": hex_rgb("#358246"),
    "hill_far_a": hex_rgb("#8EE09C"),
    "hill_far_b": hex_rgb("#7DD48E"),
    "hill_mid_a": hex_rgb("#64CA74"),
    "hill_mid_b": hex_rgb("#7CE088"),
    "hill_near_a": hex_rgb("#4EBA62"),
    "hill_near_b": hex_rgb("#62CC72"),

    # Waddle Dee Town Cobblestone Plaza
    "plaza_a": hex_rgb("#F7E3C6"),
    "plaza_b": hex_rgb("#EBCDA6"),
    "plaza_hi": hex_rgb("#FFF5E4"),
    "plaza_grout": hex_rgb("#D8B388"),
    "plaza_sh": hex_rgb("#C49B6E"),

    # Warm Village Woods & Bark
    "wood_hi": hex_rgb("#F4D4A8"),
    "wood": hex_rgb("#DFB07C"),
    "wood_sh": hex_rgb("#BA8250"),
    "wood_deep": hex_rgb("#8E5B34"),
    "bark_hi": hex_rgb("#D49460"),
    "bark": hex_rgb("#B67444"),
    "bark_sh": hex_rgb("#8A502C"),
    "bark_deep": hex_rgb("#66381E"),

    # Kirby Pink, Rose & Berry Accents
    "pink_hi": hex_rgb("#FFD6E6"),
    "pink": hex_rgb("#FF9EC4"),
    "pink_mid": hex_rgb("#F47CA8"),
    "pink_sh": hex_rgb("#D65688"),
    "pink_deep": hex_rgb("#B23C6A"),

    # Mint Leaf & Clover
    "mint_hi": hex_rgb("#C8F8E6"),
    "mint": hex_rgb("#8CE8C8"),
    "mint_sh": hex_rgb("#58C2A0"),
    "mint_deep": hex_rgb("#38987A"),

    # Sky, Aqua & Fountain Water
    "water_hi": hex_rgb("#E0FAFF"),
    "water": hex_rgb("#7CE0FF"),
    "water_sh": hex_rgb("#48B2E8"),
    "pad_sky": hex_rgb("#BBEAFF"),
    "pad_sky_sh": hex_rgb("#84CEFA"),

    # Warp Star Gold & Warm Lantern Glow
    "gold_hi": hex_rgb("#FFF7BA"),
    "gold": hex_rgb("#FFD54F"),
    "gold_mid": hex_rgb("#F6B830"),
    "gold_sh": hex_rgb("#CC8A1C"),

    # Cream, Lilac, Coral, Apples & Café Treats
    "cream_hi": hex_rgb("#FFFFFF"),
    "cream": hex_rgb("#FFF9ED"),
    "cream_sh": hex_rgb("#E4D5BC"),
    "lilac_hi": hex_rgb("#F0E0FF"),
    "lilac": hex_rgb("#D2AEFA"),
    "lilac_sh": hex_rgb("#A276D4"),
    "apple_hi": hex_rgb("#FF96A4"),
    "apple": hex_rgb("#EE3E54"),
    "apple_sh": hex_rgb("#B62038"),
    "roof_orange": hex_rgb("#F59656"),
    "roof_orange_sh": hex_rgb("#CC6A32"),
    "cottage_wall": hex_rgb("#FFF4DE"),
    "cottage_sh": hex_rgb("#DEC8A6"),
    "choco": hex_rgb("#6E4234"),
    "choco_sh": hex_rgb("#4A2A22"),
    "bronze": hex_rgb("#C99252"),
    "bronze_sh": hex_rgb("#8E5E2C"),
}


def draw_warp_star(g: Grid, cx: int, cy: int, radius: int = 5) -> None:
    """Draw a chunky, gleaming 5-point Warp Star centered at (cx, cy)."""
    # 5 outer vertices + 5 inner vertices rasterized as triangles
    pts = []
    inner_r = max(2.0, radius * 0.45)
    for i in range(10):
        ang = -math.pi / 2 + i * (math.pi / 5)
        r = radius if i % 2 == 0 else inner_r
        pts.append((int(round(cx + math.cos(ang) * r)), int(round(cy + math.sin(ang) * r))))
    for i in range(10):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % 10]
        g.triangle(cx, cy, x1, y1, x2, y2, PAL["gold"])
    # Warm lower-right shade & crisp upper-left sparkle highlight
    g.hline(cx - 2, cx + 2, cy + 1, PAL["gold_mid"])
    g.set(cx + 1, cy + 2, PAL["gold_sh"])
    g.set(cx - 1, cy + 2, PAL["gold_mid"])
    g.set(cx, cy - 2, PAL["gold_hi"])
    g.set(cx - 1, cy - 1, PAL["gold_hi"])
    g.set(cx, cy - 1, PAL["cream_hi"])


def draw_flower_dot(g: Grid, x: int, y: int, petal: Tuple[int, int, int], center: Tuple[int, int, int]) -> None:
    """Draw a tiny 3x3 Dream Land daisy/blossom."""
    g.set(x, y - 1, petal)
    g.set(x, y + 1, petal)
    g.set(x - 1, y, petal)
    g.set(x + 1, y, petal)
    g.set(x, y, center)


def draw_tiny_cottage(
    g: Grid,
    cx: int,
    base_y: int,
    roof_col: Tuple[int, int, int],
    roof_sh: Tuple[int, int, int],
) -> None:
    """Draw a miniature rounded Waddle Dee Town dome cottage on the distant ridge."""
    # Cream wall cylinder
    g.rect(cx - 4, base_y - 4, cx + 4, base_y, PAL["cottage_wall"])
    g.vline(cx + 4, base_y - 4, base_y, PAL["cottage_sh"])
    g.hline(cx - 4, cx + 4, base_y, PAL["cottage_sh"])
    # Cozy doorway & glowing windows
    g.rect(cx - 1, base_y - 2, cx, base_y, PAL["wood_deep"])
    g.set(cx - 3, base_y - 2, PAL["gold_hi"])
    g.set(cx + 2, base_y - 2, PAL["gold_hi"])
    # Rounded mushroom-dome roof
    g.ellipse(cx, base_y - 5, 5.5, 3.0, roof_col)
    g.hline(cx - 5, cx + 5, base_y - 4, roof_sh)
    g.hline(cx - 2, cx + 1, base_y - 7, tint(roof_col, 0.35))
    # Tiny chimney + smoke puff
    g.rect(cx + 2, base_y - 9, cx + 3, base_y - 7, PAL["cottage_sh"])
    g.set(cx + 3, base_y - 10, PAL["cloud"])
    g.set(cx + 4, base_y - 11, PAL["cloud_sh"])


# ---------------------------------------------------------------------------
# 1. Panoramic Sky & Green Greens Hills Backdrop (320x46 -> 1280x184)
# ---------------------------------------------------------------------------
def draw_sky_hills_backdrop() -> Grid:
    """Full panoramic outdoor Kirby sky horizon (320x46 -> 1280x184)."""
    w, h = 320, 46
    g = Grid(w, h)

    # Smooth pastel Dream Land sky gradient (#8BD8FF -> #D4F3FF)
    for y in range(h):
        t = min(1.0, y / 34.0)
        col = mix(PAL["sky_top"], PAL["sky_low"], t)
        g.hline(0, w - 1, y, col)

    # Tiny hovering sunlit stars twinkling in the upper Dream Land sky
    for sx, sy, big in (
        (16, 5, False), (52, 4, True), (98, 7, False), (144, 4, False),
        (182, 6, True), (254, 5, False), (294, 4, True), (311, 9, False),
    ):
        if big:
            g.set(sx, sy - 1, PAL["gold_hi"])
            g.set(sx, sy + 1, PAL["gold_hi"])
            g.set(sx - 1, sy, PAL["gold_hi"])
            g.set(sx + 1, sy, PAL["gold_hi"])
            g.set(sx, sy, PAL["cream_hi"])
        else:
            g.set(sx, sy, PAL["gold_hi"])

    # Fluffy sunlit clouds floating peacefully across the panorama
    cloud_clusters = [
        (26, 13, [(0, 0, 5), (6, -2, 6), (13, 0, 5), (-6, 1, 4)]),
        (108, 10, [(0, 0, 6), (7, -1, 5), (-6, 1, 4), (13, 1, 4)]),
        (166, 14, [(0, 0, 4), (5, -1, 5), (10, 0, 4)]),
        (266, 11, [(0, 0, 6), (7, -2, 6), (14, 0, 5), (-6, 1, 4)]),
    ]
    for base_x, base_y, puffs in cloud_clusters:
        # Soft cloud shadow underside first
        for ox, oy, r in puffs:
            g.ellipse(base_x + ox, base_y + oy + 2, r + 0.5, max(2.2, r * 0.55), PAL["cloud_sh"])
        # Main fluffy white puffs
        for ox, oy, r in puffs:
            g.ellipse(base_x + ox, base_y + oy, r, max(2.2, r * 0.62), PAL["cloud"])
        # Warm bright top highlights
        for ox, oy, r in puffs[:2]:
            g.hline(base_x + ox - r // 2, base_x + ox + r // 2, base_y + oy - int(r * 0.45), PAL["cloud_warm"])

    # Far pastel mint-green rolling hills
    far_hills = [
        (36, 40, 52, 16),
        (124, 38, 62, 17),
        (214, 41, 54, 15),
        (292, 38, 56, 17),
    ]
    for cx, cy, rx, ry in far_hills:
        g.ellipse(cx, cy, rx, ry, PAL["hill_far_a"])
    for y in range(20, h):
        for x in range(w):
            if g.get(x, y)[:3] == PAL["hill_far_a"] and ((x // 5) + (y // 5)) % 2 == 0:
                g.set(x, y, PAL["hill_far_b"])

    # Distant twinkling Fountain of Dreams spire in center-right horizon (x=220..244)
    fx = 230
    # Shimmering aqua misty halo behind the fountain
    g.ellipse(fx, 29, 13, 6, PAL["water_hi"])
    # Pink-and-cream marble tiered base & twin side pillars
    g.rect(fx - 10, 27, fx + 10, 34, PAL["cream"])
    g.rect(fx - 10, 32, fx + 10, 34, PAL["pink_hi"])
    g.hline(fx - 11, fx + 11, 27, PAL["gold"])
    g.hline(fx - 10, fx + 10, 28, PAL["pink_sh"])
    # Arched waterfall cascade
    g.rect(fx - 5, 29, fx + 5, 34, PAL["water"])
    g.vline(fx - 2, 29, 34, PAL["water_hi"])
    g.vline(fx + 2, 29, 34, PAL["water_hi"])
    # Central pink-and-gold spire tower
    g.rect(fx - 4, 17, fx + 4, 27, PAL["cream"])
    g.vline(fx + 4, 17, 27, PAL["pink_hi"])
    g.rect(fx - 2, 20, fx + 2, 25, PAL["pink_hi"])
    g.vline(fx, 20, 25, PAL["water"])
    # Soaring rose-pink conical spire roof
    g.triangle(fx - 6, 17, fx + 6, 17, fx, 7, PAL["pink"])
    g.triangle(fx, 17, fx + 6, 17, fx, 7, PAL["pink_mid"])
    g.line(fx - 5, 16, fx, 8, PAL["pink_hi"])
    # Flanking turret spires
    g.rect(fx - 9, 21, fx - 7, 27, PAL["cream"])
    g.triangle(fx - 10, 21, fx - 6, 21, fx - 8, 16, PAL["pink_mid"])
    g.rect(fx + 7, 21, fx + 9, 27, PAL["cream"])
    g.triangle(fx + 6, 21, fx + 10, 21, fx + 8, 16, PAL["pink_mid"])
    # Gleaming Star Rod finial & twinkling sparkles atop the Fountain of Dreams!
    g.vline(fx, 4, 7, PAL["gold"])
    g.set(fx, 3, PAL["cream_hi"])
    g.set(fx - 1, 4, PAL["gold_hi"])
    g.set(fx + 1, 4, PAL["gold_hi"])
    g.set(fx - 5, 6, PAL["gold_hi"])
    g.set(fx + 6, 8, PAL["gold_hi"])
    g.set(fx + 4, 3, PAL["cream_hi"])

    # Cozy Waddle Dee Town cottages nestled along the far hills!
    draw_tiny_cottage(g, 74, 28, PAL["roof_orange"], PAL["roof_orange_sh"])
    draw_tiny_cottage(g, 92, 26, PAL["pink_mid"], PAL["pink_sh"])
    draw_tiny_cottage(g, 110, 29, PAL["mint_sh"], PAL["mint_deep"])
    draw_tiny_cottage(g, 278, 27, PAL["roof_orange"], PAL["roof_orange_sh"])
    draw_tiny_cottage(g, 296, 29, PAL["pink_mid"], PAL["pink_sh"])
    # Tiny distant round trees beside cottages
    for tx, ty in ((62, 28), (121, 29), (266, 28), (308, 30)):
        g.vline(tx, ty - 2, ty, PAL["bark_sh"])
        g.disc(tx, ty - 4, 2, PAL["grass_sh"])
        g.set(tx - 1, ty - 5, PAL["grass_hi"])

    # Mid iconic Green Greens rounded checkered hills
    mid_hills = [
        (12, 46, 44, 17),
        (84, 47, 50, 16),
        (166, 44, 58, 18),
        (256, 47, 46, 15),
        (312, 46, 42, 16),
    ]
    for cx, cy, rx, ry in mid_hills:
        g.ellipse(cx, cy, rx, ry, PAL["hill_mid_a"])
    # Classic Green Greens 4x4 checkerboard meadow texture!
    for y in range(24, h):
        for x in range(w):
            if g.get(x, y)[:3] == PAL["hill_mid_a"] and ((x // 4) + (y // 4)) % 2 == 0:
                g.set(x, y, PAL["hill_mid_b"])

    # Foreground lush rounded grass mounds along bottom edge so it blends seamlessly with grass_tile
    near_hills = [
        (48, 50, 42, 12),
        (132, 51, 46, 11),
        (218, 50, 44, 12),
        (288, 51, 42, 11),
    ]
    for cx, cy, rx, ry in near_hills:
        g.ellipse(cx, cy, rx, ry, PAL["hill_near_a"])
    for y in range(34, h):
        for x in range(w):
            if g.get(x, y)[:3] == PAL["hill_near_a"] and ((x // 4) + (y // 4)) % 2 == 0:
                g.set(x, y, PAL["hill_near_b"])

    # Sunlit hill-crest highlights (1px rim along green/sky transitions)
    for y in range(18, h - 1):
        for x in range(w):
            cur = g.get(x, y)[:3]
            above = g.get(x, y - 1)[:3]
            if cur in (PAL["hill_mid_a"], PAL["hill_mid_b"]) and above not in (
                PAL["hill_mid_a"], PAL["hill_mid_b"], PAL["hill_near_a"], PAL["hill_near_b"], PAL["grass_hi"]
            ):
                g.set(x, y, PAL["grass_hi"])

    # Bottom 3px seamless sunlit grass transition lip matching grass_tile (#7EE081)
    g.hline(0, w - 1, h - 3, PAL["grass_alt"])
    g.hline(0, w - 1, h - 2, PAL["grass_base"])
    g.hline(0, w - 1, h - 1, PAL["grass_base"])
    for x in range(3, w - 3, 9):
        g.set(x, h - 3, PAL["grass_hi"])
        g.set(x + 4, h - 2, PAL["grass_alt"])

    # Tiny pastel wildflowers sparkling across the foreground meadow hills
    for fx_p, fy_p, fc in (
        (22, 41, PAL["pink_hi"]), (42, 40, PAL["gold_hi"]), (68, 42, PAL["cream"]),
        (114, 41, PAL["pink"]), (148, 40, PAL["gold"]), (186, 41, PAL["cream"]),
        (212, 42, PAL["pink_hi"]), (248, 41, PAL["gold_hi"]), (284, 40, PAL["pink"]),
        (306, 42, PAL["cream"]),
    ):
        g.set(fx_p, fy_p, fc)

    return g


# ---------------------------------------------------------------------------
# 2. Seamless Ground Tiles (32x32 -> 128x128)
# ---------------------------------------------------------------------------
def draw_grass_tile() -> Grid:
    """Vibrant Green Greens sunny grass tile with clover & daisies (32x32 -> 128x128)."""
    g = Grid(32, 32)
    g.rect(0, 0, 31, 31, PAL["grass_base"])

    # Subtle cozy Green Greens soft clover-meadow patches (gentle, seamless wrap)
    for px, py in ((0, 0), (16, 16)):
        g.rect(px + 2, py + 2, px + 13, py + 13, PAL["grass_alt"])
        # Round corners of the soft patch so it feels organic, never harsh
        for ox, oy in ((2, 2), (13, 2), (2, 13), (13, 13)):
            g.set(px + ox, py + oy, PAL["grass_base"])

    # Delicate pixel grass tufts (V-shaped 3px blades with sunlit highlight tips)
    tufts = [
        (5, 7), (19, 5), (27, 11), (10, 18), (24, 22), (4, 27), (15, 29),
    ]
    for tx, ty in tufts:
        g.set(tx, ty, PAL["grass_sh"])
        g.set(tx - 1, ty - 1, PAL["grass_sh"])
        g.set(tx + 1, ty - 1, PAL["grass_alt"])
        g.set(tx, ty - 1, PAL["grass_hi"])
        g.set(tx - 1, ty - 2, PAL["grass_hi"])

    # Soft sunlit speckles
    for sx, sy in ((3, 14), (14, 4), (28, 3), (22, 15), (9, 24), (29, 28)):
        g.set(sx, sy, PAL["grass_hi"])

    # Occasional tiny pastel daisy & clover blossoms
    draw_flower_dot(g, 24, 7, PAL["cream"], PAL["gold"])
    g.set(8, 25, PAL["pink_hi"])
    g.set(9, 25, PAL["pink"])
    g.set(8, 24, PAL["pink"])
    # Tiny 3-leaf clover near bottom-right
    g.set(27, 25, PAL["grass_sh"])
    g.set(28, 26, PAL["grass_sh"])
    g.set(26, 26, PAL["grass_sh"])
    g.set(27, 26, PAL["grass_hi"])

    return g


def draw_plaza_tile() -> Grid:
    """Warm sunlit cream-and-peach Waddle Dee Town cobblestone tile (32x32 -> 128x128)."""
    g = Grid(32, 32)
    # Grout background
    g.rect(0, 0, 31, 31, PAL["plaza_grout"])

    # Staggered warm pastel cobblestones (4 rows of 8px height, seamless wrapping!)
    rows = [
        (0, [(0, 14, "plaza_a"), (16, 30, "plaza_b")]),
        (8, [(0, 6, "plaza_b"), (8, 22, "plaza_a"), (24, 31, "plaza_b")]),
        (16, [(0, 14, "plaza_b"), (16, 30, "plaza_a")]),
        (24, [(0, 6, "plaza_a"), (8, 22, "plaza_b"), (24, 31, "plaza_a")]),
    ]
    for y0, stones in rows:
        y1 = y0 + 6
        for x0, x1, key in stones:
            col = PAL[key]
            g.rect(x0, y0, x1, y1, col)
            # Soft beveled sunlit top/left highlight
            g.hline(x0 + 1, x1 - 1, y0, PAL["plaza_hi"])
            g.vline(x0, y0 + 1, y1 - 1, PAL["plaza_hi"])
            # Subtle bottom stone shade
            g.hline(x0 + 1, x1, y1, PAL["plaza_sh"])
            # Rounded cobblestone corners
            g.set(x0, y0, PAL["plaza_grout"])
            g.set(x1, y0, PAL["plaza_grout"])
            g.set(x0, y1, PAL["plaza_grout"])
            g.set(x1, y1, PAL["plaza_grout"])

    # Subtle pastel star-mosaic inlay in the center stone (x=15, y=11)
    g.set(15, 9, PAL["gold_hi"])
    g.set(15, 13, PAL["gold_hi"])
    g.set(13, 11, PAL["gold_hi"])
    g.set(17, 11, PAL["gold_hi"])
    g.set(15, 11, PAL["gold"])
    g.set(14, 11, PAL["plaza_hi"])
    g.set(16, 11, PAL["plaza_hi"])
    g.set(15, 10, PAL["plaza_hi"])
    g.set(15, 12, PAL["plaza_hi"])

    return g


# ---------------------------------------------------------------------------
# 3. Waddle Dee Town Craft Stalls & Stump Stool
# ---------------------------------------------------------------------------
def _draw_craft_stall(variant: str) -> Grid:
    """Cute outdoor Waddle Dee Town Craft Stall (56x38 -> 224x152).

    Left counter surface (x=6..30) stays clean and unobstructed for seated workers;
    props sit neatly on the right side (x=34..49).
    """
    g = Grid(56, 38)
    is_pink = variant == "pink"
    stripe_a = PAL["pink"] if is_pink else PAL["mint"]
    stripe_a_hi = PAL["pink_hi"] if is_pink else PAL["mint_hi"]
    stripe_a_sh = PAL["pink_sh"] if is_pink else PAL["mint_sh"]
    ribbon = PAL["pink_mid"] if is_pink else PAL["mint_sh"]

    # Slim wooden corner awning support posts (left x=5..6, right x=49..50)
    for px in (5, 49):
        g.rect(px, 11, px + 1, 24, PAL["wood_sh"])
        g.vline(px, 11, 24, PAL["wood"])

    # Striped market awning canopy (y=2..12)
    g.rect(3, 2, 52, 10, PAL["cream"])
    # Alternating 6px vertical awning stripes
    for sx in range(3, 52, 6):
        is_col = ((sx - 3) // 6) % 2 == 0
        x_end = min(52, sx + 5)
        col = stripe_a if is_col else PAL["cream"]
        hi = stripe_a_hi if is_col else PAL["cream_hi"]
        sh = stripe_a_sh if is_col else PAL["cream_sh"]
        g.rect(sx, 3, x_end, 10, col)
        g.hline(sx, x_end, 3, hi)
        g.hline(sx, x_end, 4, hi)
        g.hline(sx, x_end, 10, sh)
        # Cute rounded scalloped valance fringe at bottom of each stripe
        cx = (sx + x_end) // 2
        g.rect(sx + 1, 11, x_end - 1, 11, col)
        g.set(cx, 12, sh)
        if x_end - sx >= 4:
            g.set(cx - 1, 12, col)
            g.set(cx + 1, 12, col)
    # Slanted roof top ridge
    g.hline(5, 50, 2, PAL["cream_hi"])
    g.set(3, 2, None)
    g.set(4, 2, None)
    g.set(51, 2, None)
    g.set(52, 2, None)

    # Tiny dangling golden star charm from top-left awning corner
    g.vline(4, 12, 14, PAL["gold_sh"])
    g.set(4, 15, PAL["gold"])
    g.set(3, 15, PAL["gold_hi"])
    g.set(5, 15, PAL["gold_hi"])
    g.set(4, 16, PAL["gold_hi"])

    # Wooden stall counter top (y=22..25) — wide & welcoming!
    g.rect(3, 22, 52, 25, PAL["wood"])
    g.hline(4, 51, 22, PAL["wood_hi"])
    g.hline(3, 52, 25, PAL["wood_sh"])

    # Lower wooden stall apron & vertical plank paneling (y=26..35)
    g.rect(5, 26, 50, 35, PAL["wood"])
    g.hline(5, 50, 26, PAL["wood_deep"])
    for lx in range(11, 50, 6):
        g.vline(lx, 27, 34, PAL["wood_sh"])
        g.vline(lx + 1, 27, 34, PAL["wood_hi"])
    # Sturdy corner legs & bottom trim bar
    g.rect(4, 26, 6, 36, PAL["wood_sh"])
    g.vline(4, 26, 35, PAL["wood"])
    g.rect(49, 26, 51, 36, PAL["wood_sh"])
    g.vline(49, 26, 35, PAL["wood"])
    g.hline(7, 48, 34, PAL["wood_sh"])
    g.hline(7, 48, 35, PAL["wood_deep"])

    # Cute colored pennant / star crest plaque on front panel (right-center)
    g.rect(24, 28, 31, 32, stripe_a_hi)
    g.hline(24, 31, 32, stripe_a_sh)
    draw_mini_star(g, 27, 30, PAL["gold"], PAL["gold_hi"])

    # Right-side bench props ONLY (x=34..49), leaving left side (x=6..31) 100% open!
    if is_pink:
        # Glowing star crystal lantern (x=42..48, y=14..22)
        g.rect(43, 21, 47, 22, PAL["bronze"])
        g.hline(43, 47, 22, PAL["bronze_sh"])
        g.rect(43, 15, 47, 20, PAL["gold_hi"])
        g.rect(44, 16, 46, 19, PAL["cream_hi"])
        g.set(45, 17, PAL["gold"])
        g.set(45, 18, PAL["gold"])
        # Lantern brass cap & handle
        g.hline(42, 48, 15, PAL["bronze"])
        g.hline(43, 47, 14, PAL["bronze_sh"])
        g.set(45, 13, PAL["gold"])
        # Soft warm glow sparkle dots around lantern
        g.set(41, 17, PAL["gold_hi"])
        g.set(49, 17, PAL["gold_hi"])
        g.set(45, 12, PAL["gold_hi"])

        # Rolled parchment blueprint scroll tied with pink ribbon (x=33..40, y=19..22)
        g.rect(34, 20, 40, 22, PAL["cream"])
        g.hline(34, 40, 20, PAL["cream_hi"])
        g.hline(34, 40, 22, PAL["cream_sh"])
        g.vline(34, 20, 22, PAL["wood_sh"])
        g.vline(37, 20, 22, ribbon)
        g.set(37, 19, PAL["pink_hi"])
    else:
        # Gleaming golden star compass on small stand (x=42..48, y=15..22)
        g.rect(43, 21, 47, 22, PAL["bronze_sh"])
        g.disc(45, 18, 3, PAL["gold"])
        g.disc(45, 18, 2, PAL["cream_hi"])
        g.set(45, 16, PAL["apple"])     # north needle
        g.set(45, 18, PAL["gold_sh"])   # pivot
        g.set(45, 20, PAL["water_sh"])  # south needle
        g.set(43, 18, PAL["mint_sh"])
        g.set(47, 18, PAL["mint_sh"])
        g.set(45, 14, PAL["gold_hi"])   # top ring

        # Rolled parchment map scroll tied with mint ribbon (x=33..40, y=19..22)
        g.rect(34, 20, 40, 22, PAL["cream"])
        g.hline(34, 40, 20, PAL["cream_hi"])
        g.hline(34, 40, 22, PAL["cream_sh"])
        g.vline(34, 20, 22, PAL["wood_sh"])
        g.vline(37, 20, 22, ribbon)
        g.set(37, 19, PAL["mint_hi"])

    autoline(g, OUTLINE)
    return g


def draw_stall_pink() -> Grid:
    return _draw_craft_stall("pink")


def draw_stall_mint() -> Grid:
    return _draw_craft_stall("mint")


def draw_stump_stool() -> Grid:
    """Cozy hollowed wooden tree-stump stool topped with clover-green cushion (24x28 -> 96x112)."""
    g = Grid(24, 28)
    # Sturdy tree-stump body (x=6..17, y=12..25)
    g.rect(6, 12, 17, 24, PAL["bark"])
    g.vline(7, 13, 24, PAL["bark_hi"])
    g.vline(8, 13, 23, PAL["bark_hi"])
    g.vline(15, 13, 24, PAL["bark_sh"])
    g.vline(16, 13, 24, PAL["bark_sh"])
    g.vline(17, 13, 24, PAL["bark_deep"])
    # Vertical bark grooves
    g.vline(10, 14, 22, PAL["bark_sh"])
    g.vline(13, 15, 23, PAL["bark_sh"])
    # Cute flared roots at bottom
    g.rect(4, 23, 7, 25, PAL["bark"])
    g.set(4, 23, PAL["bark_hi"])
    g.rect(16, 23, 19, 25, PAL["bark_sh"])
    g.hline(5, 18, 25, PAL["bark_deep"])
    # Little hollow knot hole in the stump front
    g.disc(12, 19, 2, PAL["bark_deep"])
    g.set(11, 18, PAL["bark_sh"])
    # Cute tiny sprout leaf poking out of the right side of the stump
    g.set(18, 17, PAL["grass_sh"])
    g.set(19, 16, PAL["grass_base"])
    g.set(20, 15, PAL["grass_hi"])
    g.set(19, 15, PAL["grass_base"])

    # Plump soft clover-green cushion sitting atop the stump (y=5..13)
    g.ellipse(11.5, 9.5, 7.5, 4.2, PAL["grass_base"])
    g.ellipse(11.5, 8.2, 6.2, 2.8, PAL["grass_hi"])
    g.hline(6, 17, 13, PAL["grass_sh"])
    g.hline(7, 16, 12, PAL["grass_alt"])
    # Tiny cream-gold star stitched on cushion top
    g.set(11, 8, PAL["gold_hi"])
    g.set(12, 8, PAL["gold"])
    g.set(11, 7, PAL["cream_hi"])
    g.set(11, 9, PAL["gold_hi"])

    autoline(g, OUTLINE)
    return g


# ---------------------------------------------------------------------------
# 4. Kirby's Warp Star Delivery Stand & Plush Cushion
# ---------------------------------------------------------------------------
def draw_kirby_pavilion() -> Grid:
    """Kirby's Warp Star Delivery Stand & Cottage Arch (88x46 -> 352x184)."""
    g = Grid(88, 46)

    # Rounded pink-and-cream Kirby cottage dome awning arch (y=3..17)
    g.ellipse(44, 13, 39, 10, PAL["pink"])
    g.ellipse(44, 11, 35, 7, PAL["pink_hi"])
    # Clear lower half of ellipse below y=15 to form an open cozy stand roof
    g.rect(0, 16, 87, 45, None)
    # Soft rose-pink stripe ribs strictly inside the Kirby dome
    for rx in (18, 30, 44, 58, 70):
        for ry in range(4, 15):
            if g.get(rx, ry)[3] > 0:
                g.set(rx, ry, PAL["pink_mid"])
            if g.get(rx + 1, ry)[3] > 0:
                g.set(rx + 1, ry, PAL["pink_hi"])
    # Cute cream scalloped cottage-eave border along the roof rim (y=14..17)
    g.rect(5, 14, 82, 15, PAL["cream"])
    g.hline(6, 81, 14, PAL["cream_hi"])
    for sx in range(7, 81, 6):
        g.rect(sx, 16, sx + 3, 16, PAL["cream"])
        g.hline(sx + 1, sx + 2, 17, PAL["cream_sh"])
    # Golden star crest ornament crowning the top of Kirby's dome!
    draw_mini_star(g, 44, 4, PAL["gold"], PAL["gold_hi"])

    # Warm cream-and-wood side archway pillars (left x=7..10, right x=77..80)
    for px in (7, 77):
        g.rect(px, 16, px + 3, 31, PAL["wood"])
        g.vline(px, 16, 31, PAL["wood_hi"])
        g.vline(px + 3, 16, 31, PAL["wood_sh"])
        # Cute pink floral capital band
        g.hline(px, px + 3, 18, PAL["pink"])
        g.hline(px, px + 3, 19, PAL["pink_sh"])

    # Cozy honey-wood delivery counter top (y=28..32)
    g.rect(4, 28, 83, 32, PAL["wood"])
    g.hline(5, 82, 28, PAL["wood_hi"])
    g.hline(5, 82, 29, PAL["wood_hi"])
    g.hline(4, 83, 32, PAL["wood_sh"])

    # Front counter body (y=33..43) with warm cream paneling & pink trim
    g.rect(6, 33, 81, 43, PAL["wood"])
    g.hline(6, 81, 33, PAL["wood_deep"])
    # Recessed cream decorative front arch panel
    g.rect(12, 34, 75, 42, PAL["cream"])
    g.hline(12, 75, 34, PAL["cream_sh"])
    g.hline(12, 75, 42, PAL["wood_sh"])
    # Pink ribbon trim strips flanking the center crest
    g.rect(14, 37, 34, 39, PAL["pink_hi"])
    g.hline(14, 34, 39, PAL["pink"])
    g.rect(53, 37, 73, 39, PAL["pink_hi"])
    g.hline(53, 73, 39, PAL["pink"])
    # Bottom plinth feet
    g.rect(5, 42, 10, 44, PAL["wood_sh"])
    g.rect(77, 42, 82, 44, PAL["wood_sh"])
    g.hline(10, 77, 43, PAL["wood_deep"])

    # Gleaming golden Warp Star front crest emblem cleanly framed inside the apron!
    g.ellipse(44, 38, 6.2, 4.6, PAL["pink_sh"])
    g.ellipse(44, 38, 5.2, 3.8, PAL["pink_mid"])
    draw_warp_star(g, 44, 38, radius=4)

    # Left counter: Star-Drop Inbox Basket overflowing with cream scrolls (x=10..24, y=21..29)
    g.rect(11, 24, 23, 29, PAL["wood_sh"])
    g.rect(12, 25, 22, 28, PAL["wood"])
    # Woven basket crisscross texture
    for bx in range(13, 22, 2):
        g.set(bx, 26, PAL["wood_sh"])
        g.set(bx + 1, 27, PAL["wood_sh"])
    g.hline(10, 24, 24, PAL["wood_hi"])
    # Little golden star tag on basket front
    g.set(17, 26, PAL["gold"])
    g.set(17, 27, PAL["gold_hi"])
    # Scrolls & letters peeking cheerfully out of the inbox basket
    g.rect(12, 21, 16, 23, PAL["cream_hi"])
    g.set(14, 22, PAL["pink"])
    g.rect(17, 20, 21, 23, PAL["cream"])
    g.set(19, 21, PAL["gold"])
    g.rect(20, 22, 23, 23, PAL["cream_hi"])

    # Right counter: Tiny gleaming golden service bell (x=66..73, y=23..28)
    g.hline(66, 73, 28, PAL["bronze_sh"])
    g.ellipse(69.5, 26.5, 3.3, 2.2, PAL["gold"])
    g.hline(68, 70, 25, PAL["gold_hi"])
    g.set(69, 24, PAL["cream_hi"])
    g.set(70, 24, PAL["gold_sh"])  # bell button
    # Tiny pink notepad beside the bell (x=59..64, y=26..28)
    g.rect(59, 26, 64, 28, PAL["pink_hi"])
    g.hline(60, 63, 26, PAL["cream_hi"])
    g.hline(59, 64, 28, PAL["pink_sh"])

    autoline(g, OUTLINE)
    return g


def draw_kirby_cushion() -> Grid:
    """Plush golden-star trimmed rose cushion behind Kirby's stand (30x36 -> 120x144)."""
    g = Grid(30, 36)

    # Rounded rose-pink plush backrest pillow (y=7..24)
    g.ellipse(15, 16, 11.2, 9.5, PAL["pink"])
    g.ellipse(15, 14, 9.2, 7.0, PAL["pink_hi"])
    g.ellipse(15, 21, 10.2, 4.5, PAL["pink_mid"])
    # Golden braided trim cord around top arch
    g.ring(15, 15, 10, PAL["gold"])
    g.rect(4, 17, 26, 28, None)  # keep ring only on upper arch
    # Redraw full lush backrest cleanly inside the gold arch trim
    g.ellipse(15, 16, 10.2, 8.8, PAL["pink"])
    g.ellipse(14.5, 13.5, 7.8, 5.8, PAL["pink_hi"])
    # Subtle quilted center tuft button
    g.disc(15, 15, 2, PAL["pink_mid"])
    g.set(15, 15, PAL["gold"])
    g.set(14, 14, PAL["gold_hi"])

    # Golden star finial crowning the backrest!
    draw_mini_star(g, 15, 4, PAL["gold"], PAL["gold_hi"])

    # Plump lower rose seat cushion (y=21..33)
    g.ellipse(15, 27, 12.2, 5.8, PAL["pink_mid"])
    g.ellipse(15, 25.5, 11.2, 4.5, PAL["pink"])
    g.ellipse(14.5, 24.5, 8.5, 2.8, PAL["pink_hi"])
    # Golden piping seam & cute corner tassels!
    g.hline(5, 25, 29, PAL["gold"])
    g.hline(6, 24, 30, PAL["gold_sh"])
    for tx in (3, 27):
        g.set(tx, 29, PAL["gold"])
        g.set(tx, 30, PAL["gold_hi"])
        g.set(tx, 31, PAL["gold_sh"])

    autoline(g, OUTLINE)
    return g


# ---------------------------------------------------------------------------
# 5. Green Greens Star Picnic Mat / Floating Warp Pad (38x26 -> 152x104)
# ---------------------------------------------------------------------------
def draw_star_pad() -> Grid:
    """Sunlit Green Greens Star Picnic Mat / Warp Pad for outdoor meadow workers (38x26 -> 152x104)."""
    g = Grid(38, 26)

    # Outer cream-gold scalloped mat border
    g.ellipse(18.5, 13, 16.5, 10.2, PAL["cream"])
    g.ellipse(18.5, 14, 16.2, 9.6, PAL["cream_sh"])
    g.ellipse(18.5, 12.5, 16.0, 9.5, PAL["cream"])
    # Soft sunlit sky-blue quilted mat interior
    g.ellipse(18.5, 12.5, 13.5, 7.5, PAL["pad_sky"])
    g.ellipse(18.5, 11.5, 11.5, 5.8, PAL["sky_low"])
    # Gentle inner rim shading
    g.hline(9, 28, 19, PAL["pad_sky_sh"])

    # Subtle golden star-weave emblem right in the middle
    draw_mini_star(g, 18, 12, PAL["gold"], PAL["gold_hi"])

    # Four cute golden corner tassels
    for tx, ty in ((4, 8), (33, 8), (4, 17), (33, 17)):
        g.set(tx, ty, PAL["gold"])
        g.set(tx, ty - 1, PAL["gold_hi"])

    # Tiny rolled star-scroll resting neatly at the lower-right edge (x=26..32, y=15..18)
    g.rect(26, 16, 32, 18, PAL["cream_hi"])
    g.hline(26, 32, 18, PAL["cream_sh"])
    g.vline(29, 16, 18, PAL["pink_mid"])
    g.set(29, 15, PAL["gold"])

    autoline(g, OUTLINE)
    return g


# ---------------------------------------------------------------------------
# 6. Waddle Dee Café Outdoor Pastry Cart (64x46 -> 256x184)
# ---------------------------------------------------------------------------
def draw_cafe_cart() -> Grid:
    """Waddle Dee Café striped pastry cart with Maxim Tomato & Car-Mouth Cake (64x46 -> 256x184)."""
    g = Grid(64, 46)

    # Wooden cart support poles (x=9, x=53)
    for px in (9, 53):
        g.rect(px, 12, px + 1, 26, PAL["cream"])
        g.vline(px + 1, 12, 26, PAL["cream_sh"])

    # Cheerful pastel striped café awning (coral-pink, butter-gold & cream)
    awning_colors = [
        (PAL["pink"], PAL["pink_hi"], PAL["pink_sh"]),
        (PAL["cream"], PAL["cream_hi"], PAL["cream_sh"]),
        (PAL["gold"], PAL["gold_hi"], PAL["gold_sh"]),
        (PAL["cream"], PAL["cream_hi"], PAL["cream_sh"]),
    ]
    for idx, sx in enumerate(range(5, 59, 6)):
        x_end = min(58, sx + 5)
        col, hi, sh = awning_colors[idx % len(awning_colors)]
        g.rect(sx, 4, x_end, 11, col)
        g.hline(sx, x_end, 4, hi)
        g.hline(sx, x_end, 5, hi)
        g.hline(sx, x_end, 11, sh)
        # Scalloped café valance
        cx = (sx + x_end) // 2
        g.rect(sx + 1, 12, x_end - 1, 12, col)
        g.set(cx, 13, sh)
    g.hline(7, 56, 3, PAL["cream_hi"])
    # Cute café star sign topper!
    draw_mini_star(g, 32, 3, PAL["gold"], PAL["gold_hi"])

    # Serving counter top (y=24..27)
    g.rect(6, 24, 57, 27, PAL["cream"])
    g.hline(7, 56, 24, PAL["cream_hi"])
    g.hline(6, 57, 27, PAL["cream_sh"])

    # Cart push-handle on the left side (x=2..6)
    g.hline(3, 6, 25, PAL["wood_sh"])
    g.vline(3, 25, 29, PAL["wood_sh"])
    g.set(2, 25, PAL["pink_mid"])
    g.set(2, 26, PAL["pink"])

    # Warm wooden cart cabinet body (y=28..39)
    g.rect(8, 28, 55, 39, PAL["wood"])
    g.hline(8, 55, 28, PAL["wood_deep"])
    # Decorative cream menu panel on cart front with pink café heart/star stripe
    g.rect(12, 30, 51, 37, PAL["cream"])
    g.hline(12, 51, 30, PAL["cream_sh"])
    g.hline(12, 51, 37, PAL["wood_sh"])
    g.rect(14, 32, 26, 35, PAL["pink_hi"])
    g.hline(15, 25, 33, PAL["pink_sh"])
    g.hline(15, 23, 35, PAL["pink"])
    # Café golden star crest in center of cart body
    draw_mini_star(g, 32, 33, PAL["gold"], PAL["gold_hi"])
    g.rect(38, 32, 49, 35, PAL["mint_hi"])
    g.hline(39, 48, 33, PAL["mint_sh"])
    g.hline(39, 46, 35, PAL["mint"])

    # Cute spoked wooden wheels at bottom! (left x=16, right x=47, cy=40)
    for wx in (16, 47):
        g.ellipse(wx, 40, 3.6, 3.6, PAL["wood_deep"])
        g.ellipse(wx, 40, 2.6, 2.6, PAL["wood"])
        g.disc(wx, 40, 1, PAL["gold"])
        g.set(wx, 38, PAL["wood_hi"])
        g.set(wx, 42, PAL["wood_sh"])
        g.set(wx - 2, 40, PAL["wood_hi"])
        g.set(wx + 2, 40, PAL["wood_sh"])
    # Support leg on right-center
    g.rect(31, 39, 33, 43, PAL["wood_sh"])

    # --- PASTRY COUNTER DISPLAY (y=15..24) ---
    # 1) Bright red MAXIM TOMATO on a cream plate (x=12..22)
    g.hline(12, 22, 24, PAL["cream_sh"])
    g.ellipse(17, 20.5, 4.5, 3.6, PAL["apple"])
    g.ellipse(16, 19.5, 2.2, 1.5, PAL["apple_hi"])
    g.hline(14, 20, 23, PAL["apple_sh"])
    # Green leafy tomato crown
    g.hline(15, 19, 17, PAL["grass_sh"])
    g.set(17, 16, PAL["grass_base"])
    g.set(14, 17, PAL["grass_base"])
    g.set(20, 17, PAL["grass_base"])
    # Iconic golden 'M' emblem on Maxim Tomato!
    g.vline(15, 19, 22, PAL["gold_hi"])
    g.vline(19, 19, 22, PAL["gold_hi"])
    g.set(16, 20, PAL["gold"])
    g.set(17, 21, PAL["gold"])
    g.set(18, 20, PAL["gold"])

    # 2) Iconic pink CAR-MOUTH CAKE on a tiered cake stand (x=27..41)
    g.hline(31, 37, 24, PAL["gold_sh"])
    g.vline(34, 23, 24, PAL["gold"])
    g.hline(27, 41, 23, PAL["cream_hi"])
    # Plump Kirby pink car body (1px lower for clean breathing room under scalloped awning)
    g.rect(28, 20, 40, 22, PAL["pink"])
    g.rect(30, 18, 38, 20, PAL["pink_hi"])
    g.hline(31, 37, 17, PAL["pink_hi"])
    # Cute sky-blue candy windshield + Kirby eyes on the hood!
    g.rect(32, 18, 36, 19, PAL["water_hi"])
    g.set(29, 21, PAL["gold_hi"])   # headlight
    g.set(39, 21, PAL["gold_hi"])   # headlight
    g.set(32, 20, OUTLINE)          # cute eye
    g.set(36, 20, OUTLINE)          # cute eye
    g.set(31, 21, PAL["pink_sh"])   # rosy cheek
    g.set(37, 21, PAL["pink_sh"])   # rosy cheek
    # Chocolate cookie wheels!
    g.rect(29, 22, 31, 22, PAL["choco"])
    g.rect(37, 22, 39, 22, PAL["choco"])

    # 3) Two steaming cream Star Mugs on the right (x=45..54)
    for mx, stripe in ((45, PAL["gold"]), (50, PAL["mint_sh"])):
        g.rect(mx, 20, mx + 3, 23, PAL["cream_hi"])
        g.hline(mx, mx + 3, 23, PAL["cream_sh"])
        g.set(mx + 4, 21, PAL["cream"])  # handle
        g.set(mx + 4, 22, PAL["cream_sh"])
        g.set(mx + 1, 21, stripe)        # tiny star emblem
        g.set(mx + 2, 21, stripe)
        # Cute curling steam wisps
        g.set(mx + 1, 18, PAL["cloud"])
        g.set(mx + 2, 17, PAL["cloud_sh"])

    autoline(g, OUTLINE)
    return g


# ---------------------------------------------------------------------------
# 7. Waddle Dee Town Star Fountain & Picnic Lawn (96x56 -> 384x224)
# ---------------------------------------------------------------------------
def draw_picnic_plaza() -> Grid:
    """Waddle Dee Town Star Fountain & Picnic Lawn (96x56 -> 384x224)."""
    g = Grid(96, 56)
    cx, cy = 48, 28

    # Outer soft grass & wildflower border ring (smooth oval radii, no 1px apex nubs)
    g.ellipse(cx, cy, 44.6, 24.4, PAL["grass_alt"])
    g.ellipse(cx, cy - 0.5, 43.8, 23.6, PAL["grass_base"])

    # Sunlit pastel cobblestone outer plaza ring
    g.ellipse(cx, cy, 40.0, 21.4, PAL["plaza_grout"])
    g.ellipse(cx, cy, 38.8, 20.5, PAL["plaza_a"])
    g.ellipse(cx, cy, 34.2, 17.8, PAL["plaza_b"])
    # Radial stone-mosaic divider lines along the cobble ring
    for deg in range(0, 360, 30):
        rad = math.radians(deg)
        x0 = int(round(cx + math.cos(rad) * 28))
        y0 = int(round(cy + math.sin(rad) * 14.5))
        x1 = int(round(cx + math.cos(rad) * 38.5))
        y1 = int(round(cy + math.sin(rad) * 20.0))
        g.line(x0, y0, x1, y1, PAL["plaza_grout"])

    # Inner pastel cream & pink star-mosaic gathering terrace
    g.ellipse(cx, cy, 28.5, 15.2, PAL["cream_sh"])
    g.ellipse(cx, cy, 27.5, 14.4, PAL["cream"])
    g.ellipse(cx, cy, 22.0, 11.4, PAL["pink_hi"])
    g.ellipse(cx, cy, 19.5, 10.0, PAL["cream"])

    # Golden compass-point tiles radiating from center
    for dx, dy in ((0, -12), (0, 12), (-23, 0), (23, 0), (-16, -8), (16, -8), (-16, 8), (16, 8)):
        g.set(cx + dx, cy + dy, PAL["gold"])
        g.set(cx + dx, cy + dy - 1, PAL["gold_hi"])

    # Miniature sparkling center Star Fountain!
    # Stone fountain basin rim
    g.ellipse(cx, cy + 1, 12.5, 7.2, PAL["plaza_sh"])
    g.ellipse(cx, cy, 12.2, 6.8, PAL["cream_hi"])
    # Shimmering aqua pool water inside basin
    g.ellipse(cx, cy + 0.5, 9.8, 5.0, PAL["water"])
    g.ellipse(cx, cy + 1.0, 8.2, 3.8, PAL["water_sh"])
    g.ellipse(cx, cy, 7.2, 3.2, PAL["water"])
    # Sparkling concentric water ripples
    g.hline(cx - 5, cx - 2, cy + 2, PAL["water_hi"])
    g.hline(cx + 3, cx + 6, cy + 1, PAL["water_hi"])
    g.hline(cx - 2, cx + 2, cy + 3, PAL["water_hi"])
    # Pedestal & gleaming golden Star Fountain finial
    g.rect(cx - 2, cy - 4, cx + 2, cy + 1, PAL["cream"])
    g.vline(cx + 2, cy - 4, cy + 1, PAL["plaza_sh"])
    g.hline(cx - 3, cx + 3, cy - 4, PAL["pink"])
    # Subtle warm gold-shadow halo behind star so it pops against the cream terrace
    g.disc(cx, cy - 8, 4, PAL["gold_sh"])
    draw_warp_star(g, cx, cy - 8, radius=4)
    # Sparkling water jets arching gently from the star pedestal into the pool
    for sign in (-1, 1):
        g.set(cx + sign * 3, cy - 6, PAL["water_hi"])
        g.set(cx + sign * 5, cy - 5, PAL["water"])
        g.set(cx + sign * 6, cy - 3, PAL["water_hi"])
        g.set(cx + sign * 6, cy - 1, PAL["water"])
    # Extra sparkle dots around the fountain
    g.set(cx - 6, cy - 10, PAL["gold"])
    g.set(cx + 6, cy - 9, PAL["water"])

    # Cheerful border wildflowers nestled along the outer grassy rim
    flower_spots = [
        (10, 20, PAL["pink"], PAL["gold_hi"]),
        (14, 38, PAL["gold"], PAL["cream_hi"]),
        (28, 9, PAL["water"], PAL["cream_hi"]),
        (68, 9, PAL["pink"], PAL["gold_hi"]),
        (84, 20, PAL["gold"], PAL["cream_hi"]),
        (82, 38, PAL["pink"], PAL["cream_hi"]),
        (28, 47, PAL["lilac"], PAL["gold_hi"]),
        (68, 47, PAL["water"], PAL["gold_hi"]),
    ]
    for fx_p, fy_p, pc, cc in flower_spots:
        draw_flower_dot(g, fx_p, fy_p, pc, cc)

    autoline(g, OUTLINE)
    return g


def draw_picnic_blanket() -> Grid:
    """Cozy round quilted star meadow cushion/blanket for resting characters (28x18 -> 112x72)."""
    g = Grid(28, 18)
    # Quilted oval blanket base
    g.ellipse(13.5, 9.5, 11.8, 6.8, PAL["lilac_sh"])
    g.ellipse(13.5, 8.8, 11.5, 6.4, PAL["lilac"])
    g.ellipse(13.5, 8.4, 9.6, 5.0, PAL["cream"])
    g.ellipse(13.5, 8.2, 7.8, 3.8, PAL["pink_hi"])
    # Subtle quilting stitch dots
    for sx, sy in ((8, 6), (19, 6), (8, 11), (19, 11)):
        g.set(sx, sy, PAL["lilac_sh"])
    # Cheerful golden star in center
    draw_mini_star(g, 13, 8, PAL["gold"], PAL["gold_hi"])
    # Cute little fringe tassels along left & right rim
    for ty in (7, 9, 11):
        g.set(1, ty, PAL["cream"])
        g.set(26, ty, PAL["cream"])

    autoline(g, OUTLINE)
    return g


# ---------------------------------------------------------------------------
# 8. Iconic Friendly Whispy Woods Apple Tree (44x62 -> 176x248)
# ---------------------------------------------------------------------------
def draw_whispy_tree() -> Grid:
    """Iconic friendly Whispy Woods apple tree with smiling face & red apples (44x62 -> 176x248)."""
    g = Grid(44, 62)

    # Sturdy warm wooden trunk & flared roots (y=28..59)
    g.rect(14, 28, 29, 55, PAL["bark"])
    # Flared roots at the base
    g.triangle(14, 46, 14, 57, 6, 58, PAL["bark"])
    g.triangle(29, 46, 29, 57, 37, 58, PAL["bark_sh"])
    g.ellipse(21.5, 56, 14.5, 3.5, PAL["bark"])
    g.hline(9, 34, 58, PAL["bark_deep"])
    g.hline(10, 33, 57, PAL["bark_sh"])
    # Root separation grooves & bark shading
    g.vline(15, 30, 56, PAL["bark_hi"])
    g.vline(16, 30, 55, PAL["bark_hi"])
    g.vline(27, 30, 56, PAL["bark_sh"])
    g.vline(28, 30, 56, PAL["bark_sh"])
    g.vline(29, 30, 55, PAL["bark_deep"])
    g.vline(19, 31, 35, PAL["bark_sh"])
    g.vline(24, 51, 56, PAL["bark_sh"])
    g.vline(17, 52, 56, PAL["bark_sh"])
    # Subtle canopy shadow cast onto top of trunk
    g.hline(14, 29, 31, PAL["bark_deep"])
    g.hline(14, 29, 32, PAL["bark_sh"])

    # --- WHISPY WOODS' ADORABLE FRIENDLY FACE (y=36..50) ---
    # Expressive dark oval eyes with bright specular sparkles
    for ex in (18, 25):
        g.rect(ex - 1, 37, ex + 1, 41, OUTLINE)
        g.set(ex - 1, 37, PAL["bark"])   # round top-left
        g.set(ex + 1, 37, PAL["bark"])   # round top-right
        g.set(ex - 1, 41, PAL["bark"])   # round bottom-left
        g.set(ex + 1, 41, PAL["bark"])   # round bottom-right
        g.set(ex, 38, PAL["cream_hi"])   # cute sparkle highlight!
        g.set(ex, 39, OUTLINE)
    # Gentle friendly arched brows
    g.hline(17, 19, 35, PAL["bark_deep"])
    g.hline(24, 26, 35, PAL["bark_deep"])
    # Cute rosy blush dots on Whispy's wooden cheeks
    g.hline(15, 16, 43, PAL["pink_mid"])
    g.hline(27, 28, 43, PAL["pink_mid"])
    # Classic protruding rounded wooden nose!
    g.ellipse(21.5, 43.5, 2.8, 2.2, PAL["bark_hi"])
    g.hline(20, 23, 45, PAL["bark_deep"])
    g.set(21, 42, PAL["wood_hi"])
    # Warm happy smiling mouth!
    g.hline(19, 24, 48, PAL["bark_deep"])
    g.set(18, 47, PAL["bark_deep"])
    g.set(25, 47, PAL["bark_deep"])
    g.hline(20, 23, 49, PAL["apple_sh"])  # tiny cheerful open smile tongue peek!

    # --- LUSH MULTI-LOBED GREEN FOLIAQE CANOPY (y=3..33) ---
    # Deep shadow canopy clusters first
    canopy_lobes = [
        (11, 22, 9.5, 8.5),
        (32, 22, 9.5, 8.5),
        (21.5, 24, 13.0, 8.5),
        (14, 13, 10.0, 8.5),
        (29, 13, 10.0, 8.5),
        (21.5, 10, 10.5, 7.5),
    ]
    for lx, ly, rx, ry in canopy_lobes:
        g.ellipse(lx, ly + 1.5, rx, ry, PAL["grass_deep"])
    for lx, ly, rx, ry in canopy_lobes:
        g.ellipse(lx, ly, rx, ry, PAL["grass_sh"])
    # Vibrant sunny green mid-canopy puffs
    bright_lobes = [
        (11, 20, 8.0, 6.5),
        (31, 20, 8.0, 6.5),
        (21.5, 21, 11.0, 6.5),
        (14, 12, 8.5, 6.8),
        (28.5, 12, 8.5, 6.8),
        (21.5, 9, 9.0, 5.8),
    ]
    for lx, ly, rx, ry in bright_lobes:
        g.ellipse(lx, ly, rx, ry, PAL["grass_base"])
    # Sunlit top-left leaf crown highlights
    for lx, ly, rx, ry in ((14, 9, 5.2, 3.2), (21, 6, 5.5, 2.8), (28, 9, 4.8, 2.8), (10, 17, 4.0, 2.5)):
        g.ellipse(lx, ly, rx, ry, PAL["grass_hi"])
    # Cute pixel foliage texture clusters inside canopy
    for fx_p, fy_p in ((15, 17), (25, 16), (20, 13), (33, 18), (9, 23), (28, 24)):
        g.hline(fx_p - 1, fx_p + 1, fy_p, PAL["grass_sh"])
        g.set(fx_p, fy_p - 1, PAL["grass_hi"])

    # --- BRIGHT RED PIXEL APPLES HANGING IN WHISPY'S BOUGHS (+1 by root!) ---
    apples = [
        (10, 14),
        (21, 10),
        (33, 15),
        (14, 24),
        (29, 23),
        (34, 56),  # adorable fallen apple resting beside Whispy's root!
    ]
    for ax, ay in apples:
        # Plump rounded 4x4 pixel apple body (not diamond-shaped)
        g.rect(ax - 1, ay - 2, ax + 1, ay + 1, PAL["apple"])
        g.rect(ax - 2, ay - 1, ax + 2, ay, PAL["apple"])
        # Warm lower-right apple shading
        g.hline(ax - 1, ax + 1, ay + 1, PAL["apple_sh"])
        g.set(ax + 2, ay, PAL["apple_sh"])
        # Glossy top-left shine
        g.set(ax - 1, ay - 1, PAL["cream_hi"])
        g.set(ax - 1, ay - 2, PAL["apple_hi"])
        # Tiny brown stem & bright green leaf
        g.set(ax, ay - 3, PAL["bark_deep"])
        g.set(ax + 1, ay - 3, PAL["grass_hi"])
        g.set(ax + 2, ay - 3, PAL["grass_base"])

    autoline(g, OUTLINE)
    return g


# ---------------------------------------------------------------------------
# 9. Outdoor Village Props: Lantern Post, Signpost, Bush, Barrel, Banner
# ---------------------------------------------------------------------------
def draw_star_lantern_post() -> Grid:
    """Charming wooden Waddle Dee Town village lantern post (24x44 -> 96x176)."""
    g = Grid(24, 44)

    # Stepped stone & timber base (y=36..42)
    g.rect(4, 39, 13, 42, PAL["plaza_b"])
    g.hline(5, 12, 39, PAL["plaza_hi"])
    g.hline(4, 13, 42, PAL["plaza_sh"])
    g.rect(6, 36, 11, 38, PAL["wood_sh"])
    # Tiny meadow flower nestled at base
    draw_flower_dot(g, 15, 40, PAL["pink_hi"], PAL["gold"])

    # Sturdy vertical wooden lantern post (x=7..10, y=6..36)
    g.rect(7, 6, 10, 36, PAL["wood"])
    g.vline(7, 6, 36, PAL["wood_hi"])
    g.vline(10, 6, 36, PAL["wood_sh"])
    # Cute decorative bronze collar bands
    g.hline(7, 10, 14, PAL["bronze_sh"])
    g.hline(7, 10, 26, PAL["bronze_sh"])
    # Rounded post finial cap
    g.hline(6, 11, 6, PAL["wood_sh"])
    g.hline(7, 10, 5, PAL["gold"])
    g.set(8, 4, PAL["gold_hi"])

    # Curved wooden/bronze cross-arm bracket (x=10..19, y=8..13)
    g.rect(10, 8, 19, 10, PAL["wood_sh"])
    g.hline(10, 19, 8, PAL["wood_hi"])
    g.line(11, 14, 15, 10, PAL["wood_sh"])
    g.set(19, 11, PAL["bronze_sh"])  # lantern hook

    # Warm glowing golden Star Lantern hanging from bracket (cx=17, cy=17)
    # Soft translucent outer glow halo
    g.disc(17, 17, 5, (*PAL["gold_hi"], 110))
    # Lantern bronze cap & base
    g.hline(15, 19, 12, PAL["bronze_sh"])
    g.hline(14, 20, 13, PAL["bronze"])
    g.hline(15, 19, 21, PAL["bronze"])
    g.set(17, 22, PAL["bronze_sh"])
    # Glowing warm golden star glass body!
    g.rect(14, 14, 20, 20, PAL["gold"])
    g.rect(15, 15, 19, 19, PAL["gold_hi"])
    draw_mini_star(g, 17, 17, PAL["cream_hi"], PAL["cream_hi"])
    # Tiny twinkling light rays
    g.set(12, 17, PAL["gold_hi"])
    g.set(22, 17, PAL["gold_hi"])
    g.set(17, 24, PAL["gold_hi"])

    autoline(g, OUTLINE)
    return g


def draw_town_signpost() -> Grid:
    """Wooden Waddle Dee Town directional signpost topped with a star (28x34 -> 112x136)."""
    g = Grid(28, 34)

    # Vertical wooden post (x=12..15, y=8..31)
    g.rect(12, 8, 15, 31, PAL["wood"])
    g.vline(12, 8, 31, PAL["wood_hi"])
    g.vline(15, 8, 31, PAL["wood_sh"])

    # Grass & tiny wildflower tuft anchoring the post base
    g.ellipse(13.5, 31, 6.0, 2.2, PAL["grass_alt"])
    g.hline(9, 18, 30, PAL["grass_base"])
    g.set(10, 29, PAL["grass_hi"])
    g.set(17, 29, PAL["pink_hi"])
    g.set(18, 30, PAL["gold_hi"])

    # Upper directional arrow board pointing RIGHT (Waddle Dee Town) (y=10..16)
    g.rect(5, 10, 22, 16, PAL["wood_hi"])
    g.rect(5, 11, 22, 15, PAL["wood"])
    g.triangle(22, 10, 22, 16, 26, 13, PAL["wood"])
    g.hline(5, 22, 10, PAL["wood_hi"])
    g.hline(5, 22, 16, PAL["wood_sh"])
    # Cute miniature star icon & pixel script lines
    g.set(8, 12, PAL["gold"])
    g.set(8, 13, PAL["gold_hi"])
    g.set(7, 13, PAL["gold"])
    g.set(9, 13, PAL["gold"])
    g.hline(11, 20, 12, PAL["wood_deep"])
    g.hline(11, 18, 14, PAL["wood_sh"])

    # Lower directional arrow board pointing LEFT (Green Greens) (y=18..24)
    g.rect(6, 18, 22, 24, PAL["wood_sh"])
    g.rect(6, 19, 22, 23, PAL["bark_hi"])
    g.triangle(6, 18, 6, 24, 2, 21, PAL["bark_hi"])
    g.hline(6, 22, 18, PAL["wood_hi"])
    g.hline(6, 22, 24, PAL["bark_sh"])
    # Cute miniature leaf icon & pixel script lines
    g.set(19, 20, PAL["grass_hi"])
    g.set(18, 21, PAL["grass_base"])
    g.set(20, 21, PAL["grass_sh"])
    g.hline(8, 16, 20, PAL["bark_deep"])
    g.hline(10, 16, 22, PAL["bark_sh"])

    # Tiny golden star ornament crowning the signpost!
    draw_mini_star(g, 13, 5, PAL["gold"], PAL["gold_hi"])

    autoline(g, OUTLINE)
    return g


def draw_flower_bush() -> Grid:
    """Plump Dream Land flowering hedge with pink, sky-blue & yellow blossoms (24x28 -> 96x112)."""
    g = Grid(24, 28)

    # Wide, fluffy multi-lobed hedge silhouette (y=9..26)
    lobes = [
        (6, 20, 5.0, 5.0),
        (17, 20, 5.0, 5.0),
        (11.5, 21, 7.6, 4.6),
        (7.5, 14.5, 4.8, 4.4),
        (15.5, 14.5, 4.8, 4.4),
        (11.5, 12.5, 5.2, 4.2),
    ]
    for lx, ly, rx, ry in lobes:
        g.ellipse(lx, ly + 1, rx, ry, PAL["grass_deep"])
    for lx, ly, rx, ry in lobes:
        g.ellipse(lx, ly, rx, ry, PAL["grass_sh"])
    for lx, ly, rx, ry in (
        (6.5, 19, 3.8, 3.4),
        (16.5, 19, 3.8, 3.4),
        (11.5, 19, 6.0, 3.4),
        (8.0, 14, 3.8, 3.2),
        (15.0, 14, 3.8, 3.2),
        (11.5, 12, 4.2, 3.0),
    ):
        g.ellipse(lx, ly, rx, ry, PAL["grass_base"])
    # Sunlit top leaf highlights
    for lx, ly in ((10, 10), (12, 10), (7, 12), (15, 12), (5, 17), (17, 17)):
        g.set(lx, ly, PAL["grass_hi"])
        g.set(lx + 1, ly, PAL["grass_hi"])

    # Cheerful pink, sky-blue, and butter-yellow blossoms!
    draw_flower_dot(g, 7, 15, PAL["pink"], PAL["gold_hi"])
    draw_flower_dot(g, 16, 14, PAL["water"], PAL["cream_hi"])
    draw_flower_dot(g, 12, 19, PAL["gold"], PAL["cream_hi"])
    draw_flower_dot(g, 17, 21, PAL["pink_hi"], PAL["gold"])
    draw_flower_dot(g, 6, 21, PAL["water_hi"], PAL["gold"])

    autoline(g, OUTLINE)
    return g


def draw_star_barrel() -> Grid:
    """Cute wooden star-banded village barrel for failed paper-scroll tosses (20x24 -> 80x96)."""
    g = Grid(20, 24)

    # Bulging oak barrel silhouette (y=6..21)
    g.ellipse(9.5, 13.5, 7.6, 8.2, PAL["wood"])
    # Flatten top & bottom cleanly
    g.rect(0, 0, 19, 5, None)
    g.rect(0, 22, 19, 23, None)
    # Wood stave vertical seams & lighting
    g.vline(5, 7, 20, PAL["wood_hi"])
    g.vline(6, 7, 20, PAL["wood_hi"])
    g.vline(9, 7, 21, PAL["wood_sh"])
    g.vline(13, 7, 20, PAL["wood_sh"])
    g.vline(14, 7, 20, PAL["wood_deep"])
    g.vline(15, 8, 19, PAL["wood_deep"])

    # Open barrel top rim peeking with a crumpled cream paper scroll inside!
    g.ellipse(9.5, 6.2, 6.5, 2.2, PAL["wood_hi"])
    g.ellipse(9.5, 6.2, 5.2, 1.5, PAL["wood_deep"])
    # Crumpled scroll / parchment wad peeking out
    g.rect(7, 4, 11, 6, PAL["cream"])
    g.hline(8, 10, 4, PAL["cream_hi"])
    g.set(10, 5, PAL["cream_sh"])
    g.set(12, 5, PAL["cream_hi"])

    # Warm bronze-gold iron barrel hoops
    for hy in (9, 18):
        g.hline(3, 16, hy, PAL["bronze"])
        g.hline(3, 16, hy + 1, PAL["bronze_sh"])
        g.set(5, hy, PAL["gold_hi"])
        g.set(14, hy, PAL["bronze_sh"])

    # Cute golden pixel star embossed on the front of the barrel
    draw_mini_star(g, 9, 14, PAL["gold"], PAL["gold_hi"])

    autoline(g, OUTLINE)
    return g


def draw_festive_banner() -> Grid:
    """Colorful Waddle Dee Town hanging star pennant garland (80x22 -> 320x88)."""
    g = Grid(80, 22)

    # Gentle scalloped golden hanging rope across the width
    for x in range(3, 77):
        t = (x - 40) / 37.0
        y = int(round(3 + (1.0 - t * t) * 4))
        g.set(x, y, PAL["gold_sh"])
        g.set(x, y + 1, PAL["gold"])

    # 9 festive Waddle Dee Town pennants in bright Dream Land hues
    flag_palette = [
        (PAL["pink"], PAL["pink_hi"], PAL["pink_sh"]),
        (PAL["water"], PAL["water_hi"], PAL["water_sh"]),
        (PAL["gold"], PAL["gold_hi"], PAL["gold_sh"]),
        (PAL["mint"], PAL["mint_hi"], PAL["mint_sh"]),
        (PAL["lilac"], PAL["lilac_hi"], PAL["lilac_sh"]),
        (PAL["roof_orange"], PAL["wood_hi"], PAL["roof_orange_sh"]),
        (PAL["pink"], PAL["pink_hi"], PAL["pink_sh"]),
        (PAL["water"], PAL["water_hi"], PAL["water_sh"]),
        (PAL["gold"], PAL["gold_hi"], PAL["gold_sh"]),
    ]
    for idx in range(9):
        cx = 8 + idx * 8
        t = (cx - 40) / 37.0
        top_y = int(round(3 + (1.0 - t * t) * 4)) + 2
        col, hi, sh = flag_palette[idx % len(flag_palette)]
        g.triangle(cx - 3, top_y, cx + 3, top_y, cx, top_y + 8, col)
        g.hline(cx - 3, cx + 3, top_y, hi)
        g.line(cx + 3, top_y, cx, top_y + 8, sh)
        # Alternating star sparkle or bright cream dot inside each pennant!
        if idx % 2 == 0:
            g.set(cx, top_y + 3, PAL["cream_hi"])
            g.set(cx - 1, top_y + 3, PAL["gold_hi"])
            g.set(cx + 1, top_y + 3, PAL["gold_hi"])
            g.set(cx, top_y + 2, PAL["gold_hi"])
            g.set(cx, top_y + 4, PAL["gold_hi"])
        else:
            g.set(cx, top_y + 3, PAL["cream_hi"])
        # Cute golden bead between pennants on the cord
        if idx < 8:
            bx = cx + 4
            bt = (bx - 40) / 37.0
            by = int(round(3 + (1.0 - bt * bt) * 4))
            g.set(bx, by, PAL["gold_hi"])

    # Corner tie-knots & dangling mini stars
    for kx in (3, 76):
        g.disc(kx, 3, 1, PAL["gold"])
        g.set(kx, 2, PAL["gold_hi"])

    autoline(g, OUTLINE)
    return g


# ---------------------------------------------------------------------------
# Registry & Main Entry Point
# ---------------------------------------------------------------------------
TOWN_BUILDERS: Dict[str, Tuple[Callable[[], Grid], Tuple[int, int]]] = {
    "sky_hills_backdrop.png": (draw_sky_hills_backdrop, (1280, 184)),
    "grass_tile.png": (draw_grass_tile, (128, 128)),
    "plaza_tile.png": (draw_plaza_tile, (128, 128)),
    "stall_pink.png": (draw_stall_pink, (224, 152)),
    "stall_mint.png": (draw_stall_mint, (224, 152)),
    "stump_stool.png": (draw_stump_stool, (96, 112)),
    "kirby_pavilion.png": (draw_kirby_pavilion, (352, 184)),
    "kirby_cushion.png": (draw_kirby_cushion, (120, 144)),
    "star_pad.png": (draw_star_pad, (152, 104)),
    "cafe_cart.png": (draw_cafe_cart, (256, 184)),
    "picnic_plaza.png": (draw_picnic_plaza, (384, 224)),
    "picnic_blanket.png": (draw_picnic_blanket, (112, 72)),
    "whispy_tree.png": (draw_whispy_tree, (176, 248)),
    "star_lantern_post.png": (draw_star_lantern_post, (96, 176)),
    "town_signpost.png": (draw_town_signpost, (112, 136)),
    "flower_bush.png": (draw_flower_bush, (96, 112)),
    "star_barrel.png": (draw_star_barrel, (80, 96)),
    "festive_banner.png": (draw_festive_banner, (320, 88)),
}


def main() -> None:
    os.makedirs(TOWN_DIR, exist_ok=True)
    print(f"Generating {len(TOWN_BUILDERS)} outdoor Waddle Dee Town assets (scale={SCALE}x)...")
    for filename, (builder, expected_px) in TOWN_BUILDERS.items():
        grid = builder()
        actual_px = (grid.w * SCALE, grid.h * SCALE)
        assert actual_px == expected_px, f"{filename}: got {actual_px}, expected {expected_px}"
        out = grid.save(os.path.join(TOWN_DIR, filename), scale=SCALE)
        print(f"  {filename:24s} -> {actual_px[0]}x{actual_px[1]} ({grid.w}x{grid.h} logical) [{os.path.basename(out)}]")
    print(f"Done: {len(TOWN_BUILDERS)} town assets saved in {TOWN_DIR}")


if __name__ == "__main__":
    main()
