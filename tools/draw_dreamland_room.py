#!/usr/bin/env python3
"""Procedural Dream Land room environment & furniture generator.

Generates 17 cohesive pastel Dream Land pixel-art assets into `public/assets/room/`
at 4x Image.NEAREST scale (RGBA PNGs) sharing the warm-plum outline `(44, 30, 56)`.
"""
from __future__ import annotations

import os
from typing import Callable, Dict, Tuple

from pixel_art import (
    OUTLINE,
    ROOM_DIR,
    SCALE,
    Grid,
    autoline,
    draw_mini_star,
    hex_rgb,
    shade,
    tint,
)

# Shared Dream Land Pastel Palette
PAL = {
    # Floors & warm pastel woods
    "floor_a": hex_rgb("#FFF3D6"),
    "floor_b": hex_rgb("#FCE9C2"),
    "floor_seam": hex_rgb("#E5CBA0"),
    "floor_hi": hex_rgb("#FFF9EB"),
    "wood_cream": hex_rgb("#F7DFC4"),
    "wood_cream_sh": hex_rgb("#D8B898"),
    "wood_cream_hi": hex_rgb("#FFF2E2"),

    # Lavender-cream wainscoting walls
    "wall_top": hex_rgb("#EFE5FB"),
    "wall_top_pat": hex_rgb("#E4D4F7"),
    "wall_trim": hex_rgb("#FFF8EC"),
    "wall_trim_sh": hex_rgb("#D9C7E0"),
    "wall_wain": hex_rgb("#FBF0F4"),
    "wall_wain_sh": hex_rgb("#E7D0DC"),
    "wall_base": hex_rgb("#D2B4C8"),

    # Sky, clouds & rolling Dream Land hills
    "sky_top": hex_rgb("#88CEFF"),
    "sky_mid": hex_rgb("#ADE0FF"),
    "sky_low": hex_rgb("#D8F2FF"),
    "cloud": hex_rgb("#FFFFFF"),
    "cloud_sh": hex_rgb("#D6ECFA"),
    "hill_far": hex_rgb("#8AD894"),
    "hill_mid": hex_rgb("#68C87A"),
    "hill_mid_alt": hex_rgb("#79D488"),
    "hill_near": hex_rgb("#52B86A"),
    "hill_sh": hex_rgb("#3C9454"),
    "spire": hex_rgb("#FFE8F2"),
    "spire_sh": hex_rgb("#D8B8D8"),

    # Rose-pink & Mint furniture sets
    "pink": hex_rgb("#FFADC8"),
    "pink_hi": hex_rgb("#FFD4E4"),
    "pink_sh": hex_rgb("#DE7EA0"),
    "pink_deep": hex_rgb("#C25A82"),

    "mint": hex_rgb("#9AE8CE"),
    "mint_hi": hex_rgb("#C8F7E6"),
    "mint_sh": hex_rgb("#68C4A8"),
    "mint_deep": hex_rgb("#489E86"),

    # Lavender / Plum / Gold accents
    "lilac": hex_rgb("#D8B8FA"),
    "lilac_hi": hex_rgb("#EFE0FF"),
    "lilac_sh": hex_rgb("#AE86D8"),
    "gold": hex_rgb("#FFD54F"),
    "gold_hi": hex_rgb("#FFF5B8"),
    "gold_sh": hex_rgb("#D49624"),

    # Tech monitors & screens
    "bezel": hex_rgb("#FAF2F8"),
    "bezel_sh": hex_rgb("#C9BCD2"),
    "screen_bg": hex_rgb("#3C466E"),
    "screen_glow": hex_rgb("#72D8FF"),
    "screen_pink": hex_rgb("#FF9EC4"),
    "screen_mint": hex_rgb("#86F0C4"),
    "key_gray": hex_rgb("#E8E0EE"),
    "key_sh": hex_rgb("#B8ACC4"),

    # Plants, cushions, refreshments
    "pot": hex_rgb("#F2A07B"),
    "pot_hi": hex_rgb("#FFC4A4"),
    "pot_sh": hex_rgb("#C67252"),
    "leaf": hex_rgb("#5AC476"),
    "leaf_hi": hex_rgb("#92E49E"),
    "leaf_sh": hex_rgb("#3A9256"),
    "berry": hex_rgb("#F2526E"),
    "berry_sh": hex_rgb("#BA304A"),
    "cream": hex_rgb("#FFFBF0"),
    "cream_sh": hex_rgb("#E2D6C2"),
    "butter": hex_rgb("#FFE88A"),
    "butter_sh": hex_rgb("#D9B856"),
}


