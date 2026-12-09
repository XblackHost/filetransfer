#!/usr/bin/env python3
# Author: HumanlyInfinite
"""Builds every generated asset for Telecom Craft (Release 1.0 "Connected World").

Run from the repository root:  python3 tools/build_assets.py

Writes into packs/TelecomCraft_RP and packs/TelecomCraft_BP:
  * block models (geometry + texture atlases, including state variants)
  * the 3D brick phone attachable, item icons and pack icons
  * brick phone UI art (body frame, keys, LCD icons)
  * sounds (ringtones, SMS, key clicks, call tones, rack alarm)
  * block / item / recipe JSON, terrain + item texture tables
"""
from __future__ import annotations

import math
import os
import struct
import wave

from PIL import Image

from pixlib import CLEAR, Canvas, Model, mix, rgb, save_png, shade, text_width, write_json

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RP = os.path.join(ROOT, "packs", "TelecomCraft_RP")
BP = os.path.join(ROOT, "packs", "TelecomCraft_BP")

# ---------------------------------------------------------------------------
# Palette
# ---------------------------------------------------------------------------
STEEL = rgb("6f757e")
STEEL_L = rgb("a3aab4")
STEEL_D = rgb("474c54")
DARK = rgb("2a2d32")
DARKER = rgb("1a1c20")
COPPER = rgb("c4703f")
COPPER_L = rgb("e8a06a")
COPPER_D = rgb("8a4526")
RUBBER = rgb("202226")
RED = rgb("c83a2f")
YELLOW = rgb("e8b923")
CONCRETE = rgb("a19e96")
GALV = rgb("b9c0c6")
GALV_D = rgb("7f878f")
LED_G = rgb("54f25f")
LED_A = rgb("ffb52e")
LED_R = rgb("ff3d33")
LED_OFF = rgb("26332c")
SOLAR = rgb("1c3473")
SOLAR_L = rgb("3d68c7")
PLASTIC = rgb("2b2e35")
LCD = rgb("9fbf6a")
LCD_INK = rgb("22301a")


def steel_panel(base=STEEL, rivets=True, var=0.05):
    def paint(c: Canvas, face: str):
        c.noise(base, var)
        c.bevel(0, 0, c.w, c.h, shade(base, 0.25), shade(base, -0.35))
        if rivets and c.w >= 6 and c.h >= 6:
            for (x, y) in ((1, 1), (c.w - 3, 1), (1, c.h - 3), (c.w - 3, c.h - 3)):
                c.rivet(x, y, shade(base, 0.1))
    return paint


def solid(base, var=0.04, edge=-0.25):
    def paint(c: Canvas, face: str):
        c.noise(base, var)
        if c.w > 2 and c.h > 2 and edge:
            c.frame(0, 0, c.w, c.h, shade(base, edge))
    return paint


def vents(base=STEEL, slit=DARKER):
    def paint(c: Canvas, face: str):
        steel_panel(base)(c, face)
        for y in range(3, c.h - 3, 2):
            c.hline(3, y, c.w - 6, slit)
            c.hline(3, y + 1, c.w - 6, shade(base, 0.15))
    return paint


# ---------------------------------------------------------------------------
# Block models
# ---------------------------------------------------------------------------

LAMP_COLORS = {"red": rgb("ff3d33"), "yellow": rgb("ffc42e"), "green": rgb("54f25f")}


def lamp_painter(col):
    def paint(c: Canvas, face):
        c.fill(col)
        c.frame(0, 0, c.w, c.h, shade(col, -0.35))
        c.px(0, 0, shade(col, 0.6))
    return paint


def add_lamps(m: Model, x, y, z, w=2, h=2, d=1):
    """Status lamp: three overlapping cubes in separate bones. The block's
    tc:lamp state shows exactly one of them (0 red, 1 yellow, 2 green)."""
    bezel = {f: solid(DARKER, 0.03, 0) for f in ("north", "south", "east", "west", "up", "down")}
    m.add((x - 0.5, y - 0.5, z + 0.5), (w + 1, h + 1, d - 0.5), bezel)
    for name, col in LAMP_COLORS.items():
        faces = {f: lamp_painter(col) for f in ("north", "east", "west", "up", "down")}
        m.add((x, y, z), (w, h, d), faces, bone=f"lamp_{name}")


LAMP_BONES = {
    "lamp_red": "q.block_state('tc:lamp') == 0",
    "lamp_yellow": "q.block_state('tc:lamp') == 1",
    "lamp_green": "q.block_state('tc:lamp') == 2",
}

def wheel_painter(spoke=STEEL_L):
    """A flywheel seen from the side: rim, four spokes, copper hub."""
    def paint(c: Canvas, face):
        c.fill(CLEAR)
        cx = cy = c.w / 2
        c.circle(cx, cy, c.w / 2 - 0.2, shade(STEEL_D, -0.1))
        c.circle(cx, cy, c.w / 2 - 1.1, DARKER)
        for off in range(-int(cx) + 1, int(cx)):
            c.px(int(cx) + off, int(cy), spoke)
            c.px(int(cx) + off, int(cy) - 1, shade(spoke, -0.25))
            c.px(int(cx), int(cy) + off, spoke)
            c.px(int(cx) - 1, int(cy) + off, shade(spoke, -0.25))
        c.circle(cx, cy, c.w / 2 - 0.2, STEEL, filled=False)
        c.rect(int(cx) - 1, int(cy) - 1, 2, 2, COPPER_L)
    return paint


