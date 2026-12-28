#!/usr/bin/env python3
"""Procedural pixel-art engine for Waddle Dee Town (Kirby Agents).

Renders crisp integer-grid sprites and environment tiles with zero anti-aliasing,
a cohesive warm-plum 1px outline so pastel Dream Land palettes pop cleanly, and
4x Image.NEAREST upscaling to RGBA PNGs.
"""
from __future__ import annotations

import os
from typing import Callable, Dict, Optional, Tuple, Union
from PIL import Image

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(TOOLS_DIR)
ASSETS_DIR = os.path.join(REPO_ROOT, "public", "assets")
CAST_DIR = os.path.join(ASSETS_DIR, "cast")
TOWN_DIR = os.path.join(ASSETS_DIR, "town")

SCALE = 4

# Warm-plum dark outline so pastel pinks, mints, creams, and sky blues pop!
OUTLINE: Tuple[int, int, int] = (44, 30, 56)

Color = Union[Tuple[int, int, int], Tuple[int, int, int, int]]


def hex_rgb(value: str) -> Tuple[int, int, int]:
    """Convert '#RRGGBB' (or 'RRGGBB') to an (R, G, B) tuple."""
    s = value.lstrip("#")
    if len(s) != 6:
        raise ValueError(f"Expected 6-digit hex color, got {value!r}")
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))


def clamp_byte(v: float) -> int:
    return max(0, min(255, int(round(v))))


def shade(rgb: Tuple[int, int, int], factor: float) -> Tuple[int, int, int]:
    """Multiply RGB brightness by factor (<1 darkens, >1 lightens) with slight warm/cool shift."""
    r, g, b = rgb[:3]
    if factor < 1.0:
        # Subtle plum-ward cool shadow for cohesive pastel shading
        return (
            clamp_byte(r * factor * 0.98),
            clamp_byte(g * factor * 0.94),
            clamp_byte(b * factor * 1.03),
        )
    return (
        clamp_byte(r * factor),
        clamp_byte(g * factor),
        clamp_byte(b * factor),
    )


def tint(rgb: Tuple[int, int, int], amount: float) -> Tuple[int, int, int]:
    """Blend RGB toward warm white (255, 252, 246) by amount in [0, 1]."""
    r, g, b = rgb[:3]
    return (
        clamp_byte(r + (255 - r) * amount),
        clamp_byte(g + (252 - g) * amount),
        clamp_byte(b + (246 - b) * amount),
    )


def mix(c1: Tuple[int, int, int], c2: Tuple[int, int, int], t: float) -> Tuple[int, int, int]:
    """Linearly interpolate between two RGB colors."""
    return (
        clamp_byte(c1[0] + (c2[0] - c1[0]) * t),
        clamp_byte(c1[1] + (c2[1] - c1[1]) * t),
        clamp_byte(c1[2] + (c2[2] - c1[2]) * t),
    )


def _to_rgba(c: Color) -> Tuple[int, int, int, int]:
    if len(c) == 4:
        return (int(c[0]), int(c[1]), int(c[2]), int(c[3]))
    return (int(c[0]), int(c[1]), int(c[2]), 255)


