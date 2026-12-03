#!/usr/bin/env python3
"""Generate the Strum icon set.

    python3 tools/make-icons.py

Writes icons/icon-192.png, icon-512.png, icon-180.png and
icon-maskable-512.png. Pillow only; no network, no fonts, no external assets.
The script is the source of truth, not the PNGs (hub CLAUDE.md §4).

THE MOTIF: the middle of an acoustic guitar, seen from the player's eye. A
honey spruce top, lit from the upper left, with a fine vertical grain; the
dark soundhole in its centre, ringed by a rosette (cream, a band of amber and
walnut tiles, cream again); and the six strings running down across it, three
bronze wound ones and three plain steel, each with a highlight and a soft
shadow on the wood. At 24 px what survives is a dark round hole in a gold
ring on honey, crossed by light lines: a guitar.

Opaque to its corners (iOS paints transparent pixels black, and a maskable
icon must fill its frame). The maskable copy draws the same picture smaller,
inside the 80 % safe circle. Rendered 4x and downsampled with LANCZOS.
"""

import math
import os
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "icons")
SPRUCE_LIT = (236, 196, 128)
SPRUCE = (214, 164, 92)
SPRUCE_DARK = (168, 116, 58)
GRAIN = (150, 98, 46)
HOLE = (27, 18, 13)  # the game's --ink
CREAM = (247, 236, 217)
AMBER = (242, 180, 90)
WALNUT = (74, 42, 25)
BRONZE = (196, 140, 70)
STEEL = (222, 220, 212)


def picture(s, scale):
    """The icon at s px square; scale shrinks the motif (not the wood) for the maskable copy."""
    img = Image.new("RGB", (s, s))
    px = img.load()
    # the top: a soft light from the upper left, darker toward the lower right
    for y in range(s):
        for x in range(s):
            t = min(1.0, math.hypot(x, y) / (s * 1.35))
            a, b = (SPRUCE_LIT, SPRUCE) if t < 0.5 else (SPRUCE, SPRUCE_DARK)
            u = t * 2 if t < 0.5 else t * 2 - 1
            px[x, y] = tuple(round(a[i] + (b[i] - a[i]) * u) for i in range(3))
    d = ImageDraw.Draw(img)
    # grain: thin wavering lines, spaced unevenly like a real top
    x, k = 0.0, 0
    while x < s:
        k += 1
        x += s * (0.018 + 0.014 * ((k * 7) % 5) / 4)
        pts = [(x + s * 0.004 * math.sin(y / s * 9 + k), y) for y in range(0, s + 1, max(1, s // 64))]
        d.line(pts, fill=GRAIN, width=max(1, s // 400))
    img = Image.blend(img, Image.new("RGB", (s, s), SPRUCE), 0.45)  # grain a whisper, not stripes
    d = ImageDraw.Draw(img)

    c = s / 2
    R = s * 0.36 * scale  # rosette outer radius
    ring = lambda r, fill: d.ellipse((c - r, c - r, c + r, c + r), fill=fill)
    # rosette shadow, then cream / tiles / cream, then the hole
    shadow = Image.new("L", (s, s), 0)
    ImageDraw.Draw(shadow).ellipse((c - R + s * 0.01, c - R + s * 0.02, c + R + s * 0.01, c + R + s * 0.02), fill=90)
    img.paste(SPRUCE_DARK, (0, 0), shadow.filter(ImageFilter.GaussianBlur(s * 0.02)))
    ring(R, CREAM)
    ring(R * 0.93, WALNUT)
    n = 36
    for i in range(n):  # the tiled band, alternating amber and walnut wedges
        a0, a1 = 360 * i / n, 360 * (i + 1) / n
        if i % 2 == 0:
            d.pieslice((c - R * 0.9, c - R * 0.9, c + R * 0.9, c + R * 0.9), a0, a1, fill=AMBER)
    ring(R * 0.8, WALNUT)
    ring(R * 0.77, CREAM)
    ring(R * 0.71, HOLE)
    # the inside of the hole is not flat: a faint lift where the light falls
    glow = Image.new("L", (s, s), 0)
    r2 = R * 0.6
    ImageDraw.Draw(glow).ellipse((c - r2 - s * 0.05, c - r2 - s * 0.05, c + r2 - s * 0.12, c + r2 - s * 0.12), fill=40)
    hole_mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(hole_mask).ellipse((c - R * 0.71, c - R * 0.71, c + R * 0.71, c + R * 0.71), fill=255)
    img.paste((90, 60, 40), (0, 0), ImageChops.multiply(glow.filter(ImageFilter.GaussianBlur(s * 0.05)), hole_mask))

    # six strings: wound bronze on the left (low E, A, D), plain steel on the right
    gap = R * 0.27
    shade = Image.new("L", (s, s), 0)
    sd = ImageDraw.Draw(shade)
    xs = [c + (i - 2.5) * gap for i in range(6)]
    for i, sx in enumerate(xs):
        w = s * (0.020 - 0.0022 * i) * scale
        sd.rectangle((sx - w / 2 + s * 0.012, 0, sx + w / 2 + s * 0.012, s), fill=110)
    img.paste((70, 40, 20), (0, 0), shade.filter(ImageFilter.GaussianBlur(s * 0.008)))
    d = ImageDraw.Draw(img)
    for i, sx in enumerate(xs):
        w = s * (0.020 - 0.0022 * i) * scale
        col = BRONZE if i < 3 else STEEL
        d.rectangle((sx - w / 2, 0, sx + w / 2, s), fill=col)
        lit = tuple(min(255, v + 45) for v in col)
        d.rectangle((sx - w / 2, 0, sx - w / 2 + w * 0.35, s), fill=lit)  # light from the left
        if i < 3:  # winding: fine dark ticks along a wound string
            for y in range(0, s, max(2, round(s * 0.008))):
                d.line((sx - w / 2, y, sx + w / 2, y + w * 0.3), fill=tuple(v - 50 for v in col), width=1)
    return img


def save(px, name, scale=1.0):
    picture(px * 4, scale).resize((px, px), Image.LANCZOS).save(os.path.join(OUT, name))


os.makedirs(OUT, exist_ok=True)
save(192, "icon-192.png")
save(512, "icon-512.png")
save(180, "icon-180.png")
save(512, "icon-maskable-512.png", 0.78)
print("icons written to", OUT)