def model_coal_generator(lit: bool) -> Model:
    """Steam-age generator: base slab, riveted boiler, side flywheels, coal
    hopper, copper pipework, firebox and a tall central smokestack."""
    m = Model("geometry.tc_coal_generator")
    ALL = ("north", "south", "east", "west", "up", "down")

    # base slab
    m.add((0, 0, 0), (16, 2, 16), {f: steel_panel(STEEL_D) for f in ALL})

    def front(c: Canvas, face):
        steel_panel(STEEL)(c, face)
        # firebox door
        c.rect(3, 2, 10, 5, DARKER)
        c.frame(3, 2, 10, 5, STEEL_D)
        for x in range(4, 12):
            for y in range(3, 6):
                if lit:
                    col = mix(rgb("ffe36b"), rgb("e3471c"), (y - 3) / 2)
                    col = shade(col, c.rng.uniform(-0.12, 0.08))
                else:
                    col = shade(rgb("2b1a14"), c.rng.uniform(-0.1, 0.1))
                c.px(x, y, col)
        for x in range(5, 12, 2):  # grate bars
            c.vline(x, 3, 3, STEEL_D)
        c.hline(4, 6, 8, STEEL_D)
        # gauge
        c.rect(1, 0, 3, 2, rgb("e9e6dc"))
        c.px(2, 1, RED)

    def side(c: Canvas, face):
        steel_panel(STEEL)(c, face)
        c.hline(0, 3, c.w, COPPER_D)  # copper bands
        c.hline(0, 6, c.w, COPPER_D)

    def back(c: Canvas, face):
        steel_panel(STEEL)(c, face)
        c.rect(4, 2, 8, 5, STEEL_D)
        c.rect(5, 3, 6, 3, COPPER)
        c.rect(7, 4, 2, 1, COPPER_L)

    # boiler body (x 1..15 leaves room for flywheels)
    m.add((1, 2, 1), (14, 8, 14), {"north": front, "south": back, "east": side, "west": side,
                                   "up": steel_panel(STEEL_D), "down": solid(DARKER)})

    # flywheels on both sides
    m.add((0, 3, 4), (1, 8, 8), {"east": wheel_painter(), "west": wheel_painter(), "north": solid(STEEL_D, 0.03, 0),
                                 "south": solid(STEEL_D, 0.03, 0), "up": solid(STEEL_D, 0.03, 0), "down": solid(STEEL_D, 0.03, 0)})
    m.add((15, 3, 4), (1, 8, 8), {"east": wheel_painter(), "west": wheel_painter(), "north": solid(STEEL_D, 0.03, 0),
                                  "south": solid(STEEL_D, 0.03, 0), "up": solid(STEEL_D, 0.03, 0), "down": solid(STEEL_D, 0.03, 0)})

    # coal hopper (front-left): funnel + heaped coal
    def coal_top(c: Canvas, face):
        c.noise(rgb("17161a"), 0.35)
        for _ in range(c.w * c.h // 6):
            c.px(c.rng.randrange(c.w), c.rng.randrange(c.h), rgb("4a4a52"))

    m.add((2, 10, 2), (6, 2, 6), {f: steel_panel(STEEL_D, rivets=False) for f in ("north", "south", "east", "west", "down")} | {"up": solid(STEEL_D)})
    m.add((3, 12, 3), (4, 2, 4), {f: steel_panel(STEEL, rivets=False) for f in ("north", "south", "east", "west")} | {"up": coal_top})

    # copper steam pipe from the boiler to the coil
    pipe = {f: (lambda c, face: (c.noise(COPPER, 0.08), c.hline(0, 0, c.w, COPPER_L))) for f in ALL}
    m.add((9, 10, 3), (1.5, 1.5, 5), dict(pipe))
    m.add((9, 10, 3), (1.5, 4, 1.5), dict(pipe))

    # copper generator coil on top-front-right
    def coil(c: Canvas, face):
        c.noise(COPPER, 0.08)
        if face == "up":
            c.circle(c.w / 2, c.h / 2, c.w / 2 - 0.5, COPPER_D, filled=False)
            c.px(c.w // 2, c.h // 2, STEEL_D)
        else:
            for y in range(0, c.h, 2):
                c.hline(0, y, c.w, COPPER_D)
            c.vline(0, 0, c.h, COPPER_L)
    m.add((9, 10, 9), (5, 3, 5), {f: coil for f in ("north", "south", "east", "west", "up")})

    # central smokestack (centred so rotation never moves it)
    def stack(c: Canvas, face):
        if face == "up":
            c.fill(DARK)
            c.rect(1, 1, c.w - 2, c.h - 2, rgb("0e0d0c"))
            if lit:
                c.px(c.w // 2, c.h // 2, rgb("ff8a2a"))
        else:
            c.noise(DARK, 0.06)
            c.hline(0, 0, c.w, STEEL)
            c.hline(0, c.h - 1, c.w, shade(DARK, -0.4))
    m.add((6.5, 10, 6.5), (3, 5, 3), {f: stack for f in ("north", "south", "east", "west", "up")})
    m.add((6, 15, 6), (4, 1, 4), {f: stack for f in ("north", "south", "east", "west", "up")})
    add_lamps(m, 11.5, 7.5, -0.5, 2, 2, 1.5)
    return m


def model_solar_panel() -> Model:
    m = Model("geometry.tc_solar_panel")
    m.add((1, 0, 1), (14, 2, 14), {f: steel_panel(STEEL_D, rivets=True) for f in ("north", "south", "east", "west", "up")} | {"down": solid(DARKER)})
    m.add((6, 2, 6), (4, 4, 4), {f: solid(STEEL, 0.05) for f in ("north", "south", "east", "west")})
    add_lamps(m, 7, 0, 0, 2, 2, 1.5)  # front edge of the base, in view

    def cells(c: Canvas, face):
        c.fill(GALV)
        c.frame(0, 0, c.w, c.h, GALV_D)
        for gy in range(4):
            for gx in range(4):
                x0, y0 = 1 + gx * 3 + (gx > 1), 1 + gy * 3 + (gy > 1)
                for j in range(3):
                    for i in range(3):
                        col = shade(SOLAR, c.rng.uniform(-0.08, 0.08))
                        if i + j == 0:
                            col = SOLAR_L
                        c.px(x0 + i, y0 + j, col)
        # specular sweep
        for k in range(0, 14):
            c.px(2 + k, 13 - k, shade(SOLAR_L, 0.35)) if c.get(2 + k, 13 - k)[2] > 80 else None

    def frame_side(c: Canvas, face):
        c.noise(GALV, 0.04)
        c.hline(0, c.h - 1, c.w, GALV_D)

    def back(c: Canvas, face):
        c.noise(STEEL_D, 0.05)
        for x in range(2, c.w - 1, 4):
            c.vline(x, 0, c.h, DARK)

    m.add((0, 5, 0), (16, 2, 16), {"up": cells, "north": frame_side, "south": frame_side,
                                   "east": frame_side, "west": frame_side, "down": back},
          rotation=(-22.5, 0, 0), pivot=(8, 6, 8))
    return m


def model_battery_bank(level: int) -> Model:
    m = Model("geometry.tc_battery_bank")

    def front(c: Canvas, face):
        steel_panel(rgb("39424d"))(c, face)
        # hazard stripe
        for x in range(1, c.w - 1):
            c.px(x, c.h - 3, YELLOW if (x // 2) % 2 == 0 else DARKER)
            c.px(x, c.h - 2, YELLOW if ((x + 1) // 2) % 2 == 0 else DARKER)
        # level meter
        c.rect(4, 1, 6, 11, DARKER)
        for i in range(5):
            y = 10 - i * 2
            on = i < level
            col = (LED_R if i == 0 else LED_A if i == 1 else LED_G) if on else LED_OFF
            c.hline(5, y, 4, col)
        # bolt icon
        for (x, y) in ((11, 3), (12, 3), (11, 4), (10, 5), (11, 5), (12, 5), (11, 6), (11, 7)):
            c.px(x, y, YELLOW)

    m.add((1, 0, 1), (14, 15, 14), {"north": front, "south": vents(rgb("39424d")), "east": vents(rgb("39424d")),
                                    "west": vents(rgb("39424d")), "up": steel_panel(rgb("39424d")), "down": solid(DARKER)})

    def term(col):
        def p(c: Canvas, face):
            c.noise(col, 0.06)
            if face == "up":
                c.px(1, 1, shade(col, 0.4))
        return p
    add_lamps(m, 11, 11.5, 0, 2, 2, 1.5)
    m.add((3, 15, 5), (3, 1, 3), {f: term(RED) for f in ("north", "south", "east", "west", "up")})
    m.add((10, 15, 5), (3, 1, 3), {f: term(rgb("1d1d1f")) for f in ("north", "south", "east", "west", "up")})
    m.add((4, 15, 10), (8, 1, 2), {f: term(COPPER) for f in ("north", "south", "east", "west", "up")})
    return m


def cable_painter(body, stripe, conductor, along: str, end: bool = False):
    """along = axis the arm runs on ('x','y','z'); end = paint the cut end."""
    def paint(c: Canvas, face):
        if end:
            c.noise(body, 0.05)
            c.rect(c.w // 2 - 1, c.h // 2 - 1, 2, 2, conductor) if c.w >= 4 else c.px(c.w // 2, c.h // 2, conductor)
            return
        c.noise(body, 0.06)
        horizontal = c.w >= c.h
        if stripe is not None:
            if horizontal:
                c.hline(0, c.h // 2, c.w, stripe)
            else:
                c.vline(c.w // 2, 0, c.h, stripe)
    return paint


def model_cable(kind: str) -> Model:
    if kind == "power":
        m = Model("geometry.tc_power_cable")
        lo, s, body, stripe, cond = 6, 4, RUBBER, RED, COPPER
    elif kind == "fiber":
        m = Model("geometry.tc_fiber_cable")
        lo, s, body, stripe, cond = 7, 2, rgb("e8c21e"), None, rgb("ff9a3d")
    elif kind == "coax":
        m = Model("geometry.tc_coax_cable")
        lo, s, body, stripe, cond = 7, 2, rgb("1e2024"), rgb("d8d8d0"), COPPER_L
    elif kind == "ethernet":
        m = Model("geometry.tc_ethernet_cable")
        lo, s, body, stripe, cond = 7, 2, rgb("3b82e0"), None, rgb("e0b64a")
    else:
        m = Model("geometry.tc_copper_line")
        lo, s, body, stripe, cond = 7, 2, COPPER, None, COPPER_L
    hi = lo + s
    arm = lo  # arm length

    def core(c: Canvas, face):
        if kind == "power":
            c.noise(STEEL, 0.05)
            c.frame(0, 0, c.w, c.h, STEEL_D)
        elif kind == "fiber":
            c.noise(rgb("3b7fd8"), 0.04)  # blue SC connector body
        elif kind == "coax":
            c.noise(rgb("c9a54a"), 0.05)  # brass F connector
            c.frame(0, 0, c.w, c.h, rgb("8a6f2a"))
        elif kind == "ethernet":
            c.noise(rgb("d9e4ec"), 0.03)  # clear RJ45 plug
            c.hline(0, 0, c.w, rgb("e0b64a"))
        else:
            c.noise(rgb("e9e2d0"), 0.04)  # ceramic insulator knot

    m.add((lo, lo, lo), (s, s, s), {f: core for f in ("north", "south", "east", "west", "up", "down")}, bone="core")

    def twisted(c: Canvas, face):
        for j in range(c.h):
            for i in range(c.w):
                c.px(i, j, COPPER_D if (i + j) % 3 == 0 else (COPPER_L if (i + j) % 3 == 1 else COPPER))

    side = twisted if kind == "line" else None

    def arm_faces(axis: str, end_face: str):
        faces = {}
        for f in ("north", "south", "east", "west", "up", "down"):
            if f == end_face:
                faces[f] = cable_painter(body, stripe, cond, axis, end=True)
            elif (axis == "z" and f in ("north", "south")) or (axis == "x" and f in ("east", "west")) or (axis == "y" and f in ("up", "down")):
                continue  # internal face touching the core / neighbour
            else:
                faces[f] = side or cable_painter(body, stripe, cond, axis)
        return faces

    m.bone("north"); m.bone("south"); m.bone("east"); m.bone("west"); m.bone("up"); m.bone("down")
    m.add((lo, lo, 0), (s, s, arm), arm_faces("z", "north"), bone="north")
    m.add((lo, lo, hi), (s, s, 16 - hi), arm_faces("z", "south"), bone="south")
    m.add((0, lo, lo), (arm, s, s), arm_faces("x", "west"), bone="west")
    m.add((hi, lo, lo), (16 - hi, s, s), arm_faces("x", "east"), bone="east")
    m.add((lo, 0, lo), (s, arm, s), arm_faces("y", "down"), bone="down")
    m.add((lo, hi, lo), (s, 16 - hi, s), arm_faces("y", "up"), bone="up")
    return m


def model_modem() -> Model:
    m = Model("geometry.tc_modem")
    shell = rgb("d9d5c8")

    def front(c: Canvas, face):
        c.noise(shell, 0.03)
        c.hline(0, c.h - 1, c.w, shade(shell, -0.3))
        leds = [LED_G, LED_G, LED_A, LED_G]
        for i, col in enumerate(leds):
            c.px(2 + i * 2, 1, col)

    def top(c: Canvas, face):
        c.noise(shell, 0.03)
        for y in range(2, c.h - 2, 2):
            c.hline(2, y, c.w - 4, shade(shell, -0.25))
        c.hline(0, 0, c.w, rgb("3266b8"))

    def back(c: Canvas, face):
        c.noise(shell, 0.03)
        c.rect(1, 1, 2, 1, COPPER)  # line port
        c.rect(c.w - 3, 1, 2, 1, RUBBER)  # power port

    m.add((3, 0, 4), (10, 3, 8), {"north": front, "south": back, "east": solid(shell, 0.03, -0.15),
                                  "west": solid(shell, 0.03, -0.15), "up": top, "down": solid(DARK)})
    add_lamps(m, 10, 1, 2.5, 3, 1, 1.5)
    rod = {f: solid(RUBBER, 0.05, 0) for f in ("north", "south", "east", "west", "up")}
    m.add((4, 3, 10), (1, 4, 1), rod)
    m.add((11, 3, 10), (1, 4, 1), rod)
    return m


def model_server_rack() -> Model:
    """Status lamp (tc:lamp) shows power / heat; the drive LEDs are decoration."""
    m = Model("geometry.tc_server_rack")
    case = rgb("25282e")
    led = LED_G

    def front(c: Canvas, face):
        c.noise(case, 0.04)
        c.bevel(0, 0, c.w, c.h, shade(case, 0.2), shade(case, -0.4))
        for u in range(5):
            y = 1 + u * 3
            c.rect(1, y, c.w - 2, 2, rgb("3a3f48"))
            c.hline(1, y, c.w - 2, rgb("4a505b"))
            for b in range(3):
                c.rect(2 + b * 3, y, 2, 2, rgb("15171b"))
            c.px(c.w - 3, y, led)
            c.px(c.w - 4, y + 1, led if u % 2 == 0 else shade(led, -0.5))
        c.hline(1, c.h - 1, c.w - 2, DARKER)

    def side(c: Canvas, face):
        c.noise(case, 0.04)
        c.bevel(0, 0, c.w, c.h, shade(case, 0.15), shade(case, -0.4))
        for x in range(3, c.w - 3, 2):
            c.vline(x, 3, c.h - 6, DARKER)

    def top(c: Canvas, face):
        c.noise(case, 0.04)
        c.circle(c.w / 2, c.h / 2, 5, rgb("101114"))
        for a in range(4):
            ang = a * math.pi / 2 + 0.6
            for r in range(1, 5):
                c.px(int(c.w / 2 + math.cos(ang) * r), int(c.h / 2 + math.sin(ang) * r), STEEL)
        c.circle(c.w / 2, c.h / 2, 5.5, STEEL_D, filled=False)

    m.add((1, 0, 1), (14, 16, 14), {"north": front, "south": side, "east": side, "west": side,
                                    "up": top, "down": solid(DARKER)})
    add_lamps(m, 10, 13, -0.5, 3, 2, 1.5)
    return m


def brace(color=GALV, dark=GALV_D):
    """Clean zig-zag lattice: a horizontal strut every 8px, one diagonal per bay."""
    def paint(c: Canvas, face):
        c.fill(CLEAR)
        step = 8
        for k, y0 in enumerate(range(0, c.h, step)):
            seg = min(step, c.h - y0)
            c.hline(0, y0, c.w, color)
            if k % 2 == 0:
                c.line(0, y0 + 1, c.w - 1, y0 + seg - 1, dark)
            else:
                c.line(c.w - 1, y0 + 1, 0, y0 + seg - 1, dark)
    return paint


def legs(m: Model, y: float, h: float):
    leg = {f: solid(GALV, 0.05, -0.2) for f in ("north", "south", "east", "west", "up", "down")}
    for (x, z) in ((3, 3), (11, 3), (3, 11), (11, 11)):
        m.add((x, y, z), (2, h, 2), dict(leg))


def braces(m: Model, y: float, h: float):
    p = brace()
    m.add((5, y, 4), (6, h, 0), {"north": p, "south": p})
    m.add((5, y, 12), (6, h, 0), {"north": p, "south": p})
    m.add((4, y, 5), (0, h, 6), {"east": p, "west": p})
    m.add((12, y, 5), (0, h, 6), {"east": p, "west": p})


def model_mast_base() -> Model:
    m = Model("geometry.tc_mast_base")

    def plinth_front(c: Canvas, face):
        c.noise(CONCRETE, 0.06)
        c.bevel(0, 0, c.w, c.h, shade(CONCRETE, 0.15), shade(CONCRETE, -0.3))
        if face == "north":
            c.rect(5, 0, 6, 3, rgb("1d3f86"))
            c.vline(8, 0, 3, YELLOW)  # roman numeral I = Tier I

    def top(c: Canvas, face):
        c.noise(CONCRETE, 0.06)
        for (x, y) in ((2, 2), (12, 2), (2, 12), (12, 12)):
            c.rivet(x, y, STEEL_L)
    m.add((0, 0, 0), (16, 3, 16), {"north": plinth_front, "south": plinth_front, "east": plinth_front,
                                   "west": plinth_front, "up": top, "down": solid(CONCRETE)})
    legs(m, 3, 13)
    braces(m, 3, 13)
    # junction box where cables enter
    def jbox(c: Canvas, face):
        c.noise(rgb("d0c9a8"), 0.04)
        c.frame(0, 0, c.w, c.h, rgb("8d8669"))
        c.px(1, 1, LED_OFF)
    m.add((6, 3, 6), (4, 4, 4), {f: jbox for f in ("north", "south", "east", "west", "up")})
    add_lamps(m, 7, 4.5, 4.5, 2, 2, 1.5)
    return m


def model_mast_segment() -> Model:
    m = Model("geometry.tc_mast_segment")
    legs(m, 0, 16)
    braces(m, 0, 16)

    def rung(c: Canvas, face):
        c.noise(STEEL_D, 0.05)
    # climbing ladder rungs on the south side
    for y in (2, 6, 10, 14):
        m.add((6, y, 12.5), (4, 0.5, 0.5), {f: rung for f in ("north", "south", "up", "down")})
    return m


def model_mast_antenna(online: bool) -> Model:
    m = Model("geometry.tc_mast_antenna")
    legs(m, 0, 6)
    braces(m, 0, 6)

    def grate(c: Canvas, face):
        c.fill(CLEAR)
        for y in range(c.h):
            for x in range(c.w):
                if x in (0, c.w - 1) or y in (0, c.h - 1) or (x % 2 == 0 and y % 2 == 0):
                    c.px(x, y, GALV_D if (x + y) % 3 else GALV)
    m.add((2, 6, 2), (12, 1, 12), {"up": grate, "down": grate, "north": solid(GALV_D, 0.03, 0),
                                   "south": solid(GALV_D, 0.03, 0), "east": solid(GALV_D, 0.03, 0), "west": solid(GALV_D, 0.03, 0)})
    rail = {f: solid(GALV, 0.04, 0) for f in ("north", "south", "east", "west", "up")}
    for (x, z) in ((2, 2), (13, 2), (2, 13), (13, 13)):
        m.add((x, 7, z), (1, 2, 1), dict(rail))
    m.add((7, 7, 7), (2, 7, 2), {f: solid(GALV, 0.05, -0.2) for f in ("north", "south", "east", "west")})

    def panel(c: Canvas, face):
        c.noise(rgb("eceae4"), 0.03)
        c.frame(0, 0, c.w, c.h, rgb("a9a59a"))
    for o, s in (((6.5, 8, 5.5), (3, 5, 1)), ((6.5, 8, 9.5), (3, 5, 1)), ((9.5, 8, 6.5), (1, 5, 3)), ((5.5, 8, 6.5), (1, 5, 3))):
        m.add(o, s, {f: panel for f in ("north", "south", "east", "west", "up", "down")})
    arm = {f: solid(STEEL_D, 0.04, 0) for f in ("north", "south", "east", "west", "up", "down")}
    m.add((2, 13, 7.5), (12, 1, 1), dict(arm))
    m.add((2, 11, 7.5), (1, 5, 1), dict(arm))
    m.add((13, 11, 7.5), (1, 5, 1), dict(arm))

    def lamp(c: Canvas, face):
        base = rgb("ff3127") if online else rgb("5a1714")
        c.noise(base, 0.05)
        if online:
            c.px(0, 0, rgb("ffd0c8"))
    m.add((6.5, 14, 6.5), (3, 2, 3), {f: lamp for f in ("north", "south", "east", "west", "up")})
    return m


# ---------------------------------------------------------------------------
# Brick phone (held 3D model)
# ---------------------------------------------------------------------------

def model_brick_phone() -> Model:
    m = Model("geometry.tc_brick_phone", ppu=4, block_space=False)
    m.bone("root", parent=None)
    m.bones["root"]["parent"] = None
    m.bone("rightItem", parent="root", binding="q.item_slot_to_bone_name(c.item_slot)")
    m.bone("phone_body", parent="rightItem")

    def front(c: Canvas, face):
        c.noise(PLASTIC, 0.05)
        c.bevel(0, 0, c.w, c.h, shade(PLASTIC, 0.25), shade(PLASTIC, -0.45))
        c.rect(6, 2, 4, 1, DARKER)  # earpiece
        # LCD
        c.rect(2, 5, 12, 11, DARKER)
        c.rect(3, 6, 10, 9, LCD)
        for x in range(3, 13):
            c.px(x, 6, shade(LCD, 0.15))
        c.rect(4, 7, 2, 1, LCD_INK)  # signal
        c.rect(4, 8, 1, 1, LCD_INK)
        c.rect(10, 7, 2, 1, LCD_INK)  # battery
        c.text(5, 10, "12", LCD_INK)
        c.hline(4, 14, 8, shade(LCD, -0.25))
        # brand
        c.hline(5, 17, 6, shade(PLASTIC, 0.3))
        # softkeys
        c.rect(2, 19, 3, 2, rgb("3fae4b"))
        c.rect(11, 19, 3, 2, rgb("d33b33"))
        c.rect(6, 19, 4, 2, rgb("8d939c"))
        # keypad
        for row in range(4):
            for col in range(3):
                x, y = 2 + col * 4, 23 + row * 4
                c.rect(x, y, 3, 3, rgb("aab0b8"))
                c.px(x, y, rgb("dfe3e8"))
                c.px(x + 2, y + 2, rgb("6c727a"))
                c.px(x + 1, y + 1, rgb("3a3d42"))
        c.hline(4, 38, 8, DARKER)  # mic

    def back(c: Canvas, face):
        c.noise(PLASTIC, 0.05)
        c.rect(2, 12, 12, 24, shade(PLASTIC, -0.15))
        c.frame(2, 12, 12, 24, shade(PLASTIC, -0.45))
        for y in range(16, 32, 3):
            c.hline(4, y, 8, shade(PLASTIC, 0.12))
        c.text(4, 4, "TC", shade(PLASTIC, 0.35))

    def side(c: Canvas, face):
        c.noise(shade(PLASTIC, -0.1), 0.05)
        c.vline(0, 0, c.h, shade(PLASTIC, 0.2))
        c.rect(2, 8, c.w - 4, 6, rgb("5a5f68"))  # volume rocker

    def top(c: Canvas, face):
        c.noise(PLASTIC, 0.05)

    m.add((-2, 0, -1), (4, 10, 2), {"north": front, "south": back, "east": side, "west": side,
                                    "up": top, "down": top}, bone="phone_body")

    def ant(c: Canvas, face):
        c.noise(RUBBER, 0.07)
        for y in range(0, c.h, 3):
            c.hline(0, y, c.w, shade(RUBBER, 0.2))
    m.add((0.5, 10, -0.5), (1, 3.5, 1), {f: ant for f in ("north", "south", "east", "west")}, bone="phone_body")
    m.add((0.25, 13.5, -0.75), (1.5, 1, 1.5), {f: solid(RUBBER, 0.05, 0) for f in ("north", "south", "east", "west", "up", "down")}, bone="phone_body")
    return m


# ---------------------------------------------------------------------------
# Item icons (16x16)
# ---------------------------------------------------------------------------

def icon(draw) -> Image.Image:
    img = Image.new("RGBA", (16, 16), CLEAR)
    draw(Canvas(img, 0, 0, 16, 16, seed=3))
    return img


def ic_brick_phone(c: Canvas):
    c.rect(10, 0, 2, 4, RUBBER)
    c.px(10, 0, shade(RUBBER, 0.3))
    c.rect(4, 3, 8, 13, PLASTIC)
    c.vline(4, 3, 13, shade(PLASTIC, 0.3))
    c.vline(11, 3, 13, shade(PLASTIC, -0.4))
    c.hline(4, 15, 8, shade(PLASTIC, -0.4))
    c.rect(5, 5, 6, 4, LCD)
    c.hline(5, 5, 6, shade(LCD, 0.2))
    c.px(6, 7, LCD_INK); c.px(7, 7, LCD_INK); c.px(9, 6, LCD_INK)
    c.px(5, 10, rgb("3fae4b")); c.px(10, 10, rgb("d33b33"))
    for y in (11, 13):
        for x in (5, 7, 9):
            c.rect(x, y, 2, 1, rgb("aab0b8"))


def ic_line_tester(c: Canvas):
    for i in range(6):
        c.px(9 + i, 6 - i, COPPER_L if i > 3 else STEEL_L)
    c.rect(4, 6, 6, 8, RED)
    c.rect(4, 6, 6, 1, shade(RED, 0.3))
    c.rect(5, 7, 4, 3, LCD)
    c.px(6, 8, LCD_INK); c.px(7, 8, LCD_INK)
    c.rect(5, 11, 4, 2, RUBBER)
    c.px(3, 14, RUBBER); c.px(2, 15, RUBBER); c.px(4, 13, RUBBER)


def ic_cpu(c: Canvas):
    for i in range(4, 12, 2):
        c.px(i, 2, YELLOW); c.px(i, 13, YELLOW); c.px(2, i, YELLOW); c.px(13, i, YELLOW)
    c.rect(3, 3, 10, 10, rgb("2d3036"))
    c.frame(3, 3, 10, 10, rgb("4b5058"))
    c.rect(5, 5, 6, 6, rgb("a0201b"))
    c.rect(6, 6, 4, 4, rgb("ff4b3e"))
    c.px(6, 6, rgb("ffc2b8"))


def ic_ram(c: Canvas):
    c.rect(1, 5, 14, 6, rgb("1f7a3c"))
    c.hline(1, 5, 14, rgb("2fa556"))
    for x in (2, 6, 10):
        c.rect(x, 6, 3, 3, rgb("16181c"))
    for x in range(2, 14, 2):
        c.px(x, 10, YELLOW)
    c.px(8, 10, rgb("1f7a3c"))


def ic_fan(c: Canvas):
    c.rect(1, 1, 14, 14, rgb("2d3036"))
    c.frame(1, 1, 14, 14, rgb("50565f"))
    for (x, y) in ((2, 2), (12, 2), (2, 12), (12, 12)):
        c.px(x, y, STEEL_L)
    c.circle(8, 8, 5.5, rgb("15171b"))
    for a in range(5):
        ang = a * 2 * math.pi / 5
        for r in (2, 3, 4):
            c.px(int(8 + math.cos(ang + r * 0.25) * r), int(8 + math.sin(ang + r * 0.25) * r), rgb("8fd3ff"))
    c.rect(7, 7, 2, 2, STEEL_L)


def ic_manual(c: Canvas):
    c.rect(3, 1, 11, 14, rgb("1d3f86"))
    c.vline(3, 1, 14, rgb("142c5e"))
    c.rect(4, 14, 10, 1, rgb("e9e4d6"))
    c.hline(4, 1, 10, rgb("2b58b6"))
    # tower emblem
    c.vline(8, 4, 8, COPPER_L)
    c.line(6, 11, 8, 5, COPPER)
    c.line(10, 11, 8, 5, COPPER)
    c.px(7, 3, YELLOW); c.px(9, 3, YELLOW); c.px(6, 2, YELLOW); c.px(10, 2, YELLOW)


# ---------------------------------------------------------------------------
# Brick phone UI art (drawn at 2x for a 150x220 UI panel)
# ---------------------------------------------------------------------------
UI_S = 2  # canvas pixels per UI unit
UI_W, UI_H = 150, 220

# Layout (UI units) shared with ui/tc_brick.json
LCD_BOX = (24, 34, 102, 72)
GREEN_KEY = (22, 120, 30, 16)
NAV_KEY = (58, 120, 34, 16)
RED_KEY = (98, 120, 30, 16)
DIGIT_COLS = (24, 60, 96)
DIGIT_ROWS = (141, 160, 179, 198)
DIGIT_SIZE = (30, 16)
DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"]
LETTERS = ["", "ABC", "DEF", "GHI", "JKL", "MNO", "PQRS", "TUV", "WXYZ", "", "+", ""]


def rounded_rect(c: Canvas, x, y, w, h, r, col, s=UI_S):
    X, Y, W, H, R = x * s, y * s, w * s, h * s, r * s
    for j in range(H):
        for i in range(W):
            dx = min(i, W - 1 - i)
            dy = min(j, H - 1 - j)
            if dx < R and dy < R:
                if math.hypot(R - dx - 0.5, R - dy - 0.5) > R:
                    continue
            c.px(X + i, Y + j, col(i, j, W, H) if callable(col) else col)


def ui_frame() -> Image.Image:
    img = Image.new("RGBA", (UI_W * UI_S, UI_H * UI_S), CLEAR)
    c = Canvas(img, 0, 0, img.width, img.height, seed=11)
    # antenna
    rounded_rect(c, 113, 0, 11, 30, 4, lambda i, j, W, H: shade(RUBBER, 0.25 if i < 4 else (-0.2 if i > W - 5 else 0)) if (j // 6) % 2 == 0 else shade(RUBBER, 0.12 if i < 4 else -0.25))

    # body with soft vertical lighting
    def body(i, j, W, H):
        t = i / W
        base = shade(PLASTIC, 0.18) if t < 0.06 else shade(PLASTIC, -0.3) if t > 0.94 else PLASTIC
        n = ((i * 7 + j * 13) % 17) / 17 - 0.5
        return shade(base, n * 0.04)
    rounded_rect(c, 8, 16, 134, 204, 12, body)
    # earpiece slits
    for k in range(4):
        rounded_rect(c, 60, 21 + k * 2, 30, 1, 0, DARKER)
    # LCD bezel + window
    rounded_rect(c, 19, 29, 112, 84, 6, rgb("141619"))
    rounded_rect(c, 22, 32, 106, 78, 4, rgb("0c0d0f"))
    lx, ly, lw, lh = LCD_BOX

    def lcd(i, j, W, H):
        base = LCD
        if j < 3 * UI_S:
            base = shade(LCD, 0.12)
        if (i % 2 == 1) or (j % 2 == 1):
            base = shade(base, -0.035)
        return base
    rounded_rect(c, lx, ly, lw, lh, 2, lcd)
    # brand
    brand = "TELECRAFT"
    bw = text_width(brand, 2)
    c.text((UI_W * UI_S - bw) // 2, 113 * UI_S, brand, shade(PLASTIC, 0.45), scale=2)

    def key(x, y, w, h, top, label=None, sub=None, glyph=None):
        rounded_rect(c, x, y + 1, w, h, 5, shade(top, -0.55))  # drop shadow
        rounded_rect(c, x, y, w, h, 5, lambda i, j, W, H: shade(top, 0.22) if j < 3 else (shade(top, -0.2) if j > H - 4 else top))
        if label:
            sc = 3
            tw = text_width(label, sc)
            c.text(x * UI_S + (w * UI_S - tw) // 2 - (4 if sub else 0), y * UI_S + (h * UI_S - 5 * sc) // 2, label, rgb("1c1e22"), scale=sc)
            if sub:
                c.text(x * UI_S + (w * UI_S + tw) // 2 + 1, y * UI_S + (h * UI_S - 5) // 2 + 4, sub, rgb("4b5058"), scale=1)
        if glyph:
            glyph(x * UI_S, y * UI_S, w * UI_S, h * UI_S)

    def handset(color):
        def g(X, Y, W, H):
            cx, cy = X + W // 2, Y + H // 2
            for i in range(-7, 8):
                c.px(cx + i, cy - 2 + abs(i) // 3, color)
                c.px(cx + i, cy - 1 + abs(i) // 3, color)
            c.rect(cx - 8, cy, 4, 3, color)
            c.rect(cx + 5, cy, 4, 3, color)
        return g

    key(*GREEN_KEY, rgb("3aa447"), glyph=handset(rgb("e9ffe9")))
    key(*RED_KEY, rgb("cf3a31"), glyph=handset(rgb("ffe9e7")))

    def nav(X, Y, W, H):
        cx = X + W // 2
        for k in range(4):
            c.hline(cx - k, Y + 6 + k, 2 * k + 1, rgb("2c2f35"))
            c.hline(cx - k, Y + H - 7 - k, 2 * k + 1, rgb("2c2f35"))
    key(*NAV_KEY, rgb("9aa1ab"), glyph=nav)
    for idx, d in enumerate(DIGITS):
        col, row = idx % 3, idx // 3
        key(DIGIT_COLS[col], DIGIT_ROWS[row], DIGIT_SIZE[0], DIGIT_SIZE[1], rgb("c9ced5"), label=d, sub=LETTERS[idx] or None)
    return img


def ui_overlay(w, h, col, radius=5) -> Image.Image:
    img = Image.new("RGBA", (w * UI_S, h * UI_S), CLEAR)
    rounded_rect(Canvas(img, 0, 0, img.width, img.height), 0, 0, w, h, radius, col)
    return img


def ui_signal(bars: int) -> Image.Image:
    img = Image.new("RGBA", (14 * UI_S, 8 * UI_S), CLEAR)
    c = Canvas(img, 0, 0, img.width, img.height)
    s = UI_S
    # antenna glyph
    c.rect(1 * s, 0, 3 * s, s, LCD_INK)
    c.rect(2 * s, 0, s, 8 * s, LCD_INK)
    for b in range(5):
        hgt = 2 + b + (1 if b > 2 else 0)
        x = (5 + b * 2) * s
        col = LCD_INK if b < bars else shade(LCD, -0.18)
        c.rect(x, (8 - hgt) * s, s + 1, hgt * s, col)
    return img


def ui_battery(level: int) -> Image.Image:
    img = Image.new("RGBA", (12 * UI_S, 7 * UI_S), CLEAR)
    c = Canvas(img, 0, 0, img.width, img.height)
    s = UI_S
    c.frame(0, 0, 11 * s, 7 * s, LCD_INK)
    c.frame(1, 1, 11 * s - 2, 7 * s - 2, LCD_INK)
    c.rect(11 * s, 2 * s, s, 3 * s, LCD_INK)
    for k in range(4):
        col = LCD_INK if k < level else shade(LCD, -0.18)
        c.rect(int((1.4 + k * 2.4) * s), int(1.5 * s), int(1.8 * s), 4 * s, col)
    return img


def ui_solid(col, size=4) -> Image.Image:
    return Image.new("RGBA", (size, size), col)


# ---------------------------------------------------------------------------
# Pack icon
# ---------------------------------------------------------------------------

def pack_icon() -> Image.Image:
    img = Image.new("RGBA", (64, 64), CLEAR)
    c = Canvas(img, 0, 0, 64, 64, seed=5)
    for y in range(64):
        c.hline(0, y, 64, mix(rgb("12224f"), rgb("2f6fd1"), y / 63))
    # signal arcs
    for r, a in ((10, 255), (17, 200), (24, 140)):
        for t in range(-55, 56):
            ang = math.radians(t - 90)
            c.px(32 + int(math.cos(ang) * r), int(18 + math.sin(ang) * r), (255, 220, 120, a))
    # tower
    for y in range(18, 60):
        half = int(2 + (y - 18) * 0.28)
        c.px(32 - half, y, GALV)
        c.px(32 + half, y, GALV)
        if (y - 18) % 7 == 0:
            c.hline(32 - half, y, half * 2 + 1, GALV)
    for k in range(18, 60, 7):
        half0 = int(2 + (k - 18) * 0.28)
        half1 = int(2 + (k + 7 - 18) * 0.28)
        c.line(32 - half0, k, 32 + half1, min(59, k + 7), GALV_D)
        c.line(32 + half0, k, 32 - half1, min(59, k + 7), GALV_D)
    c.rect(30, 14, 5, 4, rgb("ff3127"))
    c.px(31, 14, rgb("ffd0c8"))
    c.rect(4, 58, 56, 6, rgb("3a4046"))
    return img.resize((256, 256), Image.NEAREST)


# ---------------------------------------------------------------------------
# Sounds
# ---------------------------------------------------------------------------
SR = 22050
NOTE = {"C5": 523.25, "D5": 587.33, "E5": 659.25, "F5": 698.46, "G5": 783.99, "A5": 880.0, "B5": 987.77,
        "C6": 1046.5, "D6": 1174.66, "E6": 1318.51, "G4": 392.0, "A4": 440.0, "R": 0}


def square(freq, dur, vol=0.35, duty=0.5):
    n = int(SR * dur)
    out = []
    for i in range(n):
        if freq <= 0:
            out.append(0.0)
            continue
        phase = (i * freq / SR) % 1.0
        v = vol if phase < duty else -vol
        env = min(1.0, i / 80, (n - i) / 200)
        out.append(v * env)
    return out


def tone(freqs, dur, vol=0.3):
    n = int(SR * dur)
    out = []
    for i in range(n):
        v = sum(math.sin(2 * math.pi * f * i / SR) for f in freqs) / len(freqs)
        env = min(1.0, i / 100, (n - i) / 300)
        out.append(v * vol * env)
    return out


def write_wav(path, samples):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, s)) * 32000)) for s in samples))


def melody(seq, unit=0.11, duty=0.5, vol=0.33):
    out = []
    for note, beats in seq:
        out += square(NOTE[note], unit * beats * 0.92, vol, duty)
        out += [0.0] * int(SR * unit * beats * 0.08)
    return out


def lowpass(samples, k):
    """One-pole low-pass (k near 1 = darker)."""
    out, y = [], 0.0
    for x in samples:
        y = k * y + (1 - k) * x
        out.append(y)
    return out


def loop_fade(samples, n=600):
    """Cross-fade the tail into the head so a 2 second clip loops without a click."""
    out = list(samples)
    for i in range(n):
        t = i / n
        out[i] = samples[i] * t + samples[len(samples) - n + i] * (1 - t)
    return out[: len(out) - n]  # the cut tail is what the head now blends in


def gen_engine(seconds=2.0):
    """Old steam-engine generator: slow piston chug, rumble, rattling valves."""
    import random
    rng = random.Random(41)
    n = int(SR * seconds)
    chugs_per_sec = 4  # integer so the clip loops
    n += 600  # extra tail consumed by loop_fade
    noise = [rng.uniform(-1, 1) for _ in range(n)]
    low = lowpass(noise, 0.97)
    out = []
    for i in range(n):
        t = i / SR
        phase = (t * chugs_per_sec) % 1.0
        env = math.exp(-phase * 7.0)  # sharp thump, long decay
        thump = math.sin(2 * math.pi * (46 + 30 * env) * t) * env
        rumble = math.sin(2 * math.pi * 31 * t) * 0.25 + low[i] * 1.6
        valve = 0.0
        if 0.52 < phase < 0.60:
            valve = noise[i] * 0.22 * (1 - abs(phase - 0.56) / 0.04)
        out.append((thump * 0.75 + rumble * 0.35 + valve) * 0.62)
    return loop_fade(out)


def rack_hum(seconds=2.0):
    """Mains hum plus fan whoosh and a little disk chatter."""
    import random
    rng = random.Random(7)
    n = int(SR * seconds) + 600  # extra tail consumed by loop_fade
    noise = [rng.uniform(-1, 1) for _ in range(n)]
    fan = lowpass(noise, 0.86)
    out = []
    for i in range(n):
        t = i / SR
        hum = math.sin(2 * math.pi * 60 * t) * 0.5 + math.sin(2 * math.pi * 120 * t) * 0.3 + math.sin(2 * math.pi * 180 * t) * 0.12
        flutter = 0.85 + 0.15 * math.sin(2 * math.pi * 2 * t)
        out.append((hum * 0.55 + fan[i] * 1.1 * flutter) * 0.55)
    # a few quiet disk ticks
    for k in range(7):
        pos = int(n * (0.07 + k * 0.137)) % (n - 400)
        for j in range(160):
            out[pos + j] += math.sin(j * 0.7) * math.exp(-j / 28) * 0.22
    return loop_fade(out)


def mast_ping():
    """Short relay clunk then a rising two-tone chirp: 'transmitting'."""
    out = []
    for i in range(int(SR * 0.06)):
        out.append(math.sin(i * 0.5) * math.exp(-i / 160) * 0.5)
    out += [0.0] * int(SR * 0.05)
    out += square(NOTE["G5"], 0.07, 0.22, 0.3) + square(NOTE["C6"], 0.09, 0.22, 0.3)
    return out


def mast_fault():
    """Low double buzz: powered but not connected."""
    out = []
    for _ in range(2):
        out += square(196, 0.16, 0.26, 0.5) + [0.0] * int(SR * 0.08)
    return out


def chiller_loop(seconds=2.0):
    """Compressor drone with a big slow fan: low, steady and cold."""
    import random
    rng = random.Random(19)
    n = int(SR * seconds) + 600
    noise = [rng.uniform(-1, 1) for _ in range(n)]
    air = lowpass(noise, 0.93)
    out = []
    for i in range(n):
        t = i / SR
        comp = math.sin(2 * math.pi * 50 * t) * 0.45 + math.sin(2 * math.pi * 100 * t) * 0.2
        blade = 0.8 + 0.2 * math.sin(2 * math.pi * 3 * t)
        out.append((comp * 0.5 + air[i] * 1.5 * blade) * 0.5)
    return loop_fade(out)


def drone_buzz(seconds=1.5):
    """Four small rotors: a buzzy saw tone with a slight beat."""
    n = int(SR * seconds)
    out = []
    for i in range(n):
        t = i / SR
        v = 0.0
        for f in (180, 186, 360, 371):
            v += ((t * f) % 1.0 - 0.5)
        env = min(1.0, i / 2000, (n - i) / 3000)
        out.append(v * 0.12 * env)
    return lowpass(out, 0.5)


def dialup():
    """An original modem handshake: dial tones, a carrier whistle and static."""
    import random
    rng = random.Random(3)
    out = []
    for f in (697, 770, 852, 941, 770):
        out += tone([f, f * 1.7], 0.08, 0.22) + [0.0] * int(SR * 0.03)
    out += tone([2100], 0.35, 0.18)
    for i in range(int(SR * 0.6)):
        t = i / SR
        out.append((math.sin(2 * math.pi * (1200 + 600 * math.sin(t * 40)) * t) * 0.12 + rng.uniform(-1, 1) * 0.08))
    out += tone([980, 1180], 0.25, 0.15)
    return out


def pc_boot():
    """Short power-on: a click and a cheerful rising chime."""
    out = [math.sin(i * 0.4) * math.exp(-i / 120) * 0.4 for i in range(int(SR * 0.05))]
    out += [0.0] * int(SR * 0.08)
    for f in (523.25, 659.25, 783.99, 1046.5):
        out += tone([f, f * 2], 0.12, 0.2)
    return out


def build_sounds():
    d = os.path.join(RP, "sounds", "tc")
    # An original two-bar ringtone (not based on any existing tune)
    classic = [("E6", 1), ("D6", 1), ("C6", 2), ("G5", 1), ("A5", 1), ("C6", 2),
               ("E6", 1), ("G5", 1), ("A5", 1), ("C6", 1), ("D6", 2), ("R", 2)]
    write_wav(os.path.join(d, "ring_classic.wav"), melody(classic))
    retro = [("C6", 1), ("E6", 1), ("C6", 1), ("E6", 1), ("C6", 1), ("E6", 1), ("R", 2)] * 2
    write_wav(os.path.join(d, "ring_retro.wav"), melody(retro, unit=0.07, duty=0.25))
    beep = ([("A5", 2), ("R", 1)] * 3) + [("R", 4)]
    write_wav(os.path.join(d, "ring_beep.wav"), melody(beep, unit=0.1))
    write_wav(os.path.join(d, "sms.wav"), melody([("E6", 1), ("R", 1), ("E6", 1)], unit=0.08))
    write_wav(os.path.join(d, "key.wav"), square(1400, 0.035, 0.25))
    write_wav(os.path.join(d, "connect.wav"), melody([("C6", 1), ("G5", 1), ("C6", 2)], unit=0.06, duty=0.3))
    write_wav(os.path.join(d, "hangup.wav"), melody([("G5", 2), ("C5", 3)], unit=0.07, duty=0.3))
    write_wav(os.path.join(d, "ringback.wav"), tone([440, 480], 1.0, 0.18) + [0.0] * int(SR * 0.4))
    write_wav(os.path.join(d, "no_service.wav"), melody([("E6", 2), ("C6", 2), ("G5", 3)], unit=0.09, duty=0.5))
    write_wav(os.path.join(d, "alarm.wav"), melody([("A5", 1), ("E5", 1)] * 3, unit=0.09, duty=0.5))
    write_wav(os.path.join(d, "generator_loop.wav"), gen_engine())
    write_wav(os.path.join(d, "rack_hum.wav"), rack_hum())
    write_wav(os.path.join(d, "mast_ping.wav"), mast_ping())
    write_wav(os.path.join(d, "mast_fault.wav"), mast_fault())
    write_wav(os.path.join(d, "chiller.wav"), chiller_loop())
    write_wav(os.path.join(d, "drone.wav"), drone_buzz())
    write_wav(os.path.join(d, "dialup.wav"), dialup())
    write_wav(os.path.join(d, "pc_boot.wav"), pc_boot())
    defs = {}
    for key, fname, vol in (("ring.classic", "ring_classic", 0.9), ("ring.retro", "ring_retro", 0.9),
                            ("ring.beep", "ring_beep", 0.9), ("sms", "sms", 0.8), ("key", "key", 0.5),
                            ("connect", "connect", 0.8), ("hangup", "hangup", 0.8), ("ringback", "ringback", 0.6),
                            ("no_service", "no_service", 0.8), ("alarm", "alarm", 0.8),
                            ("dialup", "dialup", 0.7), ("pc_boot", "pc_boot", 0.7)):
        defs["tc." + key] = {"category": "player", "sounds": [{"name": "sounds/tc/" + fname, "volume": vol}]}
    for key, fname, vol, lo, hi in (("generator", "generator_loop", 1.0, 3, 24), ("rack_hum", "rack_hum", 0.8, 2, 16),
                                    ("mast_ping", "mast_ping", 0.9, 8, 40), ("mast_fault", "mast_fault", 0.9, 6, 24),
                                    ("chiller", "chiller", 0.8, 2, 16), ("drone", "drone", 1.0, 4, 32)):
        defs["tc." + key] = {"category": "block", "min_distance": lo, "max_distance": hi,
                             "sounds": [{"name": "sounds/tc/" + fname, "volume": vol}]}
    write_json(os.path.join(RP, "sounds", "sound_definitions.json"),
               {"format_version": "1.14.0", "sound_definitions": defs})


# ---------------------------------------------------------------------------
# Behavior pack JSON
# ---------------------------------------------------------------------------
BLOCK_FMT = "1.21.90"
ITEM_FMT = "1.21.90"

ROTATE_PERMS = [
    {"condition": "q.block_state('minecraft:cardinal_direction') == 'north'", "components": {"minecraft:transformation": {"rotation": [0, 0, 0]}}},
    {"condition": "q.block_state('minecraft:cardinal_direction') == 'west'", "components": {"minecraft:transformation": {"rotation": [0, 90, 0]}}},
    {"condition": "q.block_state('minecraft:cardinal_direction') == 'south'", "components": {"minecraft:transformation": {"rotation": [0, 180, 0]}}},
    {"condition": "q.block_state('minecraft:cardinal_direction') == 'east'", "components": {"minecraft:transformation": {"rotation": [0, -90, 0]}}},
]
ROTATE_TRAIT = {"minecraft:placement_direction": {"enabled_states": ["minecraft:cardinal_direction"], "y_rotation_offset": 180}}


def box(x, y, z, w, h, d):
    return {"origin": [x - 8, y, z - 8], "size": [w, h, d]}


LAMP_LIGHT = {0: 2, 1: 3, 2: 5}


def lamp_geo(identifier):
    return {"identifier": identifier, "bone_visibility": dict(LAMP_BONES)}


def block_json(ident, geo, texture, *, kind, hardness=2.0, collision=None, selection=None, rotate=False,
               states=None, perms=None, light=0, render="opaque", menu=True, loot=None, extra=None, interact=False,
               lamp=False, lamp_bones=True):
    if lamp:
        if not lamp_bones:
            pass  # the model shows tc:lamp its own way (the PC screen)
        elif isinstance(geo, dict):
            geo = {**geo, "bone_visibility": {**geo.get("bone_visibility", {}), **LAMP_BONES}}
        else:
            geo = lamp_geo(geo)
        states = {**(states or {}), "tc:lamp": [0, 1, 2]}
        perms = [{"condition": f"q.block_state('tc:lamp') == {k}", "components": {"minecraft:light_emission": v}}
                 for k, v in LAMP_LIGHT.items()] + list(perms or [])
    comps = {
        "minecraft:display_name": f"tile.tc.{ident}.name",
        "minecraft:geometry": geo if isinstance(geo, dict) else {"identifier": geo},
        "minecraft:material_instances": {"*": {"texture": texture, "render_method": render}},
        "minecraft:destructible_by_mining": {"seconds_to_destroy": hardness},
        "minecraft:destructible_by_explosion": {"explosion_resistance": 6},
        "minecraft:map_color": "#6f757e",
        "tc:node": {"kind": kind},
    }
    if interact:
        comps["tc:machine"] = {"kind": kind}
    if collision is not None:
        comps["minecraft:collision_box"] = collision
    if selection is not None:
        comps["minecraft:selection_box"] = selection
    if light:
        comps["minecraft:light_emission"] = light
    if collision is not None or render != "opaque":
        comps["minecraft:light_dampening"] = 0
    if loot:
        comps["minecraft:loot"] = loot
    if extra:
        comps.update(extra)
    desc = {"identifier": f"tc:{ident}", "menu_category": {"category": "items" if menu else "none"}}
    if states:
        desc["states"] = states
    if rotate:
        desc["traits"] = ROTATE_TRAIT
    data = {"format_version": BLOCK_FMT, "minecraft:block": {"description": desc, "components": comps}}
    p = list(ROTATE_PERMS if rotate else []) + list(perms or [])
    if p:
        data["minecraft:block"]["permutations"] = p
    write_json(os.path.join(BP, "blocks", f"{ident}.json"), data)


def mat(tex, render="opaque"):
    return {"minecraft:material_instances": {"*": {"texture": tex, "render_method": render}}}


def cable_collision_perms():
    """One collision box per cable: the core, stretched to the full block along
    every axis the cable connects on, so players can no longer walk through it."""
    perms = []
    for x in (0, 1):
        for y in (0, 1):
            for z in (0, 1):
                if not (x or y or z):
                    continue
                cond = " && ".join([
                    ("(q.block_state('tc:east') || q.block_state('tc:west'))" if x else "!(q.block_state('tc:east') || q.block_state('tc:west'))"),
                    ("(q.block_state('tc:up') || q.block_state('tc:down'))" if y else "!(q.block_state('tc:up') || q.block_state('tc:down'))"),
                    ("(q.block_state('tc:north') || q.block_state('tc:south'))" if z else "!(q.block_state('tc:north') || q.block_state('tc:south'))"),
                ])
                size = (16 if x else 6, 16 if y else 6, 16 if z else 6)
                origin = (0 if x else 5, 0 if y else 5, 0 if z else 5)
                bx = box(origin[0], origin[1], origin[2], *size)
                perms.append({"condition": cond, "components": {"minecraft:collision_box": bx, "minecraft:selection_box": bx}})
    return perms


def build_bp_blocks():
    full = box(0, 0, 0, 16, 16, 16)
    block_json("coal_generator", "geometry.tc_coal_generator", "tc_coal_generator", kind="coal_generator",
               hardness=3, rotate=True, interact=True, lamp=True, render="alpha_test", states={"tc:lit": [False, True]},
               perms=[{"condition": "q.block_state('tc:lit')", "components": {**mat("tc_coal_generator_lit", "alpha_test"), "minecraft:light_emission": 13}}])
    block_json("solar_panel", "geometry.tc_solar_panel", "tc_solar_panel", kind="solar_panel", hardness=1.5, lamp=True,
               collision=box(0, 0, 0, 16, 8, 16), selection=box(0, 0, 0, 16, 9, 16), interact=True)
    block_json("battery_bank", "geometry.tc_battery_bank", "tc_battery_bank_0", kind="battery_bank", hardness=3,
               rotate=True, interact=True, lamp=True, states={"tc:level": [0, 1, 2, 3, 4]},
               perms=[{"condition": f"q.block_state('tc:level') == {i}", "components": mat(f"tc_battery_bank_{i}")} for i in range(1, 5)])
    sides = ["north", "south", "east", "west", "up", "down"]
    cable_states = {f"tc:{s}": [False, True] for s in sides}
    for ident, kind in (("power_cable", "power_cable"), ("copper_line", "copper_line"), ("fiber_cable", "fiber_cable"),
                        ("coax_cable", "coax_cable"), ("ethernet_cable", "ethernet_cable")):
        geo = {"identifier": f"geometry.tc_{ident}",
               "bone_visibility": {"core": True, **{s: f"q.block_state('tc:{s}')" for s in sides}}}
        core = box(5, 5, 5, 6, 6, 6)
        block_json(ident, geo, f"tc_{ident}", kind=kind, hardness=0.4, collision=core, selection=core,
                   states=cable_states, perms=cable_collision_perms(), render="opaque")
    block_json("modem", "geometry.tc_modem", "tc_modem", kind="modem", hardness=1, rotate=True, interact=True, lamp=True,
               collision=box(3, 0, 4, 10, 3, 8), selection=box(3, 0, 4, 10, 7, 8))
    block_json("server_rack", "geometry.tc_server_rack", "tc_server_rack", kind="server_rack", hardness=3,
               rotate=True, interact=True, lamp=True)
    block_json("mast_base", "geometry.tc_mast_base", "tc_mast_base", kind="mast_base", hardness=4, rotate=True,
               interact=True, lamp=True, render="alpha_test")
    block_json("mast_segment", "geometry.tc_mast_segment", "tc_mast_segment", kind="mast_part", hardness=3,
               collision=box(3, 0, 3, 10, 16, 10), selection=box(3, 0, 3, 10, 16, 10), render="alpha_test",
               menu=False, loot="loot_tables/tc/empty.json")
    block_json("mast_antenna", "geometry.tc_mast_antenna", "tc_mast_antenna", kind="mast_part", hardness=3,
               collision=box(2, 0, 2, 12, 16, 12), selection=box(2, 0, 2, 12, 16, 12), render="alpha_test",
               menu=False, loot="loot_tables/tc/empty.json", states={"tc:online": [False, True]},
               perms=[{"condition": "q.block_state('tc:online')", "components": {**mat("tc_mast_antenna_on", "alpha_test"), "minecraft:light_emission": 10}}])
    write_json(os.path.join(BP, "loot_tables", "tc", "empty.json"), {"pools": []})

    # ---- Release 1.0: higher tower tiers -------------------------------------
    for stem, seg_box, ant_box, light, on_light in (
            ("relay", box(3, 0, 3, 10, 16, 10), box(1, 0, 1, 14, 16, 14), 0, 10),
            ("prism", box(3, 0, 4, 10, 16, 10), box(3, 0, 3, 10, 16, 10), 0, 11),
            ("spire", box(5, 0, 5, 6, 16, 6), box(4, 0, 4, 8, 16, 8), 0, 12)):
        block_json(f"{stem}_base", f"geometry.tc_{stem}_base", f"tc_{stem}_base", kind=f"{stem}_base", hardness=4,
                   rotate=True, interact=True, lamp=True, render="alpha_test")
        block_json(f"{stem}_segment", f"geometry.tc_{stem}_segment", f"tc_{stem}_segment", kind="mast_part", hardness=3,
                   collision=seg_box, selection=seg_box, render="alpha_test", menu=False, loot="loot_tables/tc/empty.json")
        block_json(f"{stem}_antenna", f"geometry.tc_{stem}_antenna", f"tc_{stem}_antenna", kind="mast_part", hardness=3,
                   collision=ant_box, selection=ant_box, render="alpha_test", menu=False, loot="loot_tables/tc/empty.json",
                   states={"tc:online": [False, True]},
                   perms=[{"condition": "q.block_state('tc:online')", "components": {**mat(f"tc_{stem}_antenna_on", "alpha_test"), "minecraft:light_emission": on_light}}])

    # ---- fiber equipment, cooling, PC ------------------------------------------
    block_json("olt", "geometry.tc_olt", "tc_olt", kind="olt", hardness=2, rotate=True, interact=True, lamp=True,
               collision=box(1, 0, 3, 14, 6, 10), selection=box(1, 0, 1, 14, 6, 12))
    block_json("ont", "geometry.tc_ont", "tc_ont", kind="ont", hardness=1, rotate=True, interact=True, lamp=True,
               collision=box(4, 0, 5, 8, 9, 5), selection=box(4, 0, 5, 8, 9, 5))
    block_json("chiller", "geometry.tc_chiller", "tc_chiller", kind="chiller", hardness=3, rotate=True, interact=True, lamp=True)
    pc_geo = {"identifier": "geometry.tc_desktop_pc", "bone_visibility": dict(R.SCREEN_BONES)}
    block_json("desktop_pc", pc_geo, "tc_desktop_pc", kind="desktop_pc", hardness=1.5, rotate=True, interact=True, lamp=True, lamp_bones=False,
               collision=box(1, 0, 1, 14, 10, 13), selection=box(1, 0, 1, 14, 10, 13))

    # ---- Beta content: home networking ------------------------------------------
    block_json("router", "geometry.tc_router", "tc_router", kind="router", hardness=1, rotate=True, interact=True, lamp=True,
               collision=box(2, 0, 4, 12, 4, 8), selection=box(2, 0, 3, 12, 8, 9))
    block_json("network_switch", "geometry.tc_network_switch", "tc_network_switch", kind="network_switch", hardness=1, rotate=True,
               interact=True, lamp=True, collision=box(1, 0, 4, 14, 3, 9), selection=box(1, 0, 4, 14, 4, 9))
    block_json("repeater", "geometry.tc_repeater", "tc_repeater", kind="repeater", hardness=1, interact=True, lamp=True,
               collision=box(4, 4, 4, 8, 8, 8), selection=box(3, 3, 3, 10, 10, 10))
    block_json("wifi_router", "geometry.tc_wifi_router", "tc_wifi_router", kind="wifi_router", hardness=1, rotate=True, interact=True,
               lamp=True, collision=box(3, 0, 5, 10, 3, 7), selection=box(3, 0, 4, 10, 12, 8))
    block_json("charging_dock", "geometry.tc_charging_dock", "tc_charging_dock", kind="charging_dock", hardness=1, rotate=True,
               interact=True, lamp=True, collision=box(2, 0, 3, 12, 2, 10), selection=box(2, 0, 3, 12, 9, 10), light=4)
    # ---- green power and the grid -------------------------------------------------
    block_json("wind_turbine", "geometry.tc_wind_turbine", "tc_wind_turbine", kind="wind_turbine", hardness=3, rotate=True,
               interact=True, lamp=True, render="alpha_test")
    block_json("wind_pole", "geometry.tc_wind_pole", "tc_wind_pole", kind="mast_part", hardness=3, collision=box(5, 0, 5, 6, 16, 6),
               selection=box(5, 0, 5, 6, 16, 6), menu=False, loot="loot_tables/tc/empty.json")
    rotor_geo = {"identifier": "geometry.tc_wind_head", "bone_visibility": dict(R_BETA.ROTOR_BONES)}
    block_json("wind_head", rotor_geo, "tc_wind_head", kind="mast_part", hardness=3, collision=box(4, 0, 3, 8, 16, 12),
               selection=box(4, 0, 2, 8, 16, 13), menu=False, loot="loot_tables/tc/empty.json", rotate=True, render="alpha_test",
               states={"tc:angle": [0, 1, 2, 3]})
    block_json("hydro_turbine", "geometry.tc_hydro_turbine", "tc_hydro_turbine", kind="hydro_turbine", hardness=3, rotate=True,
               interact=True, lamp=True)
    block_json("utility_pole", "geometry.tc_utility_pole", "tc_utility_pole", kind="utility_pole", hardness=2, interact=True,
               lamp=True, collision=box(4, 0, 4, 8, 16, 8), selection=box(4, 0, 4, 8, 16, 8))
    block_json("pole_segment", "geometry.tc_pole_segment", "tc_pole_segment", kind="mast_part", hardness=2,
               collision=box(6, 0, 6, 4, 16, 4), selection=box(5, 0, 5, 6, 16, 6), menu=False, loot="loot_tables/tc/empty.json")
    block_json("pole_top", "geometry.tc_pole_top", "tc_pole_top", kind="mast_part", hardness=2, rotate=True,
               collision=box(6, 0, 6, 4, 14, 4), selection=box(0, 0, 6, 16, 14, 4), menu=False, loot="loot_tables/tc/empty.json")
    block_json("transformer", "geometry.tc_transformer", "tc_transformer", kind="transformer", hardness=3, rotate=True,
               interact=True, lamp=True, collision=box(1, 0, 3, 14, 11, 10), selection=box(0, 0, 3, 16, 13, 10))
    breaker_geo = {"identifier": "geometry.tc_breaker", "bone_visibility": dict(R_BETA.BREAKER_BONES)}
    block_json("breaker", breaker_geo, "tc_breaker", kind="breaker", hardness=2, rotate=True, interact=True, lamp=True,
               states={"tc:closed": [True, False]}, collision=box(3, 0, 4, 10, 13, 8), selection=box(3, 0, 4, 10, 13, 8))
    # ---- cooling ----------------------------------------------------------------------
    block_json("air_conditioner", "geometry.tc_air_conditioner", "tc_air_conditioner", kind="air_conditioner", hardness=3,
               rotate=True, interact=True, lamp=True)
    # ---- 1.1 Tycoon: Electricity Grid connection -----------------------------------
    block_json("grid_connection", "geometry.tc_grid_connection", "tc_grid_connection", kind="grid_connection", hardness=4,
               rotate=True, interact=True, lamp=True, collision=box(1, 0, 2, 14, 15, 12), selection=box(1, 0, 2, 14, 15, 12))


def item_json(ident, icon_name, stack=64, equipped=False, extra=None, category="items"):
    comps = {
        "minecraft:icon": icon_name,
        "minecraft:display_name": {"value": f"item.tc.{ident}.name"},
        "minecraft:max_stack_size": stack,
    }
    if equipped:
        comps["minecraft:hand_equipped"] = True
    if extra:
        comps.update(extra)
    write_json(os.path.join(BP, "items", f"{ident}.json"), {
        "format_version": ITEM_FMT,
        "minecraft:item": {"description": {"identifier": f"tc:{ident}", "menu_category": {"category": category}}, "components": comps},
    })


def build_bp_items():
    item_json("brick_phone", "tc_brick_phone", 1, True, category="equipment")
    item_json("line_tester", "tc_line_tester", 1, True, category="equipment")
    item_json("redstone_cpu", "tc_redstone_cpu", 16)
    item_json("ram_stick", "tc_ram_stick", 16)
    item_json("cooling_fan", "tc_cooling_fan", 16)
    item_json("telecom_manual", "tc_telecom_manual", 1)
    item_json("repair_kit", "tc_repair_kit", 16)
    item_json("flip_phone", "tc_flip_phone", 1, True, category="equipment")
    item_json("smartphone", "tc_smartphone", 1, True, category="equipment")
    item_json("laptop", "tc_laptop", 1, True, category="equipment")
    item_json("sim_card", "tc_sim_card", 16)
    for part in ("gpu", "storage_drive", "psu", "network_card", "water_cooling_kit"):
        item_json(part, f"tc_{part}", 16)
    # 1.3 AI Data Centers
    for part in ("advanced_processor", "ddr5_ram", "ai_gpu"):
        item_json(part, f"tc_{part}", 16)
    # 1.1 Tycoon items
    for hp in ("headphones_basic", "headphones_studio", "headphones_pro"):
        item_json(hp, f"tc_{hp}", 1, category="equipment",
                  extra={"minecraft:wearable": {"slot": "slot.armor.head", "protection": 0}, "minecraft:tags": {"tags": ["tc:headphones"]}})
    item_json("telecom_menu", "tc_telecom_menu", 1, True, category="equipment")
    for g in ("3g", "4g", "5g"):
        item_json(f"upgrade_kit_{g}", f"tc_upgrade_kit_{g}", 16)
    # 1.2: cables get flat pixel icons in the inventory instead of the 3D block. The item has
    # the same id as the block and replaces the block's own item.
    for cable in R_V12.CABLES:
        write_json(os.path.join(BP, "items", f"{cable}.json"), {
            "format_version": ITEM_FMT,
            "minecraft:item": {
                "description": {"identifier": f"tc:{cable}", "menu_category": {"category": "items"}},
                "components": {
                    "minecraft:icon": f"tc_{cable}",
                    "minecraft:display_name": {"value": f"tile.tc.{cable}.name"},
                    "minecraft:max_stack_size": 64,
                    "minecraft:block_placer": {"block": f"tc:{cable}", "replace_block_item": True},
                },
            }})


def shaped(name, pattern, key, result, count=1, unlock=("minecraft:copper_ingot",)):
    write_json(os.path.join(BP, "recipes", f"{name}.json"), {
        "format_version": "1.20.10",
        "minecraft:recipe_shaped": {
            "description": {"identifier": f"tc:{name}"},
            "tags": ["crafting_table"],
            "pattern": pattern,
            "key": {k: {"item": v} for k, v in key.items()},
            "unlock": [{"item": u} for u in unlock],
            "result": {"item": result, "count": count},
        },
    })


def build_bp_recipes():
    shaped("brick_phone", ["  C", "IGI", "IRI"], {"C": "minecraft:copper_ingot", "I": "minecraft:iron_ingot", "G": "minecraft:glass_pane", "R": "minecraft:redstone"}, "tc:brick_phone")
    shaped("coal_generator", ["ICI", "IFI", "IRI"], {"I": "minecraft:iron_ingot", "C": "minecraft:copper_ingot", "F": "minecraft:furnace", "R": "minecraft:redstone"}, "tc:coal_generator", unlock=("minecraft:furnace", "minecraft:copper_ingot"))
    shaped("solar_panel", ["GGG", "LDL", "ICI"], {"G": "minecraft:glass", "L": "minecraft:lapis_lazuli", "D": "minecraft:daylight_detector", "I": "minecraft:iron_ingot", "C": "minecraft:copper_ingot"}, "tc:solar_panel", unlock=("minecraft:daylight_detector",))
    shaped("battery_bank", ["CRC", "IBI", "IRI"], {"C": "minecraft:copper_ingot", "R": "minecraft:redstone", "I": "minecraft:iron_ingot", "B": "minecraft:redstone_block"}, "tc:battery_bank", unlock=("minecraft:redstone_block",))
    shaped("power_cable", ["KKK", "CCC", "KKK"], {"K": "minecraft:dried_kelp", "C": "minecraft:copper_ingot"}, "tc:power_cable", 8)
    shaped("copper_line", ["SSS", "CCC", "SSS"], {"S": "minecraft:string", "C": "minecraft:copper_ingot"}, "tc:copper_line", 16)
    shaped("modem", ["RLR", "IQI"], {"R": "minecraft:redstone", "L": "tc:copper_line", "I": "minecraft:iron_ingot", "Q": "minecraft:quartz"}, "tc:modem", unlock=("tc:copper_line",))
    shaped("server_rack", ["IBI", "IRI", "IBI"], {"I": "minecraft:iron_ingot", "B": "minecraft:iron_bars", "R": "minecraft:redstone"}, "tc:server_rack", unlock=("minecraft:iron_ingot",))
    shaped("redstone_cpu", ["GQG", "QRQ", "GQG"], {"G": "minecraft:gold_nugget", "Q": "minecraft:quartz", "R": "minecraft:redstone_block"}, "tc:redstone_cpu", unlock=("minecraft:quartz",))
    shaped("ram_stick", ["RRR", "GKG"], {"R": "minecraft:redstone", "G": "minecraft:gold_nugget", "K": "minecraft:green_dye"}, "tc:ram_stick", 2, unlock=("minecraft:redstone",))
    shaped("cooling_fan", ["INI", "NRN", "INI"], {"I": "minecraft:iron_ingot", "N": "minecraft:iron_nugget", "R": "minecraft:redstone"}, "tc:cooling_fan", unlock=("minecraft:iron_nugget",))
    shaped("mast_base", ["CLC", "IRI", "BBB"], {"C": "minecraft:copper_ingot", "L": "minecraft:lightning_rod", "I": "minecraft:iron_ingot", "R": "minecraft:redstone_block", "B": "minecraft:iron_block"}, "tc:mast_base", unlock=("minecraft:lightning_rod",))
    shaped("line_tester", ["C", "T", "S"], {"C": "minecraft:copper_ingot", "T": "minecraft:redstone_torch", "S": "minecraft:stick"}, "tc:line_tester")
    shaped("telecom_manual", ["C", "B"], {"C": "minecraft:copper_ingot", "B": "minecraft:book"}, "tc:telecom_manual", unlock=("minecraft:book", "minecraft:copper_ingot"))
    # Release 1.0
    shaped("fiber_cable", ["GGG", "YQY", "GGG"], {"G": "minecraft:glass_pane", "Y": "minecraft:yellow_dye", "Q": "minecraft:quartz"}, "tc:fiber_cable", 16, unlock=("minecraft:quartz",))
    shaped("olt", ["FFF", "IRI", "ICI"], {"F": "tc:fiber_cable", "I": "minecraft:iron_ingot", "R": "tc:redstone_cpu", "C": "minecraft:comparator"}, "tc:olt", unlock=("tc:fiber_cable",))
    shaped("ont", ["QFQ", "IRI"], {"Q": "minecraft:quartz", "F": "tc:fiber_cable", "I": "minecraft:iron_ingot", "R": "minecraft:redstone"}, "tc:ont", unlock=("tc:fiber_cable",))
    shaped("chiller", ["IFI", "BWB", "IRI"], {"I": "minecraft:iron_ingot", "F": "tc:cooling_fan", "B": "minecraft:blue_ice", "W": "minecraft:water_bucket", "R": "minecraft:redstone_block"}, "tc:chiller", unlock=("tc:cooling_fan",))
    shaped("desktop_pc", ["SGS", "SRS", "KKK"], {"S": "minecraft:smooth_stone", "G": "minecraft:glass_pane", "R": "tc:redstone_cpu", "K": "minecraft:stone_button"}, "tc:desktop_pc", unlock=("tc:redstone_cpu",))
    shaped("relay_base", ["CAC", "RMR", "IBI"], {"C": "minecraft:copper_block", "A": "tc:ram_stick", "R": "minecraft:red_concrete", "M": "tc:mast_base", "I": "minecraft:iron_block", "B": "minecraft:redstone_block"}, "tc:relay_base", unlock=("tc:mast_base",))
    shaped("prism_base", ["APA", "FRF", "IDI"], {"A": "minecraft:amethyst_shard", "P": "tc:redstone_cpu", "F": "tc:fiber_cable", "R": "tc:relay_base", "I": "minecraft:iron_block", "D": "minecraft:diamond"}, "tc:prism_base", unlock=("tc:relay_base",))
    shaped("spire_base", ["QEQ", "FPF", "QNQ"], {"Q": "minecraft:quartz_block", "E": "minecraft:end_rod", "F": "tc:fiber_cable", "P": "tc:prism_base", "N": "minecraft:netherite_ingot"}, "tc:spire_base", unlock=("tc:prism_base",))
    shaped("repair_kit", ["ICI", "RWR"], {"I": "minecraft:iron_ingot", "C": "minecraft:copper_ingot", "R": "minecraft:redstone", "W": "minecraft:white_wool"}, "tc:repair_kit", unlock=("minecraft:iron_ingot",))
    # Beta content
    shaped("coax_cable", ["KKK", "CIC", "KKK"], {"K": "minecraft:black_dye", "C": "minecraft:copper_ingot", "I": "minecraft:iron_nugget"}, "tc:coax_cable", 16, unlock=("minecraft:copper_ingot",))
    shaped("ethernet_cable", ["BBB", "CCC", "BBB"], {"B": "minecraft:blue_dye", "C": "tc:copper_line"}, "tc:ethernet_cable", 12, unlock=("tc:copper_line",))
    shaped("router", ["L L", "IRI", "IQI"], {"L": "minecraft:lightning_rod", "I": "minecraft:iron_ingot", "R": "tc:redstone_cpu", "Q": "minecraft:quartz"}, "tc:router", unlock=("tc:redstone_cpu",))
    shaped("network_switch", ["EEE", "IRI"], {"E": "tc:ethernet_cable", "I": "minecraft:iron_ingot", "R": "minecraft:repeater"}, "tc:network_switch", unlock=("tc:ethernet_cable",))
    shaped("repeater", ["IGI", "CRC", "IGI"], {"I": "minecraft:iron_nugget", "G": "minecraft:gold_ingot", "C": "minecraft:copper_ingot", "R": "minecraft:repeater"}, "tc:repeater", unlock=("minecraft:repeater",))
    shaped("wifi_router", ["RRR", "QTQ", "IEI"], {"R": "minecraft:end_rod", "Q": "minecraft:quartz", "T": "tc:router", "I": "minecraft:iron_ingot", "E": "minecraft:ender_pearl"}, "tc:wifi_router", unlock=("tc:router",))
    shaped("charging_dock", ["GCG", "IRI"], {"G": "minecraft:glass_pane", "C": "minecraft:copper_block", "I": "minecraft:iron_ingot", "R": "minecraft:redstone_block"}, "tc:charging_dock", unlock=("minecraft:copper_block",))
    shaped("wind_turbine", ["WIW", " B ", "SGS"], {"W": "minecraft:white_wool", "I": "minecraft:iron_block", "B": "tc:battery_bank", "S": "minecraft:smooth_stone", "G": "minecraft:gold_ingot"}, "tc:wind_turbine", unlock=("tc:battery_bank",))
    shaped("hydro_turbine", ["IBI", "PWP", "ICI"], {"I": "minecraft:iron_ingot", "B": "minecraft:bucket", "P": "minecraft:piston", "W": "minecraft:water_bucket", "C": "minecraft:copper_block"}, "tc:hydro_turbine", unlock=("minecraft:piston",))
    shaped("utility_pole", ["LCL", " L ", " L "], {"L": "minecraft:stripped_spruce_log", "C": "minecraft:copper_ingot"}, "tc:utility_pole", 2, unlock=("minecraft:stripped_spruce_log",))
    shaped("transformer", ["CIC", "IRI", "CIC"], {"C": "minecraft:copper_block", "I": "minecraft:iron_ingot", "R": "minecraft:redstone_block"}, "tc:transformer", unlock=("minecraft:copper_block",))
    shaped("breaker", ["ILI", "ICI", "IRI"], {"I": "minecraft:iron_ingot", "L": "minecraft:lever", "C": "tc:power_cable", "R": "minecraft:redstone"}, "tc:breaker", unlock=("tc:power_cable",))
    # 1.1: headphones get more expensive with each tier (each one is made from the last)
    shaped("headphones_basic", ["WIW", "S S", "L L"], {"W": "minecraft:white_wool", "I": "minecraft:iron_ingot", "S": "minecraft:string", "L": "minecraft:leather"}, "tc:headphones_basic", unlock=("minecraft:leather",))
    shaped("headphones_studio", ["GRG", "BHB", "C C"], {"G": "minecraft:gold_ingot", "R": "minecraft:redstone_block", "B": "minecraft:black_wool", "H": "tc:headphones_basic", "C": "minecraft:copper_block"}, "tc:headphones_studio", unlock=("tc:headphones_basic",))
    shaped("headphones_pro", ["DAD", "NHN", "ECE"], {"D": "minecraft:diamond", "A": "minecraft:amethyst_shard", "N": "minecraft:netherite_scrap", "H": "tc:headphones_studio", "E": "minecraft:echo_shard", "C": "tc:redstone_cpu"}, "tc:headphones_pro", unlock=("tc:headphones_studio",))
    shaped("telecom_menu", ["PRP", "PBP"], {"P": "minecraft:paper", "R": "minecraft:redstone", "B": "minecraft:book"}, "tc:telecom_menu", unlock=("minecraft:book",))
    shaped("air_conditioner", ["IFI", "SPS", "IRI"], {"I": "minecraft:iron_ingot", "F": "tc:cooling_fan", "S": "minecraft:snow", "P": "minecraft:piston", "R": "minecraft:redstone_block"}, "tc:air_conditioner", unlock=("tc:cooling_fan",))
    shaped("flip_phone", ["GQG", "IRI", "IBI"], {"G": "minecraft:glass_pane", "Q": "minecraft:quartz", "I": "minecraft:iron_ingot", "R": "tc:redstone_cpu", "B": "minecraft:stone_button"}, "tc:flip_phone", unlock=("tc:redstone_cpu",))
    shaped("smartphone", ["GGG", "PRA", "ICI"], {"G": "minecraft:glass_pane", "P": "tc:redstone_cpu", "R": "tc:ram_stick", "A": "minecraft:amethyst_shard", "I": "minecraft:iron_ingot", "C": "minecraft:copper_ingot"}, "tc:smartphone", unlock=("tc:ram_stick",))
    shaped("laptop", ["GGG", "PRS", "III"], {"G": "minecraft:glass_pane", "P": "tc:redstone_cpu", "R": "tc:ram_stick", "S": "tc:storage_drive", "I": "minecraft:iron_ingot"}, "tc:laptop", unlock=("tc:storage_drive",))
    shaped("sim_card", ["PG", "PP"], {"P": "minecraft:paper", "G": "minecraft:gold_nugget"}, "tc:sim_card", 2, unlock=("minecraft:gold_nugget",))
    shaped("gpu", ["IFI", "RDR", "GGG"], {"I": "minecraft:iron_ingot", "F": "tc:cooling_fan", "R": "minecraft:redstone_block", "D": "minecraft:diamond", "G": "minecraft:gold_nugget"}, "tc:gpu", unlock=("minecraft:diamond",))
    shaped("advanced_processor", ["QDQ", "CEC", "QDQ"], {"Q": "minecraft:quartz", "D": "minecraft:diamond", "C": "tc:redstone_cpu", "E": "minecraft:emerald"}, "tc:advanced_processor", unlock=("tc:redstone_cpu",))
    shaped("ddr5_ram", ["AAA", "SGS"], {"A": "minecraft:amethyst_shard", "S": "tc:ram_stick", "G": "minecraft:gold_ingot"}, "tc:ddr5_ram", 2, unlock=("tc:ram_stick",))
    shaped("ai_gpu", ["DGD", "ECE", "III"], {"D": "minecraft:diamond", "G": "tc:gpu", "E": "minecraft:emerald", "C": "tc:advanced_processor", "I": "minecraft:gold_ingot"}, "tc:ai_gpu", unlock=("tc:gpu",))
    shaped("storage_drive", ["III", "IDI", "IRI"], {"I": "minecraft:iron_nugget", "D": "minecraft:music_disc_13", "R": "minecraft:redstone"}, "tc:storage_drive", unlock=("minecraft:iron_nugget",))
    shaped("storage_drive_alt", ["IQI", "QRQ", "IQI"], {"I": "minecraft:iron_ingot", "Q": "minecraft:quartz", "R": "minecraft:redstone"}, "tc:storage_drive", unlock=("minecraft:quartz",))
    shaped("psu", ["ICI", "FBF", "ICI"], {"I": "minecraft:iron_ingot", "C": "minecraft:copper_ingot", "F": "tc:cooling_fan", "B": "minecraft:redstone_block"}, "tc:psu", unlock=("tc:cooling_fan",))
    shaped("network_card", ["EGE", "QRQ"], {"E": "tc:ethernet_cable", "G": "minecraft:gold_ingot", "Q": "minecraft:quartz", "R": "tc:redstone_cpu"}, "tc:network_card", unlock=("tc:ethernet_cable",))
    shaped("water_cooling_kit", ["CBC", "CPC", "III"], {"C": "minecraft:copper_ingot", "B": "minecraft:water_bucket", "P": "minecraft:piston", "I": "minecraft:iron_ingot"}, "tc:water_cooling_kit", unlock=("minecraft:water_bucket",))


# ---------------------------------------------------------------------------
# Resource pack JSON
# ---------------------------------------------------------------------------

def build_rp():
    import shutil
    # start clean so textures of removed variants don't linger in the pack
    shutil.rmtree(os.path.join(RP, "textures", "blocks", "tc"), ignore_errors=True)
    terrain = {}
    models = {
        "coal_generator": [("tc_coal_generator", model_coal_generator(False)), ("tc_coal_generator_lit", model_coal_generator(True))],
        "solar_panel": [("tc_solar_panel", model_solar_panel())],
        "battery_bank": [(f"tc_battery_bank_{i}", model_battery_bank(i)) for i in range(5)],
        "power_cable": [("tc_power_cable", model_cable("power"))],
        "copper_line": [("tc_copper_line", model_cable("line"))],
        "modem": [("tc_modem", model_modem())],
        "server_rack": [("tc_server_rack", model_server_rack())],
        "mast_base": [("tc_mast_base", model_mast_base())],
        "mast_segment": [("tc_mast_segment", model_mast_segment())],
        "mast_antenna": [("tc_mast_antenna", model_mast_antenna(False)), ("tc_mast_antenna_on", model_mast_antenna(True))],
        # Release 1.0
        "fiber_cable": [("tc_fiber_cable", model_cable("fiber"))],
        "relay_base": [("tc_relay_base", R.model_relay_base())],
        "relay_segment": [("tc_relay_segment", R.model_relay_segment())],
        "relay_antenna": [("tc_relay_antenna", R.model_relay_antenna(False)), ("tc_relay_antenna_on", R.model_relay_antenna(True))],
        "prism_base": [("tc_prism_base", R.model_prism_base())],
        "prism_segment": [("tc_prism_segment", R.model_prism_segment())],
        "prism_antenna": [("tc_prism_antenna", R.model_prism_antenna(False)), ("tc_prism_antenna_on", R.model_prism_antenna(True))],
        "spire_base": [("tc_spire_base", R.model_spire_base())],
        "spire_segment": [("tc_spire_segment", R.model_spire_segment())],
        "spire_antenna": [("tc_spire_antenna", R.model_spire_antenna(False)), ("tc_spire_antenna_on", R.model_spire_antenna(True))],
        "olt": [("tc_olt", R.model_olt())],
        "ont": [("tc_ont", R.model_ont())],
        "chiller": [("tc_chiller", R.model_chiller())],
        "desktop_pc": [("tc_desktop_pc", R.model_desktop_pc())],
        # Beta content
        "coax_cable": [("tc_coax_cable", model_cable("coax"))],
        "ethernet_cable": [("tc_ethernet_cable", model_cable("ethernet"))],
        "router": [("tc_router", R_BETA.model_router())],
        "network_switch": [("tc_network_switch", R_BETA.model_switch())],
        "repeater": [("tc_repeater", R_BETA.model_repeater())],
        "wifi_router": [("tc_wifi_router", R_BETA.model_wifi_router())],
        "charging_dock": [("tc_charging_dock", R_BETA.model_charging_dock())],
        "wind_turbine": [("tc_wind_turbine", R_BETA.model_wind_base())],
        "wind_pole": [("tc_wind_pole", R_BETA.model_wind_pole())],
        "wind_head": [("tc_wind_head", R_BETA.model_wind_head())],
        "hydro_turbine": [("tc_hydro_turbine", R_BETA.model_hydro_turbine())],
        "utility_pole": [("tc_utility_pole", R_BETA.model_pole_base())],
        "pole_segment": [("tc_pole_segment", R_BETA.model_pole_segment())],
        "pole_top": [("tc_pole_top", R_BETA.model_pole_top())],
        "transformer": [("tc_transformer", R_BETA.model_transformer())],
        "breaker": [("tc_breaker", R_BETA.model_breaker())],
        "air_conditioner": [("tc_air_conditioner", R_BETA.model_air_conditioner())],
        "grid_connection": [("tc_grid_connection", R_TY.model_grid_connection())],
    }
    for name, variants in models.items():
        geo_written = False
        for tex_name, model in variants:
            geo, img = model.build(atlas_w=64)
            if not geo_written:
                write_json(os.path.join(RP, "models", "blocks", f"{name}.geo.json"), geo)
                geo_written = True
            path = f"textures/blocks/tc/{tex_name}"
            save_png(img, os.path.join(RP, path + ".png"))
            terrain[tex_name] = {"textures": path}
    sounds = {"coal_generator": "metal", "solar_panel": "glass", "battery_bank": "metal", "power_cable": "cloth",
              "copper_line": "copper", "modem": "stone", "server_rack": "metal", "mast_base": "stone",
              "mast_segment": "metal", "mast_antenna": "metal", "fiber_cable": "cloth", "olt": "metal", "ont": "stone",
              "chiller": "metal", "desktop_pc": "stone",
              "coax_cable": "cloth", "ethernet_cable": "cloth", "router": "stone", "network_switch": "metal", "repeater": "metal",
              "wifi_router": "stone", "charging_dock": "stone", "wind_turbine": "stone", "wind_pole": "metal", "wind_head": "metal",
              "hydro_turbine": "metal", "utility_pole": "wood", "pole_segment": "wood", "pole_top": "wood", "transformer": "metal",
              "breaker": "metal", "air_conditioner": "metal", "grid_connection": "metal",
              **{f"{t}_{p}": ("stone" if p == "base" else "metal") for t in ("relay", "prism", "spire") for p in ("base", "segment", "antenna")}}
    write_json(os.path.join(RP, "blocks.json"), {"format_version": [1, 1, 0], **{f"tc:{k}": {"sound": v} for k, v in sounds.items()}})
    write_json(os.path.join(RP, "textures", "terrain_texture.json"), {
        "resource_pack_name": "telecom_craft", "texture_name": "atlas.terrain", "padding": 8, "num_mip_levels": 4,
        "texture_data": terrain})

    # items
    icons = {"brick_phone": ic_brick_phone, "line_tester": ic_line_tester, "redstone_cpu": ic_cpu,
             "ram_stick": ic_ram, "cooling_fan": ic_fan, "telecom_manual": ic_manual, "repair_kit": R.ic_repair_kit,
             **R_BETA.ICONS, **R_TY.ICONS, **R_V12.ICONS, **R_V13.ICONS}
    item_tex = {}
    for name, fn in icons.items():
        path = f"textures/items/tc/{name}"
        save_png(icon(fn), os.path.join(RP, path + ".png"))
        item_tex[f"tc_{name}"] = {"textures": path}
    write_json(os.path.join(RP, "textures", "item_texture.json"), {
        "resource_pack_name": "telecom_craft", "texture_name": "atlas.items", "texture_data": item_tex})

    # brick phone attachable
    geo, img = model_brick_phone().build(atlas_w=64)
    write_json(os.path.join(RP, "models", "entity", "tc_brick_phone.geo.json"), geo)
    save_png(img, os.path.join(RP, "textures", "models", "tc", "brick_phone.png"))
    write_json(os.path.join(RP, "attachables", "brick_phone.json"), {
        "format_version": "1.10.0",
        "minecraft:attachable": {
            "description": {
                "identifier": "tc:brick_phone",
                "materials": {"default": "entity_alphatest", "enchanted": "entity_alphatest_glint"},
                "textures": {"default": "textures/models/tc/brick_phone", "enchanted": "textures/misc/enchanted_item_glint"},
                "geometry": {"default": "geometry.tc_brick_phone"},
                "animations": {"first_person": "animation.tc_brick_phone.first_person_hold",
                               "third_person": "animation.tc_brick_phone.third_person_hold"},
                "scripts": {"animate": [{"first_person": "c.is_first_person"}, {"third_person": "!c.is_first_person"}]},
                "render_controllers": ["controller.render.tc_brick_phone"],
            }
        }})
    write_json(os.path.join(RP, "animations", "tc_brick_phone.animation.json"), {
        "format_version": "1.10.0",
        "animations": {
            "animation.tc_brick_phone.first_person_hold": {"loop": True, "bones": {"phone_body": {
                "position": [0.5, 3.0, -4.0], "rotation": [126.5, -56.3, 84.7], "scale": [0.85, 0.85, 0.85]}}},
            "animation.tc_brick_phone.third_person_hold": {"loop": True, "bones": {"phone_body": {
                "position": [0.0, -2.5, -3.0], "rotation": [-35.0, 180.0, 0.0], "scale": [0.72, 0.72, 0.72]}}},
        }})
    write_json(os.path.join(RP, "render_controllers", "tc_brick_phone.render_controllers.json"), {
        "format_version": "1.10.0",
        "render_controllers": {"controller.render.tc_brick_phone": {
            "geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Texture.default"]}}})

    # UI art
    ui = os.path.join(RP, "textures", "ui", "tc_brick")
    save_png(ui_frame(), os.path.join(ui, "frame.png"))
    save_png(ui_overlay(30, 16, (255, 255, 255, 70)), os.path.join(ui, "key_hover.png"))
    save_png(ui_overlay(30, 16, (0, 0, 0, 90)), os.path.join(ui, "key_pressed.png"))
    save_png(ui_overlay(30, 16, (0, 0, 0, 0)), os.path.join(ui, "key_idle.png"))
    save_png(ui_solid((34, 48, 26, 235)), os.path.join(ui, "row_hover.png"))
    save_png(ui_solid((34, 48, 26, 40)), os.path.join(ui, "row_idle.png"))
    save_png(ui_solid((34, 48, 26, 255)), os.path.join(ui, "lcd_ink.png"))
    save_png(ui_solid((0, 0, 0, 0)), os.path.join(ui, "empty.png"))
    for b in range(6):
        save_png(ui_signal(b), os.path.join(ui, f"signal_{b}.png"))
    for b in range(5):
        save_png(ui_battery(b), os.path.join(ui, f"battery_{b}.png"))

    # Beta held devices: flip phone, smartphone, laptop
    for name, (fn, fp, tp) in R_BETA.HELD.items():
        write_attachable(name, fn(), fp, tp)

    R.build_pc_ui(RP)
    R_BETA.build_ui(RP)
    R_BETA.build_particles(RP)
    R_TY.build(RP)
    build_entities()

    save_png(pack_icon(), os.path.join(RP, "pack_icon.png"))
    save_png(pack_icon(), os.path.join(BP, "pack_icon.png"))


def write_attachable(name, model, fp, tp):
    """Held 3D model for a device item (same rig as the brick phone)."""
    geo, img = model.build(atlas_w=64)
    write_json(os.path.join(RP, "models", "entity", f"tc_{name}.geo.json"), geo)
    save_png(img, os.path.join(RP, "textures", "models", "tc", f"{name}.png"))
    write_json(os.path.join(RP, "attachables", f"{name}.json"), {
        "format_version": "1.10.0",
        "minecraft:attachable": {
            "description": {
                "identifier": f"tc:{name}",
                "materials": {"default": "entity_alphatest", "enchanted": "entity_alphatest_glint"},
                "textures": {"default": f"textures/models/tc/{name}", "enchanted": "textures/misc/enchanted_item_glint"},
                "geometry": {"default": model.identifier},
                "animations": {"first_person": f"animation.tc_{name}.first_person_hold",
                               "third_person": f"animation.tc_{name}.third_person_hold"},
                "scripts": {"animate": [{"first_person": "c.is_first_person"}, {"third_person": "!c.is_first_person"}]},
                "render_controllers": ["controller.render.tc_brick_phone"],
            }
        }})
    (fpos, frot, fs), (tpos, trot, ts) = fp, tp
    write_json(os.path.join(RP, "animations", f"tc_{name}.animation.json"), {
        "format_version": "1.10.0",
        "animations": {
            f"animation.tc_{name}.first_person_hold": {"loop": True, "bones": {"phone_body": {"position": fpos, "rotation": frot, "scale": [fs] * 3}}},
            f"animation.tc_{name}.third_person_hold": {"loop": True, "bones": {"phone_body": {"position": tpos, "rotation": trot, "scale": [ts] * 3}}},
        }})


def build_entities():
    """Delivery drone and field technician: client entities, geometry, textures,
    animations, render controller and behavior files."""
    # geometry + textures
    for name, model in (("delivery_drone", R.model_drone()), ("technician", R.model_technician()), ("gas_supplier", R.model_technician(gas=True))):
        geo, img = model.build(atlas_w=64)
        write_json(os.path.join(RP, "models", "entity", f"tc_{name}.geo.json"), geo)
        save_png(img, os.path.join(RP, "textures", "entity", "tc", f"{name}.png"))
    write_json(os.path.join(RP, "render_controllers", "tc_entities.render_controllers.json"), {
        "format_version": "1.10.0",
        "render_controllers": {
            "controller.render.tc_default": {"geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Texture.default"]},
            "controller.render.tc_drone": {"geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Texture.default"],
                                           "part_visibility": [{"package": "q.property('tc:carrying')"}]},
        }})
    write_json(os.path.join(RP, "animations", "tc_entities.animation.json"), {
        "format_version": "1.10.0",
        "animations": {
            "animation.tc_drone.fly": {"loop": True, "bones": {
                **{f"rotor{i}": {"rotation": [0, f"q.anim_time * {1440 if i % 2 == 0 else -1440}", 0]} for i in range(4)},
                "body": {"position": [0, "math.sin(q.anim_time * 180) * 0.4", 0], "rotation": ["math.sin(q.anim_time * 90) * 3", 0, "math.cos(q.anim_time * 120) * 2"]},
            }},
            "animation.tc_technician.walk": {"loop": True, "bones": {
                "leftArm": {"rotation": ["math.cos(q.anim_time * 38.17) * 40 * q.modified_move_speed", 0, 0]},
                "rightArm": {"rotation": ["-math.cos(q.anim_time * 38.17) * 40 * q.modified_move_speed", 0, 0]},
                "leftLeg": {"rotation": ["-math.cos(q.anim_time * 38.17) * 50 * q.modified_move_speed", 0, 0]},
                "rightLeg": {"rotation": ["math.cos(q.anim_time * 38.17) * 50 * q.modified_move_speed", 0, 0]},
            }},
            "animation.tc_technician.look": {"loop": True, "bones": {"head": {"rotation": ["q.target_x_rotation", "q.target_y_rotation", 0]}}},
            "animation.tc_technician.idle": {"loop": True, "bones": {
                "leftArm": {"rotation": [0, 0, "-2 - math.sin(q.life_time * 60) * 2"]},
                "rightArm": {"rotation": [0, 0, "2 + math.sin(q.life_time * 60) * 2"]},
            }},
        }})
    write_json(os.path.join(RP, "entity", "delivery_drone.entity.json"), {
        "format_version": "1.10.0",
        "minecraft:client_entity": {"description": {
            "identifier": "tc:delivery_drone",
            "materials": {"default": "entity_alphatest"},
            "textures": {"default": "textures/entity/tc/delivery_drone"},
            "geometry": {"default": "geometry.tc_delivery_drone"},
            "animations": {"fly": "animation.tc_drone.fly"},
            "scripts": {"animate": ["fly"]},
            "render_controllers": ["controller.render.tc_drone"],
        }}})
    write_json(os.path.join(RP, "entity", "technician.entity.json"), {
        "format_version": "1.10.0",
        "minecraft:client_entity": {"description": {
            "identifier": "tc:technician",
            "materials": {"default": "entity_alphatest"},
            "textures": {"default": "textures/entity/tc/technician"},
            "geometry": {"default": "geometry.tc_technician"},
            "animations": {"walk": "animation.tc_technician.walk", "look": "animation.tc_technician.look", "idle": "animation.tc_technician.idle"},
            "scripts": {"animate": ["walk", "look", "idle"]},
            "render_controllers": ["controller.render.tc_default"],
            "spawn_egg": {"base_color": "#ff8a1e", "overlay_color": "#1d3f86"},
        }}})

    write_json(os.path.join(RP, "entity", "gas_supplier.entity.json"), {
        "format_version": "1.10.0",
        "minecraft:client_entity": {"description": {
            "identifier": "tc:gas_supplier",
            "materials": {"default": "entity_alphatest"},
            "textures": {"default": "textures/entity/tc/gas_supplier"},
            "geometry": {"default": "geometry.tc_gas_supplier"},
            "animations": {"walk": "animation.tc_technician.walk", "look": "animation.tc_technician.look", "idle": "animation.tc_technician.idle"},
            "scripts": {"animate": ["walk", "look", "idle"]},
            "render_controllers": ["controller.render.tc_default"],
            "spawn_egg": {"base_color": "#c8302a", "overlay_color": "#f2c21a"},
        }}})

    # behavior files
    write_json(os.path.join(BP, "entities", "delivery_drone.json"), {
        "format_version": "1.21.90",
        "minecraft:entity": {
            "description": {"identifier": "tc:delivery_drone", "is_spawnable": False, "is_summonable": True,
                            "properties": {"tc:carrying": {"type": "bool", "default": True, "client_sync": True}}},
            "components": {
                "minecraft:type_family": {"family": ["tc_drone", "inanimate"]},
                "minecraft:collision_box": {"width": 0.8, "height": 0.5},
                "minecraft:health": {"value": 20, "max": 20},
                "minecraft:damage_sensor": {"triggers": [{"deals_damage": "no"}]},
                "minecraft:physics": {"has_gravity": False, "has_collision": False},
                "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
                "minecraft:knockback_resistance": {"value": 1},
                "minecraft:fire_immune": {},
            },
        }})
    write_json(os.path.join(BP, "entities", "technician.json"), {
        "format_version": "1.21.90",
        "minecraft:entity": {
            "description": {"identifier": "tc:technician", "is_spawnable": True, "is_summonable": True},
            "components": {
                "minecraft:type_family": {"family": ["tc_technician", "mob"]},
                "minecraft:collision_box": {"width": 0.6, "height": 1.9},
                "minecraft:health": {"value": 20, "max": 20},
                "minecraft:damage_sensor": {"triggers": [{"cause": "fall", "deals_damage": "no"}]},
                "minecraft:movement": {"value": 0.5},
                "minecraft:navigation.walk": {"can_path_over_water": False, "avoid_water": True, "can_open_doors": True, "avoid_damage_blocks": True},
                "minecraft:movement.basic": {},
                "minecraft:jump.static": {},
                "minecraft:can_climb": {},
                "minecraft:physics": {},
                "minecraft:pushable": {"is_pushable": True, "is_pushable_by_piston": True},
                "minecraft:nameable": {},
                "minecraft:persistent": {},
                "minecraft:behavior.float": {"priority": 0},
                "minecraft:behavior.panic": {"priority": 1, "speed_multiplier": 0.7},
                "minecraft:behavior.look_at_player": {"priority": 6, "look_distance": 8, "probability": 0.04},
                "minecraft:behavior.random_stroll": {"priority": 7, "speed_multiplier": 0.6, "xz_dist": 8},
                "minecraft:behavior.random_look_around": {"priority": 8},
                "minecraft:interact": {"interactions": [{
                    "on_interact": {"filters": {"all_of": [{"test": "is_family", "subject": "other", "value": "player"}]}, "event": "tc:talked"},
                    "interact_text": "action.interact.tc_talk",
                }]},
            },
            "events": {"tc:talked": {}},
        }})
    write_json(os.path.join(BP, "entities", "gas_supplier.json"), {
        "format_version": "1.21.90",
        "minecraft:entity": {
            "description": {"identifier": "tc:gas_supplier", "is_spawnable": True, "is_summonable": True},
            "components": {
                "minecraft:type_family": {"family": ["tc_gas_supplier", "mob"]},
                "minecraft:collision_box": {"width": 0.6, "height": 1.9},
                "minecraft:health": {"value": 20, "max": 20},
                "minecraft:damage_sensor": {"triggers": [{"deals_damage": "no"}]},
                "minecraft:movement": {"value": 0.45},
                "minecraft:navigation.walk": {"can_path_over_water": False, "avoid_water": True, "avoid_damage_blocks": True},
                "minecraft:movement.basic": {},
                "minecraft:jump.static": {},
                "minecraft:physics": {},
                "minecraft:pushable": {"is_pushable": True, "is_pushable_by_piston": True},
                "minecraft:nameable": {},
                "minecraft:behavior.float": {"priority": 0},
                "minecraft:behavior.look_at_player": {"priority": 5, "look_distance": 10, "probability": 0.08},
                "minecraft:behavior.random_stroll": {"priority": 7, "speed_multiplier": 0.5, "xz_dist": 5},
                "minecraft:behavior.random_look_around": {"priority": 8},
                "minecraft:interact": {"interactions": [{
                    "on_interact": {"filters": {"all_of": [{"test": "is_family", "subject": "other", "value": "player"}]}, "event": "tc:talked"},
                    "interact_text": "action.interact.tc_trade",
                }]},
            },
            "events": {"tc:talked": {}},
        }})


def apply_rework():
    """1.3: the reworked models and textures (tools/vendor/rework/RP, made in Blockbench; the
    .bbmodel sources are in tools/vendor/rework/bbmodels) replace the generated ones. They keep
    the same geometry ids, bone names and texture names, so block states and animations still work."""
    import shutil
    src = os.path.join(os.path.dirname(os.path.abspath(__file__)), "vendor", "rework", "RP")
    n = 0
    for root, _, files in os.walk(src):
        for fn in files:
            rel = os.path.relpath(os.path.join(root, fn), src)
            dst = os.path.join(RP, rel)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copy(os.path.join(root, fn), dst)
            n += 1
    print(f"reworked models applied ({n} files)")


import assets_release as R
import assets_beta as R_BETA  # noqa: E402  (needs the helpers above)
import assets_tycoon as R_TY  # noqa: E402
import assets_v12 as R_V12  # noqa: E402
import assets_v13 as R_V13  # noqa: E402

if __name__ == "__main__":
    build_rp()
    build_sounds()
    build_bp_blocks()
    build_bp_items()
    build_bp_recipes()
    import import_amp
    import_amp.build(RP)
    apply_rework()
    print("assets built")