class Grid:
    """Integer-coordinate RGBA pixel canvas."""

    def __init__(self, w: int, h: int) -> None:
        self.w = int(w)
        self.h = int(h)
        self.img = Image.new("RGBA", (self.w, self.h), (0, 0, 0, 0))
        self.px = self.img.load()

    def copy(self) -> "Grid":
        g = Grid(self.w, self.h)
        g.img = self.img.copy()
        g.px = g.img.load()
        return g

    def set(self, x: int, y: int, c: Optional[Color]) -> None:
        ix, iy = int(x), int(y)
        if 0 <= ix < self.w and 0 <= iy < self.h:
            if c is None:
                self.px[ix, iy] = (0, 0, 0, 0)
            else:
                rgba = _to_rgba(c)
                if rgba[3] == 255:
                    self.px[ix, iy] = rgba
                elif rgba[3] > 0:
                    # Porter-Duff source-over alpha blend
                    dst = self.px[ix, iy]
                    sa = rgba[3] / 255.0
                    da = dst[3] / 255.0
                    oa = sa + da * (1.0 - sa)
                    if oa <= 0:
                        self.px[ix, iy] = (0, 0, 0, 0)
                    else:
                        r = (rgba[0] * sa + dst[0] * da * (1.0 - sa)) / oa
                        g = (rgba[1] * sa + dst[1] * da * (1.0 - sa)) / oa
                        b = (rgba[2] * sa + dst[2] * da * (1.0 - sa)) / oa
                        self.px[ix, iy] = (clamp_byte(r), clamp_byte(g), clamp_byte(b), clamp_byte(oa * 255))

    def get(self, x: int, y: int) -> Tuple[int, int, int, int]:
        ix, iy = int(x), int(y)
        if 0 <= ix < self.w and 0 <= iy < self.h:
            return self.px[ix, iy]
        return (0, 0, 0, 0)

    def rect(self, x0: int, y0: int, x1: int, y1: int, c: Optional[Color]) -> None:
        xa, xb = (x0, x1) if x0 <= x1 else (x1, x0)
        ya, yb = (y0, y1) if y0 <= y1 else (y1, y0)
        for y in range(ya, yb + 1):
            for x in range(xa, xb + 1):
                self.set(x, y, c)

    def hline(self, x0: int, x1: int, y: int, c: Optional[Color]) -> None:
        xa, xb = (x0, x1) if x0 <= x1 else (x1, x0)
        for x in range(xa, xb + 1):
            self.set(x, y, c)

    def vline(self, x: int, y0: int, y1: int, c: Optional[Color]) -> None:
        ya, yb = (y0, y1) if y0 <= y1 else (y1, y0)
        for y in range(ya, yb + 1):
            self.set(x, y, c)

    def disc(self, cx: int, cy: int, r: int, c: Optional[Color], squash: float = 1.0) -> None:
        if r <= 0:
            self.set(cx, cy, c)
            return
        ry = int(round(r / squash)) + 1 if squash > 0 else r
        r2 = r * r + 0.5
        for dy in range(-ry, ry + 1):
            for dx in range(-r, r + 1):
                if dx * dx + (dy * squash) ** 2 <= r2:
                    self.set(cx + dx, cy + dy, c)

    def ellipse(self, cx: float, cy: float, rx: float, ry: float, c: Optional[Color]) -> None:
        if rx <= 0 or ry <= 0:
            self.set(int(round(cx)), int(round(cy)), c)
            return
        x0 = int(cx - rx) - 1
        x1 = int(cx + rx) + 1
        y0 = int(cy - ry) - 1
        y1 = int(cy + ry) + 1
        inv_rx2 = 1.0 / (rx * rx)
        inv_ry2 = 1.0 / (ry * ry)
        for y in range(y0, y1 + 1):
            dy = y - cy
            for x in range(x0, x1 + 1):
                dx = x - cx
                if (dx * dx) * inv_rx2 + (dy * dy) * inv_ry2 <= 1.04:
                    self.set(x, y, c)

    def ring(self, cx: int, cy: int, r: int, c: Optional[Color], squash: float = 1.0) -> None:
        if r <= 0:
            self.set(cx, cy, c)
            return
        ry = int(round(r / squash)) + 2 if squash > 0 else r + 1
        lo = r * r - r
        hi = r * r + r
        for dy in range(-ry, ry + 1):
            for dx in range(-r - 1, r + 2):
                d2 = dx * dx + (dy * squash) ** 2
                if lo <= d2 <= hi:
                    self.set(cx + dx, cy + dy, c)

    def line(self, x0: int, y0: int, x1: int, y1: int, c: Optional[Color]) -> None:
        x0, y0, x1, y1 = int(x0), int(y0), int(x1), int(y1)
        dx = abs(x1 - x0)
        dy = abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx - dy
        x, y = x0, y0
        while True:
            self.set(x, y, c)
            if x == x1 and y == y1:
                break
            e2 = 2 * err
            if e2 > -dy:
                err -= dy
                x += sx
            if e2 < dx:
                err += dx
                y += sy

    def triangle(
        self,
        x0: int,
        y0: int,
        x1: int,
        y1: int,
        x2: int,
        y2: int,
        c: Optional[Color],
    ) -> None:
        """Filled integer-rasterized triangle."""
        min_x = max(0, min(x0, x1, x2))
        max_x = min(self.w - 1, max(x0, x1, x2))
        min_y = max(0, min(y0, y1, y2))
        max_y = min(self.h - 1, max(y0, y1, y2))

        def edge(ax: int, ay: int, bx: int, by: int, px: int, py: int) -> int:
            return (px - ax) * (by - ay) - (py - ay) * (bx - ax)

        area = edge(x0, y0, x1, y1, x2, y2)
        if area == 0:
            self.line(x0, y0, x1, y1, c)
            self.line(x1, y1, x2, y2, c)
            return

        for y in range(min_y, max_y + 1):
            for x in range(min_x, max_x + 1):
                w0 = edge(x1, y1, x2, y2, x, y)
                w1 = edge(x2, y2, x0, y0, x, y)
                w2 = edge(x0, y0, x1, y1, x, y)
                if area > 0:
                    if w0 >= 0 and w1 >= 0 and w2 >= 0:
                        self.set(x, y, c)
                else:
                    if w0 <= 0 and w1 <= 0 and w2 <= 0:
                        self.set(x, y, c)

    def paste(self, other: "Grid", dx: int = 0, dy: int = 0) -> None:
        for y in range(other.h):
            for x in range(other.w):
                p = other.px[x, y]
                if p[3]:
                    self.set(dx + x, dy + y, p)

    def flip(self) -> "Grid":
        g = Grid(self.w, self.h)
        for y in range(self.h):
            for x in range(self.w):
                p = self.px[x, y]
                if p[3]:
                    g.px[self.w - 1 - x, y] = p
        return g

    def shift(self, dx: int, dy: int) -> "Grid":
        g = Grid(self.w, self.h)
        g.paste(self, dx, dy)
        return g

    def recolor(
        self,
        lut: Union[
            Dict[Tuple[int, int, int], Color],
            Callable[[Tuple[int, int, int, int]], Optional[Color]],
        ],
    ) -> "Grid":
        """Return a new Grid with pixels remapped via a color dict or function."""
        g = Grid(self.w, self.h)
        if callable(lut):
            for y in range(self.h):
                for x in range(self.w):
                    p = self.px[x, y]
                    if p[3]:
                        mapped = lut(p)
                        if mapped is not None:
                            g.set(x, y, mapped)
                        else:
                            g.px[x, y] = p
        else:
            for y in range(self.h):
                for x in range(self.w):
                    p = self.px[x, y]
                    if p[3]:
                        rgb = p[:3]
                        if rgb in lut:
                            nc = _to_rgba(lut[rgb])
                            g.px[x, y] = (nc[0], nc[1], nc[2], p[3] if len(lut[rgb]) == 3 else nc[3])
                        else:
                            g.px[x, y] = p
        return g

    def save(self, path: str, scale: int = SCALE) -> str:
        """Save grid scaled by `scale` using Image.NEAREST to RGBA PNG."""
        out_path = path if os.path.isabs(path) else os.path.join(ASSETS_DIR, path)
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        img = self.img.resize((self.w * scale, self.h * scale), Image.NEAREST)
        img.save(out_path, format="PNG")
        return out_path