# ---------------------------------------------------------------------------
# 1. Seamless Tiles (no outer outline)
# ---------------------------------------------------------------------------
def draw_floor_tile() -> Grid:
    """Cozy pastel cream-butter wood/meadow plank tile (32x32 -> 128x128)."""
    g = Grid(32, 32)
    g.rect(0, 0, 31, 31, PAL["floor_a"])
    # Alternating warm honey-cream wooden floorboards
    for row in range(4):
        y0 = row * 8
        bg = PAL["floor_a"] if row % 2 == 0 else PAL["floor_b"]
        g.rect(0, y0, 31, y0 + 7, bg)
        g.hline(0, 31, y0, PAL["floor_hi"])
        g.hline(0, 31, y0 + 7, PAL["floor_seam"])
        # Staggered vertical plank joint
        jx = (row * 11 + 5) % 32
        g.vline(jx, y0 + 1, y0 + 6, PAL["floor_seam"])
        g.set((jx + 1) % 32, y0 + 2, PAL["floor_hi"])
        # Subtle warm grain flecks
        g.hline((jx + 5) % 28, (jx + 8) % 28 + 2, y0 + 3, PAL["floor_b"] if row % 2 == 0 else PAL["floor_a"])
    # Tiny subtle pastel star inlay dot on center plank
    g.set(16, 11, PAL["floor_hi"])
    g.set(15, 12, PAL["floor_hi"])
    g.set(17, 12, PAL["floor_hi"])
    g.set(16, 13, PAL["floor_hi"])
    return g


def draw_wall_tile() -> Grid:
    """Soft lavender-cream wainscoting wall tile (32x48 -> 128x192)."""
    g = Grid(32, 48)
    # Upper pastel lavender wallpaper with subtle diamond/star motif
    g.rect(0, 0, 31, 25, PAL["wall_top"])
    for x in range(0, 32, 8):
        g.vline(x, 0, 25, PAL["wall_top_pat"])
    for sx, sy in ((4, 6), (20, 6), (12, 16), (28, 16)):
        g.set(sx, sy - 1, PAL["wall_trim"])
        g.set(sx, sy + 1, PAL["wall_trim"])
        g.set(sx - 1, sy, PAL["wall_trim"])
        g.set(sx + 1, sy, PAL["wall_trim"])
        g.set(sx, sy, PAL["gold_hi"])

    # Chair-rail molding
    g.hline(0, 31, 26, PAL["wall_trim"])
    g.hline(0, 31, 27, PAL["wall_trim"])
    g.hline(0, 31, 28, PAL["wall_trim_sh"])

    # Lower cream-rose wainscoting panels
    g.rect(0, 29, 31, 44, PAL["wall_wain"])
    for px in (3, 18):
        g.rect(px, 31, px + 10, 42, PAL["wall_wain_sh"])
        g.rect(px + 1, 32, px + 9, 41, PAL["wall_wain"])
        g.hline(px + 1, px + 9, 32, PAL["wall_trim"])

    # Baseboard
    g.hline(0, 31, 45, PAL["wall_trim"])
    g.rect(0, 46, 31, 47, PAL["wall_base"])
    return g


