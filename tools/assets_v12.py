# Author: HumanlyInfinite
"""1.2 content: pixel inventory icons for the cables (so they no longer show as blocks in the
inventory). Each cable block gets an item with minecraft:block_placer + replace_block_item.
Imported by build_assets.py."""
from __future__ import annotations

import math

from pixlib import Canvas, rgb, shade

COPPER = rgb("d9823b")
COPPER_L = rgb("f2b27a")
GOLD = rgb("e8c04a")
OUTLINE = rgb("101114")

# The cables, in the order the icons are drawn
CABLES = ("power_cable", "ethernet_cable", "copper_line", "coax_cable", "fiber_cable")


def _u_path(left=3, right=12, top=6, bottom=13):
    """Pixel centres along a U: down the left side, round the bottom, up the right side."""
    pts = []
    r = (right - left) / 2
    cx = left + r
    cy = bottom - r
    for y in range(top, int(cy) + 1):
        pts.append((left, y))
    steps = 24
    for i in range(steps + 1):
        a = math.pi - math.pi * i / steps
        pts.append((round(cx + math.cos(a) * r), round(cy + math.sin(a) * r)))
    for y in range(int(cy), top - 1, -1):
        pts.append((right, y))
    out = []
    for p in pts:
        if not out or out[-1] != p:
            out.append(p)
    return out


def _draw_cable(c: Canvas, pts, body, hi, lo):
    """A 2px thick cable with a dark outline, a highlight on the upper-left and shade on the lower-right."""
    for (x, y) in pts:
        for dx in (-1, 0, 1, 2):
            for dy in (-1, 0, 1, 2):
                if 0 <= x + dx < c.w and 0 <= y + dy < c.h and c.get(x + dx, y + dy)[3] == 0:
                    c.px(x + dx, y + dy, OUTLINE)
    for (x, y) in pts:
        c.px(x, y, hi)
        c.px(x + 1, y, body)
        c.px(x, y + 1, body)
        c.px(x + 1, y + 1, lo)


def _plug(c: Canvas, x, y, w, h, shell, shell_d, pins=None, tip=None):
    """A plug pointing up, sitting with its bottom edge at y + h."""
    c.rect(x - 1, y - 1, w + 2, h + 2, OUTLINE)
    c.rect(x, y, w, h, shell)
    c.vline(x, y, h, shade(shell, 0.25))
    c.vline(x + w - 1, y, h, shell_d)
    c.hline(x, y + h - 1, w, shell_d)
    if pins:
        for i in range(1, w - 1):
            c.px(x + i, y, pins if i % 2 else shade(pins, -0.35))
            c.px(x + i, y + 1, shade(pins, -0.2) if i % 2 else shell)
    if tip:
        c.px(x + w // 2, y - 1, tip)


def ic_power_cable(c: Canvas):
    """Thick black power cable whose stripped end splits into two wires (red live, blue neutral)
    with bare copper tips, and a spark jumping between them."""
    body, hi, lo = rgb("2a2c31"), rgb("4a4e57"), rgb("15161a")
    pts = [(1, 14), (2, 13), (3, 12), (4, 11), (5, 10), (6, 9)]
    _draw_cable(c, pts, body, hi, lo)
    c.px(7, 8, rgb("6a6e76")); c.px(8, 9, rgb("6a6e76")); c.px(7, 10, rgb("3a3d43"))  # cut sheath
    red, red_d = rgb("e0402e"), rgb("8a1f1a")
    blue, blue_d = rgb("3a7fe0"), rgb("1d3f86")
    # red wire: up and to the right
    for (x, y) in ((8, 7), (8, 6), (9, 5), (9, 4), (10, 3)):
        c.px(x - 1, y, OUTLINE); c.px(x, y, red); c.px(x + 1, y, red_d); c.px(x + 2, y, OUTLINE)
    c.px(10, 2, COPPER_L); c.px(11, 2, COPPER); c.px(10, 1, COPPER); c.px(11, 1, OUTLINE)
    # blue wire: out to the right
    for (x, y) in ((9, 9), (10, 9), (11, 10), (12, 10)):
        c.px(x, y - 1, OUTLINE); c.px(x, y, blue); c.px(x, y + 1, blue_d); c.px(x, y + 2, OUTLINE)
    c.px(13, 10, COPPER_L); c.px(13, 11, COPPER); c.px(14, 10, COPPER); c.px(14, 11, OUTLINE)
    # spark between the tips
    for (x, y) in ((12, 4), (13, 5), (12, 6), (13, 7), (14, 6), (14, 4), (11, 5)):
        c.px(x, y, rgb("ffd84a"))
    c.px(13, 6, rgb("ffffff")); c.px(12, 5, rgb("fff3b0"))


def ic_ethernet_cable(c: Canvas):
    """Blue patch cable in a U with a clear RJ45 plug (gold pins) on each end."""
    _draw_cable(c, _u_path(3, 11, 7, 14), rgb("2f8ad6"), rgb("7cc0f2"), rgb("1d5a99"))
    for x in (2, 10):
        c.rect(x, 5, 4, 2, rgb("2a6fb8"))  # strain relief boot
        _plug(c, x, 1, 4, 4, rgb("dfe8ee"), rgb("9aa7b0"), pins=GOLD)
        c.px(x + 1, 4, rgb("b8c4cc"))  # clip


def ic_copper_line(c: Canvas):
    """Copper telephone line: a twisted copper pair in a U with small RJ11 clips."""
    pts = _u_path(3, 11, 7, 14)
    _draw_cable(c, pts, COPPER, COPPER_L, rgb("8f4f1f"))
    for i, (x, y) in enumerate(pts):
        if i % 3 == 0:
            c.px(x + 1, y, rgb("6e3a14"))  # twist marks
    for x in (3, 11):
        _plug(c, x, 3, 3, 4, rgb("d8d2c4"), rgb("9e978a"), pins=GOLD)


def ic_coax_cable(c: Canvas):
    """Black coax in a U with silver F-connectors (hex nut + centre pin)."""
    _draw_cable(c, _u_path(3, 11, 7, 14), rgb("26282d"), rgb("50555e"), rgb("121316"))
    for x in (2, 10):
        _plug(c, x, 3, 4, 4, rgb("c9ced5"), rgb("7d848d"))
        c.hline(x, 5, 4, rgb("8e959e"))  # nut flats
        c.px(x + 1, 1, OUTLINE); c.px(x + 2, 1, OUTLINE)
        c.px(x + 1, 2, COPPER_L); c.px(x + 2, 2, COPPER)  # centre conductor


def ic_fiber_cable(c: Canvas):
    """Yellow fiber patch lead in a U with SC connectors and a glowing tip."""
    _draw_cable(c, _u_path(3, 11, 7, 14), rgb("f2c21a"), rgb("ffe58a"), rgb("b38a0a"))
    for x, col in ((2, rgb("2f6fd6")), (10, rgb("3faa4a"))):
        _plug(c, x, 2, 4, 5, col, shade(col, -0.35), tip=rgb("ffffff"))
        c.px(x + 1, 3, shade(col, 0.4))
    for (x, y) in ((4, 0), (12, 0)):
        c.px(x, y, rgb("9fe8ff"))


ICONS = {
    "power_cable": ic_power_cable,
    "ethernet_cable": ic_ethernet_cable,
    "copper_line": ic_copper_line,
    "coax_cable": ic_coax_cable,
    "fiber_cable": ic_fiber_cable,
}