def autoline(grid: Grid, outline_color: Color = OUTLINE) -> Grid:
    """Apply a crisp 1px dark outline around all opaque pixels (4-neighborhood)."""
    col = _to_rgba(outline_color)
    w, h = grid.w, grid.h
    px = grid.px
    solid = [[px[x, y][3] >= 128 for x in range(w)] for y in range(h)]
    outline_pts = []
    for y in range(h):
        for x in range(w):
            if not solid[y][x] and px[x, y][3] < 128:
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and solid[ny][nx]:
                        outline_pts.append((x, y))
                        break
    for x, y in outline_pts:
        px[x, y] = col
    return grid


def draw_mini_star(g: Grid, cx: int, cy: int, color: Color, hi: Optional[Color] = None) -> None:
    """Draw a cute 5x5 pixel star centered at (cx, cy)."""
    g.set(cx, cy - 2, color)
    g.hline(cx - 2, cx + 2, cy - 1, color)
    g.hline(cx - 1, cx + 1, cy, color)
    g.set(cx - 1, cy + 1, color)
    g.set(cx + 1, cy + 1, color)
    g.set(cx - 2, cy + 2, color)
    g.set(cx + 2, cy + 2, color)
    if hi is not None:
        g.set(cx, cy - 1, hi)
        g.set(cx - 1, cy - 1, hi)