# ---------------------------------------------------------------------------
# 2. Scenic Dream Land Window & Wall Decor
# ---------------------------------------------------------------------------
def draw_window_hills() -> Grid:
    """Wide scenic Dream Land window: sky, clouds, checkered rolling hills & star spire (96x52 -> 384x208)."""
    g = Grid(96, 52)
    # Outer cream frame
    g.rect(3, 3, 92, 46, PAL["cream"])
    g.rect(5, 5, 90, 43, PAL["sky_top"])

    # Sky gradient bands
    g.rect(5, 5, 90, 14, PAL["sky_top"])
    g.rect(5, 15, 90, 24, PAL["sky_mid"])
    g.rect(5, 25, 90, 34, PAL["sky_low"])

    # Puffy pastel clouds
    for cx, cy, r in ((18, 12, 4), (23, 11, 5), (28, 13, 3), (68, 11, 4), (74, 10, 5), (80, 12, 4)):
        g.disc(cx, cy, r, PAL["cloud"])
    for cx, cy in ((18, 15), (23, 15), (68, 14), (74, 14), (80, 15)):
        g.hline(cx - 3, cx + 3, cy, PAL["cloud_sh"])

    # Distant tiny fairy-tale Star Spire on horizon!
    g.rect(45, 20, 51, 32, PAL["spire"])
    g.vline(51, 20, 32, PAL["spire_sh"])
    g.triangle(44, 20, 52, 20, 48, 13, PAL["pink"])
    g.vline(48, 10, 13, PAL["gold"])
    g.set(48, 9, PAL["gold_hi"])
    g.rect(47, 24, 49, 27, PAL["sky_top"])

    # Rolling Dream Land green hills (layered ellipses + classic subtle checker blocks!)
    g.ellipse(24, 39, 26, 12, PAL["hill_far"])
    g.ellipse(72, 38, 28, 13, PAL["hill_far"])
    g.ellipse(48, 43, 32, 13, PAL["hill_mid"])
    # Checkered Dreamland hill pattern
    for y in range(32, 44):
        for x in range(6, 90):
            if g.get(x, y)[:3] == PAL["hill_mid"] and ((x // 4) + (y // 4)) % 2 == 0:
                g.set(x, y, PAL["hill_mid_alt"])
    g.ellipse(16, 46, 22, 9, PAL["hill_near"])
    g.ellipse(80, 46, 24, 9, PAL["hill_near"])
    # Tiny pastel wildflowers on the foreground hill
    for fx, fy, fc in ((12, 40, PAL["pink"]), (22, 41, PAL["gold"]), (76, 40, PAL["cream"]), (85, 41, PAL["pink"])):
        g.set(fx, fy, fc)

    # Re-mask inner frame cleanly so hills never bleed past window border
    g.rect(0, 0, 95, 2, None)
    g.rect(0, 47, 95, 51, None)
    g.rect(0, 0, 2, 51, None)
    g.rect(93, 0, 95, 51, None)

    # Cream window frame, mullions & sill
    g.rect(3, 3, 92, 5, PAL["cream"])
    g.rect(3, 3, 5, 45, PAL["cream"])
    g.rect(90, 3, 92, 45, PAL["cream"])
    # Center-left & center-right mullions
    g.rect(33, 5, 34, 43, PAL["cream"])
    g.rect(61, 5, 62, 43, PAL["cream"])
    g.hline(5, 90, 21, PAL["cream"])
    # Subtle inner shadow under top frame
    g.hline(6, 89, 6, PAL["cream_sh"])
    # Window sill
    g.rect(2, 44, 93, 47, PAL["cream"])
    g.hline(2, 93, 44, PAL["cloud"])
    g.hline(2, 93, 47, PAL["cream_sh"])
    # Cute pink curtain ties at top corners
    g.triangle(6, 6, 17, 6, 6, 18, PAL["pink"])
    g.triangle(89, 6, 78, 6, 89, 18, PAL["pink"])
    g.line(6, 17, 16, 6, PAL["pink_sh"])
    g.line(89, 17, 79, 6, PAL["pink_sh"])

    autoline(g, OUTLINE)
    return g


def draw_banner_dreamland() -> Grid:
    """Pastel wall pennant bunting banner with stars (80x22 -> 320x88)."""
    g = Grid(80, 22)
    # Gentle scalloped hanging cord
    cord_ys = []
    for x in range(3, 77):
        t = (x - 40) / 37.0
        y = int(round(3 + (1.0 - t * t) * 4))
        cord_ys.append((x, y))
        g.set(x, y, PAL["gold_sh"])
        g.set(x, y + 1, PAL["gold"])

    # 7 pastel triangular pennants hanging from cord
    flag_colors = [
        (PAL["pink"], PAL["pink_sh"]),
        (PAL["butter"], PAL["butter_sh"]),
        (PAL["mint"], PAL["mint_sh"]),
        (PAL["lilac"], PAL["lilac_sh"]),
        (PAL["sky_mid"], PAL["sky_top"]),
        (PAL["pink"], PAL["pink_sh"]),
        (PAL["mint"], PAL["mint_sh"]),
    ]
    for i, (fc, fsh) in enumerate(flag_colors):
        fx0 = 6 + i * 10
        fx1 = fx0 + 8
        mid = (fx0 + fx1) // 2
        t = (mid - 40) / 37.0
        top_y = int(round(4 + (1.0 - t * t) * 4))
        g.triangle(fx0, top_y, fx1, top_y, mid, top_y + 10, fc)
        g.line(mid, top_y + 10, fx1, top_y, fsh)
        # Cute tiny white star center on every pennant
        g.set(mid, top_y + 3, PAL["cloud"])
        g.set(mid, top_y + 5, PAL["cloud"])
        g.set(mid - 1, top_y + 4, PAL["cloud"])
        g.set(mid + 1, top_y + 4, PAL["cloud"])
        g.set(mid, top_y + 4, PAL["gold_hi"])

    autoline(g, OUTLINE)
    return g


def draw_star_lamp() -> Grid:
    """Glowing golden star floor lamp (24x44 -> 96x176)."""
    g = Grid(24, 44)
    cx = 12
    # Stand & pastel scalloped base
    g.rect(cx - 1, 16, cx + 1, 38, PAL["cream"])
    g.vline(cx + 1, 16, 38, PAL["cream_sh"])
    g.ellipse(cx, 39, 6.2, 2.6, PAL["gold"])
    g.hline(cx - 5, cx + 5, 40, PAL["gold_sh"])
    g.hline(cx - 4, cx + 3, 38, PAL["gold_hi"])

    # Big glowing golden 5-point star lamp shade!
    sy = 11
    g.disc(cx, sy, 5, PAL["gold"])
    g.triangle(cx - 3, sy - 3, cx + 3, sy - 3, cx, 2, PAL["gold"])
    g.triangle(cx - 3, sy - 2, cx - 3, sy + 2, 2, sy - 1, PAL["gold"])
    g.triangle(cx + 3, sy - 2, cx + 3, sy + 2, 22, sy - 1, PAL["gold"])
    g.triangle(cx - 4, sy + 2, cx, sy + 2, 5, 19, PAL["gold_sh"])
    g.triangle(cx + 4, sy + 2, cx, sy + 2, 19, 19, PAL["gold_sh"])
    # Warm inner glow center
    g.disc(cx, sy, 3, PAL["gold_hi"])
    g.disc(cx - 1, sy - 1, 1, PAL["cloud"])

    autoline(g, OUTLINE)
    # Soft warm ambient halo pixels (semi-transparent outside outline!)
    for y in range(24):
        for x in range(24):
            if g.get(x, y)[3] == 0:
                d2 = (x - cx) ** 2 + (y - sy) ** 2
                if d2 <= 115:
                    a = max(12, int(68 * (1.0 - d2 / 120.0)))
                    g.set(x, y, (255, 232, 128, a))
    return g


# ---------------------------------------------------------------------------
# 3. Workstations, Chairs, Standby Cloud Pad, Coordinator Desk
# ---------------------------------------------------------------------------
def _draw_worker_desk(main: Tuple[int, int, int], hi: Tuple[int, int, int], sh: Tuple[int, int, int], deep: Tuple[int, int, int], sticky: Tuple[int, int, int]) -> Grid:
    """Cozy pastel workstation desk with Dreamland monitor & keyboard (56x38 -> 224x152)."""
    g = Grid(56, 38)
    # Cute rounded pastel monitor
    g.rect(17, 2, 39, 16, PAL["bezel"])
    g.hline(17, 39, 2, PAL["cloud"])
    g.hline(17, 39, 16, PAL["bezel_sh"])
    g.rect(19, 4, 37, 14, PAL["screen_bg"])
    # Mini Dreamland dashboard / code lines on screen
    g.hline(21, 31, 6, PAL["screen_glow"])
    g.hline(21, 28, 8, PAL["screen_pink"])
    g.hline(21, 34, 10, PAL["screen_mint"])
    g.hline(21, 26, 12, PAL["gold_hi"])
    g.set(35, 13, PAL["mint"])  # tiny power LED
    # Sticky note on monitor corner
    g.rect(36, 4, 39, 7, sticky)
    # Monitor stand
    g.rect(26, 17, 30, 19, PAL["bezel_sh"])
    g.rect(22, 19, 34, 20, PAL["bezel"])

    # Desktop slab
    g.rect(3, 20, 52, 24, PAL["cream"])
    g.hline(3, 52, 20, PAL["cloud"])
    g.hline(3, 52, 24, PAL["cream_sh"])

    # Cute pastel keyboard + mouse
    g.rect(16, 19, 34, 21, PAL["key_gray"])
    g.hline(16, 34, 21, PAL["key_sh"])
    for kx in range(18, 33, 3):
        g.set(kx, 20, PAL["cloud"])
    g.rect(40, 20, 43, 21, PAL["key_gray"])
    g.set(41, 20, PAL["cloud"])
    # Tiny star mug on left side of desk
    g.rect(7, 16, 11, 20, main)
    g.hline(8, 10, 16, PAL["cream"])
    g.set(12, 18, main)

    # Desk body + pastel drawer pedestals
    g.rect(4, 25, 51, 36, main)
    g.hline(4, 51, 25, hi)
    g.hline(4, 51, 36, deep)
    # Recessed knee well
    g.rect(18, 25, 37, 34, sh)
    g.rect(19, 26, 36, 33, PAL["cream_sh"])
    # Left & right drawer stacks
    for dx in (6, 39):
        g.rect(dx, 26, dx + 10, 30, sh)
        g.rect(dx + 1, 27, dx + 9, 29, main)
        g.hline(dx + 3, dx + 7, 28, PAL["gold"])
        g.rect(dx, 31, dx + 10, 35, sh)
        g.rect(dx + 1, 32, dx + 9, 34, main)
        g.hline(dx + 3, dx + 7, 33, PAL["gold"])
    # Little gold star sticker on front apron
    g.set(27, 28, PAL["gold_hi"])
    g.set(28, 28, PAL["gold"])

    autoline(g, OUTLINE)
    return g


def draw_desk_pink() -> Grid:
    return _draw_worker_desk(PAL["pink"], PAL["pink_hi"], PAL["pink_sh"], PAL["pink_deep"], PAL["gold"])


def draw_desk_mint() -> Grid:
    return _draw_worker_desk(PAL["mint"], PAL["mint_hi"], PAL["mint_sh"], PAL["mint_deep"], PAL["pink"])


def draw_chair_cloud() -> Grid:
    """Fluffy cloud-shaped pastel desk chair (24x28 -> 96x112)."""
    g = Grid(24, 28)
    cx = 12
    # Swivel stem & casters
    g.vline(cx, 18, 24, PAL["bezel_sh"])
    g.hline(6, 18, 24, PAL["bezel_sh"])
    g.set(6, 25, PAL["pink_sh"])
    g.set(12, 25, PAL["pink_sh"])
    g.set(18, 25, PAL["pink_sh"])

    # Fluffy cloud backrest (overlapping cloud puffs)
    g.disc(8, 10, 4, PAL["cloud"])
    g.disc(12, 8, 5, PAL["cloud"])
    g.disc(16, 10, 4, PAL["cloud"])
    g.rect(5, 10, 19, 15, PAL["cloud"])
    g.hline(6, 18, 14, PAL["cloud_sh"])
    g.hline(7, 17, 15, PAL["cloud_sh"])

    # Plush seat cushion
    g.ellipse(cx, 17, 7.2, 2.4, PAL["cloud"])
    g.hline(6, 18, 18, PAL["cloud_sh"])
    g.hline(8, 16, 16, PAL["pink_hi"])

    autoline(g, OUTLINE)
    return g


def draw_boss_desk_star() -> Grid:
    """Wide Star Coordinator desk with golden star emblem & star-inbox tray (88x42 -> 352x168)."""
    g = Grid(88, 42)
    # Desktop surface
    g.rect(3, 10, 84, 16, PAL["cream"])
    g.hline(3, 84, 10, PAL["cloud"])
    g.hline(3, 84, 16, PAL["cream_sh"])

    # Tidy star-inbox tray on left (holding cream scrolls!)
    g.rect(9, 6, 25, 11, PAL["gold"])
    g.rect(10, 5, 24, 9, PAL["cream"])
    g.hline(11, 23, 6, PAL["cream_sh"])
    g.hline(11, 23, 8, PAL["cream_sh"])
    g.rect(9, 9, 25, 11, PAL["gold"])
    g.hline(9, 25, 11, PAL["gold_sh"])

    # Mini golden coordinator service bell (center-right)
    g.ellipse(62, 10, 3.2, 2.2, PAL["gold"])
    g.set(62, 7, PAL["gold_hi"])
    g.hline(59, 65, 11, PAL["gold_sh"])

    # Pastel rose tea mug on right
    g.rect(72, 6, 77, 11, PAL["pink"])
    g.hline(73, 76, 6, PAL["cream"])
    g.set(78, 8, PAL["pink"])
    g.set(78, 9, PAL["pink"])

    # Front desk facade in plush rose-pink & cream trim
    g.rect(5, 17, 82, 39, PAL["pink"])
    g.hline(5, 82, 17, PAL["pink_hi"])
    g.hline(5, 82, 39, PAL["pink_deep"])
    # Three decorative cream-bordered panels
    for px0, px1 in ((8, 26), (31, 56), (61, 79)):
        g.rect(px0, 20, px1, 36, PAL["pink_sh"])
        g.rect(px0 + 1, 21, px1 - 1, 35, PAL["pink"])
        g.hline(px0 + 1, px1 - 1, 21, PAL["pink_hi"])

    # Prominent central Golden Star Emblem on coordinator desk!
    cx, cy = 44, 28
    g.disc(cx, cy, 4, PAL["gold"])
    g.triangle(cx - 3, cy - 2, cx + 3, cy - 2, cx, cy - 7, PAL["gold"])
    g.triangle(cx - 2, cy - 3, cx - 2, cy + 2, cx - 7, cy - 1, PAL["gold"])
    g.triangle(cx + 2, cy - 3, cx + 2, cy + 2, cx + 7, cy - 1, PAL["gold"])
    g.triangle(cx - 4, cy + 1, cx, cy + 2, cx - 5, cy + 6, PAL["gold_sh"])
    g.triangle(cx + 4, cy + 1, cx, cy + 2, cx + 5, cy + 6, PAL["gold_sh"])
    g.disc(cx, cy, 2, PAL["gold_hi"])
    g.set(cx - 1, cy - 1, PAL["cloud"])

    autoline(g, OUTLINE)
    # Soft un-outlined warm steam wisp above tea mug
    g.set(74, 4, (255, 255, 255, 180))
    g.set(75, 3, (255, 255, 255, 130))
    return g


def draw_boss_chair() -> Grid:
    """Plush rose-and-gold coordinator armchair (30x36 -> 120x144)."""
    g = Grid(30, 36)
    cx = 15
    # High rounded plush backrest
    g.ellipse(cx, 12, 9.2, 8.2, PAL["pink"])
    g.rect(6, 12, 24, 28, PAL["pink"])
    g.rect(7, 13, 23, 26, PAL["pink"])
    # Gold side piping & armrests
    g.rect(4, 15, 6, 27, PAL["pink_sh"])
    g.rect(24, 15, 26, 27, PAL["pink_sh"])
    g.vline(6, 13, 26, PAL["gold"])
    g.vline(24, 13, 26, PAL["gold"])
    # Tufted gold cushion buttons
    for by in (12, 18, 23):
        for bx in (11, 15, 19):
            g.set(bx, by, PAL["gold"])
            g.set(bx, by + 1, PAL["pink_sh"])
    # Golden star finial on top of chair
    draw_mini_star(g, cx, 4, PAL["gold"], PAL["gold_hi"])
    # Base & wooden legs
    g.rect(7, 28, 23, 30, PAL["gold"])
    g.hline(7, 23, 30, PAL["gold_sh"])
    g.rect(9, 31, 11, 33, PAL["wood_cream_sh"])
    g.rect(19, 31, 21, 33, PAL["wood_cream_sh"])

    autoline(g, OUTLINE)
    return g


def draw_cushion_meadow() -> Grid:
    """Cozy round meadow lounge cushion (28x18 -> 112x72)."""
    g = Grid(28, 18)
    cx, cy = 14, 10
    g.ellipse(cx, cy + 1, 11.4, 5.6, PAL["mint_sh"])
    g.ellipse(cx, cy - 1, 11.0, 5.2, PAL["mint"])
    g.ellipse(cx - 2, cy - 2, 7.6, 3.2, PAL["mint_hi"])
    # Soft quilted radial seams + golden center button
    g.line(cx - 8, cy - 1, cx + 8, cy - 1, PAL["mint_sh"])
    g.line(cx, cy - 5, cx, cy + 3, PAL["mint_sh"])
    g.disc(cx, cy - 1, 2, PAL["gold"])
    g.set(cx - 1, cy - 2, PAL["gold_hi"])

    autoline(g, OUTLINE)
    return g


def draw_cloud_pad() -> Grid:
    """Soft floating cloud workstation mat with mini laptop for standby agents 9-30 (38x26 -> 152x104)."""
    g = Grid(38, 26)
    cx = 19
    # Fluffy cloud mat base
    g.ellipse(cx, 17, 16.0, 6.2, PAL["cloud_sh"])
    g.ellipse(cx, 15, 15.6, 5.8, PAL["cloud"])
    for px, py, r in ((8, 14, 4), (14, 12, 5), (24, 12, 5), (30, 14, 4)):
        g.disc(px, py, r, PAL["cloud"])
    g.hline(9, 29, 19, PAL["cloud_sh"])
    g.hline(11, 27, 20, PAL["sky_low"])
    # Tiny golden star corner accent on cloud
    g.set(7, 16, PAL["gold"])
    g.set(31, 16, PAL["pink"])

    # Cute open pastel mini-laptop perched near front-center of cloud pad!
    # Laptop screen lid
    g.rect(13, 3, 25, 11, PAL["pink"])
    g.hline(13, 25, 3, PAL["pink_hi"])
    g.rect(14, 4, 24, 10, PAL["screen_bg"])
    g.hline(16, 22, 6, PAL["screen_glow"])
    g.hline(16, 20, 8, PAL["screen_mint"])
    # Laptop keyboard deck
    g.triangle(12, 12, 26, 12, 28, 15, PAL["pink_hi"])
    g.triangle(12, 12, 10, 15, 28, 15, PAL["pink_hi"])
    g.hline(11, 27, 15, PAL["pink_sh"])
    g.hline(13, 25, 13, PAL["key_gray"])

    autoline(g, OUTLINE)
    return g


def draw_lounge_rug() -> Grid:
    """Pastel star-patterned lounge rug (96x56 -> 384x224)."""
    g = Grid(96, 56)
    cx, cy = 48, 28
    # Outer cream-butter braided border
    g.ellipse(cx, cy, 44.0, 24.5, PAL["butter"])
    g.ellipse(cx, cy, 41.5, 22.2, PAL["cream"])
    # Main soft lilac rug field
    g.ellipse(cx, cy, 38.5, 20.0, PAL["lilac"])
    g.ellipse(cx, cy, 35.5, 17.6, PAL["lilac_hi"])
    # Inner pastel rose oval ring
    g.ellipse(cx, cy, 26.0, 12.2, PAL["pink_hi"])
    g.ellipse(cx, cy, 23.0, 10.2, PAL["lilac_hi"])
    # Scattered golden Dream Land stars
    draw_mini_star(g, cx, cy, PAL["gold"], PAL["gold_hi"])
    for sx, sy in ((22, 28), (74, 28), (48, 14), (48, 42), (32, 19), (64, 19), (32, 37), (64, 37)):
        draw_mini_star(g, sx, sy, PAL["gold"], PAL["gold_hi"])

    autoline(g, OUTLINE)
    return g


# ---------------------------------------------------------------------------
# 4. Cozy Props: Bookshelf, Potted Starplant, Coffee/Maxim Bar, Trash Bin
# ---------------------------------------------------------------------------
def draw_bookshelf_pastel() -> Grid:
    """Pastel wood bookshelf with colorful books & mini star trophy (44x62 -> 176x248)."""
    g = Grid(44, 62)
    # Mini golden star trophy on top shelf crown
    g.rect(18, 9, 25, 11, PAL["gold_sh"])
    g.vline(21, 7, 9, PAL["gold"])
    g.vline(22, 7, 9, PAL["gold"])
    draw_mini_star(g, 22, 4, PAL["gold"], PAL["gold_hi"])

    # Pastel cream-rose wood bookcase frame
    g.rect(3, 11, 40, 59, PAL["wood_cream"])
    g.hline(3, 40, 11, PAL["wood_cream_hi"])
    g.vline(3, 11, 59, PAL["wood_cream_sh"])
    g.vline(40, 11, 59, PAL["wood_cream_sh"])
    g.hline(3, 40, 59, PAL["wood_cream_sh"])

    book_colors = [
        PAL["pink"], PAL["mint"], PAL["sky_top"], PAL["gold"],
        PAL["lilac"], PAL["berry"], PAL["pot"], PAL["leaf"],
    ]
    # 4 book shelves
    for s_idx, sy in enumerate((14, 26, 38, 50)):
        g.rect(6, sy, 37, sy + 8, PAL["wood_cream_sh"])
        bx = 7
        bi = s_idx * 3
        while bx <= 34:
            bw = 3 if (bi % 3 != 0) else 4
            bh = 7 if (bi % 2 == 0) else 8
            if bx + bw > 37:
                break
            bc = book_colors[bi % len(book_colors)]
            g.rect(bx, sy + 9 - bh, bx + bw - 1, sy + 8, bc)
            g.vline(bx + bw - 1, sy + 9 - bh, sy + 8, shade(bc, 0.78))
            g.hline(bx, bx + bw - 2, sy + 9 - bh + 2, tint(bc, 0.45))
            bx += bw + 1
            bi += 1
        # Shelf plank edge
        g.rect(5, sy + 9, 38, sy + 10, PAL["wood_cream"])
        g.hline(5, 38, sy + 9, PAL["wood_cream_hi"])

    autoline(g, OUTLINE)
    return g


def draw_potted_starplant() -> Grid:
    """Cute potted Dreamland star-flower sprout (24x34 -> 96x136)."""
    g = Grid(24, 34)
    cx = 12
    # Terracotta-peach glazed pot
    g.triangle(6, 20, 18, 20, 16, 31, PAL["pot"])
    g.triangle(6, 20, 8, 31, 16, 31, PAL["pot"])
    g.rect(5, 18, 19, 21, PAL["pot"])
    g.hline(5, 19, 18, PAL["pot_hi"])
    g.hline(6, 18, 21, PAL["pot_sh"])
    g.vline(16, 22, 31, PAL["pot_sh"])
    g.hline(8, 16, 31, PAL["pot_sh"])
    # Cute star emblem on pot
    g.set(cx, 25, PAL["gold_hi"])
    g.set(cx - 1, 26, PAL["gold"])
    g.set(cx + 1, 26, PAL["gold"])

    # Lush emerald-mint leaves
    g.vline(cx, 9, 18, PAL["leaf_sh"])
    g.ellipse(cx - 5, 14, 4.4, 2.5, PAL["leaf"])
    g.ellipse(cx + 5, 14, 4.4, 2.5, PAL["leaf"])
    g.ellipse(cx - 4, 13, 2.4, 1.2, PAL["leaf_hi"])
    g.ellipse(cx + 4, 13, 2.4, 1.2, PAL["leaf_hi"])
    g.ellipse(cx - 3, 17, 3.2, 1.8, PAL["leaf_sh"])
    g.ellipse(cx + 3, 17, 3.2, 1.8, PAL["leaf_sh"])

    # Cheerful golden star-flower bloom on top!
    draw_mini_star(g, cx, 7, PAL["gold"], PAL["gold_hi"])
    g.set(cx, 7, PAL["pink"])

    autoline(g, OUTLINE)
    return g


def draw_coffee_bar() -> Grid:
    """Cozy pastel tea & strawberry maxim-cake refreshment counter (64x46 -> 256x184)."""
    g = Grid(64, 46)
    # Pastel cafe counter body
    g.rect(4, 19, 59, 43, PAL["wood_cream"])
    g.rect(3, 16, 60, 20, PAL["cream"])
    g.hline(3, 60, 16, PAL["cloud"])
    g.hline(3, 60, 20, PAL["cream_sh"])
    # Striped strawberry-and-cream counter awning trim
    for x in range(5, 59):
        c = PAL["pink"] if ((x - 5) // 4) % 2 == 0 else PAL["cream"]
        g.vline(x, 21, 25, c)
    g.hline(5, 58, 25, PAL["pink_sh"])
    # Lower cabinet doors with golden knobs
    for dx in (8, 34):
        g.rect(dx, 28, dx + 21, 41, PAL["wood_cream_sh"])
        g.rect(dx + 1, 29, dx + 20, 40, PAL["wood_cream"])
        g.set(dx + 10, 34, PAL["gold"])

    # Pastel mint teapot on left counter
    g.ellipse(14, 12, 4.2, 3.6, PAL["mint"])
    g.ellipse(13, 11, 2.0, 1.6, PAL["mint_hi"])
    g.line(18, 12, 21, 9, PAL["mint"])
    g.ring(9, 12, 2, PAL["mint_sh"])
    g.set(14, 8, PAL["gold"])

    # Stacked teacups in center
    g.rect(26, 12, 31, 15, PAL["pink"])
    g.rect(27, 9, 30, 11, PAL["lilac"])
    g.hline(26, 31, 15, PAL["pink_sh"])

    # Strawberry shortcake / Maxim pastry under glass dome on right!
    g.hline(39, 55, 15, PAL["gold"])
    g.rect(42, 10, 52, 14, PAL["cream"])
    g.hline(42, 52, 12, PAL["pink"])     # strawberry jam layer
    g.disc(47, 8, 2, PAL["berry"])       # strawberry / maxim topper
    g.set(47, 7, PAL["pink_hi"])
    g.set(47, 6, PAL["leaf"])
    # Glass dome arc shine
    g.ring(47, 13, 7, (215, 244, 255, 190), squash=1.0)
    g.rect(39, 16, 55, 19, PAL["cream"])
    g.hline(39, 55, 20, PAL["cream_sh"])

    autoline(g, OUTLINE)
    # Soft un-outlined steam wisps above teapot spout
    g.set(22, 7, (255, 255, 255, 190))
    g.set(23, 5, (255, 255, 255, 140))
    return g


def draw_trash_bin() -> Grid:
    """Cute pastel lavender-pink star trash bin (20x24 -> 80x96)."""
    g = Grid(20, 24)
    cx = 10
    # Tapered bin silhouette
    g.triangle(4, 6, 16, 6, 14, 21, PAL["lilac"])
    g.triangle(4, 6, 6, 21, 14, 21, PAL["lilac"])
    g.vline(15, 7, 18, PAL["lilac_sh"])
    g.vline(14, 15, 21, PAL["lilac_sh"])
    g.hline(6, 14, 21, PAL["lilac_sh"])
    # Dark open rim + pastel lip
    g.ellipse(cx, 6, 6.2, 2.2, PAL["pink"])
    g.ellipse(cx, 6, 4.6, 1.3, PAL["screen_bg"])
    # Cute crumpled paper peeking slightly & gold star badge on front
    g.set(cx - 2, 5, PAL["cream"])
    g.set(cx - 1, 6, PAL["cream_sh"])
    draw_mini_star(g, cx, 14, PAL["gold"], PAL["gold_hi"])

    autoline(g, OUTLINE)
    return g


ROOM_GENERATORS: Dict[str, Callable[[], Grid]] = {
    "floor_tile.png": draw_floor_tile,
    "wall_tile.png": draw_wall_tile,
    "window_hills.png": draw_window_hills,
    "star_lamp.png": draw_star_lamp,
    "desk_pink.png": draw_desk_pink,
    "desk_mint.png": draw_desk_mint,
    "chair_cloud.png": draw_chair_cloud,
    "boss_desk_star.png": draw_boss_desk_star,
    "boss_chair.png": draw_boss_chair,
    "cushion_meadow.png": draw_cushion_meadow,
    "cloud_pad.png": draw_cloud_pad,
    "lounge_rug.png": draw_lounge_rug,
    "bookshelf_pastel.png": draw_bookshelf_pastel,
    "potted_starplant.png": draw_potted_starplant,
    "coffee_bar.png": draw_coffee_bar,
    "trash_bin.png": draw_trash_bin,
    "banner_dreamland.png": draw_banner_dreamland,
}


def main() -> None:
    os.makedirs(ROOM_DIR, exist_ok=True)
    print(f"Generating {len(ROOM_GENERATORS)} Dreamland Office room assets (scale={SCALE}x)...")
    for filename, fn in ROOM_GENERATORS.items():
        grid = fn()
        out_path = grid.save(os.path.join(ROOM_DIR, filename), scale=SCALE)
        print(f"  {filename:24s} -> {grid.w * SCALE}x{grid.h * SCALE} ({os.path.relpath(out_path, os.path.dirname(ROOM_DIR))})")
    print(f"Done: {len(ROOM_GENERATORS)} room assets generated in {ROOM_DIR}")


if __name__ == "__main__":
    main()
