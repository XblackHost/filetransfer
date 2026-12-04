# Author: HumanlyInfinite
"""Release 1.0 "Connected World" models: higher tower tiers, fiber optics,
data-centre cooling and the desktop PC. Imported by build_assets.py."""
from __future__ import annotations

import math

from pixlib import CLEAR, Canvas, Model, mix, rgb, shade

import build_assets as B
from build_assets import (COPPER, COPPER_L, CONCRETE, DARK, DARKER, GALV, GALV_D, LED_A, LED_G, LED_OFF, RED,
                          RUBBER, STEEL, STEEL_D, STEEL_L, YELLOW, add_lamps, solid, steel_panel, vents)

ALL = ("north", "south", "east", "west", "up", "down")
SIDE4 = ("north", "south", "east", "west")

AVIATION_RED = rgb("c8322a")
AVIATION_WHITE = rgb("ecebe6")
PRISM = rgb("3b4a63")
PRISM_ACCENT = rgb("8a5cf0")
SPIRE = rgb("eef1f4")
SPIRE_ACCENT = rgb("2fd5e6")
FIBER = rgb("e8c21e")
FIBER_D = rgb("a8870f")
BEIGE = rgb("d8d0b8")
BEIGE_D = rgb("a99f86")

TIER_COLORS = {2: rgb("2f7fd6"), 3: PRISM_ACCENT, 4: SPIRE_ACCENT}


def faces(painter, which=ALL):
    return {f: painter for f in which}


def roman(c: Canvas, x, y, n, col):
    """Tiny roman numeral (I..IV) badge drawn with 1px strokes."""
    glyphs = {1: "I", 2: "II", 3: "III", 4: "IV"}[n]
    cx = x
    for ch in glyphs:
        if ch == "I":
            c.vline(cx, y, 3, col)
            cx += 2
        else:  # V
            c.px(cx, y, col); c.px(cx, y + 1, col); c.px(cx + 1, y + 2, col); c.px(cx + 2, y + 1, col); c.px(cx + 2, y, col)
            cx += 4


# ---------------------------------------------------------------------------
# Tower bases (shared plinth + tier specific cabinet)
# ---------------------------------------------------------------------------

def plinth(m: Model, tier: int, cab_color, port_color):
    band = TIER_COLORS[tier]

    def side(c: Canvas, face):
        c.noise(CONCRETE, 0.06)
        c.bevel(0, 0, c.w, c.h, shade(CONCRETE, 0.15), shade(CONCRETE, -0.3))
        if face == "north":
            c.rect(4, 0, 8, 3, band)
            roman(c, 6, 0, tier, YELLOW)

    def top(c: Canvas, face):
        c.noise(CONCRETE, 0.06)
        for (x, y) in ((2, 2), (12, 2), (2, 12), (12, 12)):
            c.rivet(x, y, STEEL_L)
        c.hline(0, 15, 16, shade(band, -0.2))

    m.add((0, 0, 0), (16, 3, 16), {"north": side, "south": side, "east": side, "west": side, "up": top, "down": solid(CONCRETE)})

    def cabinet(c: Canvas, face):
        c.noise(cab_color, 0.03)
        c.bevel(0, 0, c.w, c.h, shade(cab_color, 0.2), shade(cab_color, -0.35))
        if face == "north":
            c.vline(c.w // 2, 1, c.h - 2, shade(cab_color, -0.3))  # door seam
            c.px(c.w // 2 + 1, c.h // 2, STEEL_L)  # handle
            c.px(1, 1, LED_G)
        if face == "south":
            c.rect(1, c.h - 3, 2, 2, port_color)
            c.rect(c.w - 3, c.h - 3, 2, 2, RUBBER)
    return cabinet


def model_relay_base() -> Model:
    """Tier II Relay (3G): red/white lattice legs over a concrete plinth with a radio cabinet."""
    m = Model("geometry.tc_relay_base")
    cab = plinth(m, 2, rgb("d7dbe0"), COPPER)
    striped_legs(m, 3, 13)
    lattice_braces(m, 3, 13, AVIATION_RED)
    m.add((5, 3, 5), (6, 6, 5), faces(cab, ("north", "south", "east", "west", "up")))
    add_lamps(m, 9, 7, 4, 1.5, 1.5, 1.5)
    return m


def model_prism_base() -> Model:
    """Tier III Prism (4G): dark triangular lattice, heavy-duty equipment shelter."""
    m = Model("geometry.tc_prism_base")
    cab = plinth(m, 3, rgb("4a556b"), FIBER)
    prism_legs(m, 3, 13)
    m.add((4.5, 3, 4.5), (7, 7, 6), faces(cab, ("north", "south", "east", "west", "up")))

    def vent(c: Canvas, face):
        c.noise(rgb("5b6680"), 0.03)
        for y in range(1, c.h - 1, 2):
            c.hline(1, y, c.w - 2, DARKER)
    m.add((5.5, 10, 6), (5, 1, 3), faces(vent, ("north", "south", "east", "west", "up")))
    add_lamps(m, 9.5, 8, 4, 1.5, 1.5, 1.5)
    return m


def model_spire_base() -> Model:
    """Tier IV Spire (5G): sleek white monopole foot with a fiber cabinet and cyan trim."""
    m = Model("geometry.tc_spire_base")
    cab = plinth(m, 4, SPIRE, FIBER)
    m.add((4, 3, 4), (8, 8, 7), faces(cab, ("north", "south", "east", "west", "up")))

    def trim(c: Canvas, face):
        c.noise(SPIRE, 0.02)
        c.hline(0, c.h // 2, c.w, SPIRE_ACCENT)
    monopole(m, 11, 16)
    m.add((4, 9, 3.9), (8, 1, 0.2), {"north": trim})
    add_lamps(m, 9.5, 9.5, 3, 1.5, 1.5, 1.5)
    return m


# ---------------------------------------------------------------------------
# Tower structure helpers
# ---------------------------------------------------------------------------

def striped(c: Canvas, face, a=AVIATION_RED, b=AVIATION_WHITE, period=4):
    for y in range(c.h):
        col = a if (y // period) % 2 == 0 else b
        for x in range(c.w):
            c.px(x, y, shade(col, ((x * 3 + y * 5) % 7 - 3) * 0.01))


def striped_legs(m: Model, y, h):
    for (x, z) in ((3, 3), (11, 3), (3, 11), (11, 11)):
        m.add((x, y, z), (2, h, 2), faces(striped))


def lattice_braces(m: Model, y, h, color):
    p = B.brace(color, shade(color, -0.35))
    m.add((5, y, 4), (6, h, 0), {"north": p, "south": p})
    m.add((5, y, 12), (6, h, 0), {"north": p, "south": p})
    m.add((4, y, 5), (0, h, 6), {"east": p, "west": p})
    m.add((12, y, 5), (0, h, 6), {"east": p, "west": p})


def prism_legs(m: Model, y, h):
    """Three legs (two front, one rear) joined by bracing: a triangular lattice."""
    leg = faces(solid(PRISM, 0.05, -0.25))
    for (x, z) in ((3, 4), (11, 4), (7, 12)):
        m.add((x, y, z), (2, h, 2), dict(leg))
    p = B.brace(shade(PRISM, 0.35), shade(PRISM, -0.2))
    m.add((5, y, 5), (6, h, 0), {"north": p, "south": p})
    # rear braces sit on the diagonals, rotated in 22.5 degree steps
    m.add((4.2, y, 6.6), (0, h, 6), {"east": p, "west": p}, rotation=(0, 22.5, 0), pivot=(4.2, y, 6.6))
    m.add((11.8, y, 6.6), (0, h, 6), {"east": p, "west": p}, rotation=(0, -22.5, 0), pivot=(11.8, y, 6.6))


def monopole(m: Model, y, h, bands=True):
    def pole(c: Canvas, face):
        c.noise(SPIRE, 0.025)
        c.vline(0, 0, c.h, shade(SPIRE, 0.1))
        c.vline(c.w - 1, 0, c.h, shade(SPIRE, -0.18))
        if bands:
            for yy in range(0, c.h, 8):
                c.hline(0, yy, c.w, shade(SPIRE, -0.12))
    m.add((6, y, 6), (4, h - y, 4), faces(pole, SIDE4))


# ---------------------------------------------------------------------------
# Segments
# ---------------------------------------------------------------------------

def model_relay_segment() -> Model:
    m = Model("geometry.tc_relay_segment")
    striped_legs(m, 0, 16)
    lattice_braces(m, 0, 16, AVIATION_RED)

    def rung(c: Canvas, face):
        c.noise(STEEL_D, 0.05)
    for y in (2, 6, 10, 14):
        m.add((6, y, 12.5), (4, 0.5, 0.5), faces(rung, ("north", "south", "up", "down")))
    # feeder cables running up the inside
    m.add((7.5, 0, 7.5), (1, 16, 1), faces(solid(RUBBER, 0.05, 0), SIDE4))
    return m


def model_prism_segment() -> Model:
    m = Model("geometry.tc_prism_segment")
    prism_legs(m, 0, 16)
    m.add((7.5, 0, 8), (1, 16, 1), faces(solid(FIBER, 0.04, 0), SIDE4))
    return m


def model_spire_segment() -> Model:
    m = Model("geometry.tc_spire_segment")
    monopole(m, 0, 16)

    def step(c: Canvas, face):
        c.noise(STEEL_L, 0.04)
    for y in (1, 5, 9, 13):  # climbing pegs
        m.add((5, y, 7.5), (1, 0.5, 1), faces(step, ALL))
        m.add((10, y + 2, 7.5), (1, 0.5, 1), faces(step, ALL))
    return m


# ---------------------------------------------------------------------------
# Antennas (online variants light up)
# ---------------------------------------------------------------------------

def sector_panel(c: Canvas, face):
    c.noise(rgb("eceae4"), 0.03)
    c.frame(0, 0, c.w, c.h, rgb("a9a59a"))
    if c.h > 4:
        c.hline(1, 1, c.w - 2, rgb("d4d1c8"))


def beacon(online, on=rgb("ff3127"), off=rgb("5a1714")):
    def paint(c: Canvas, face):
        base = on if online else off
        c.noise(base, 0.05)
        if online:
            c.px(0, 0, mix(base, rgb("ffffff"), 0.7))
    return paint


def model_relay_antenna(online: bool) -> Model:
    """Platform with three sector panels, a microwave dish and an aviation beacon."""
    m = Model("geometry.tc_relay_antenna")
    striped_legs(m, 0, 5)
    lattice_braces(m, 0, 5, AVIATION_RED)

    def grate(c: Canvas, face):
        c.fill(CLEAR)
        for y in range(c.h):
            for x in range(c.w):
                if x in (0, c.w - 1) or y in (0, c.h - 1) or (x % 2 == 0 and y % 2 == 0):
                    c.px(x, y, GALV_D if (x + y) % 3 else GALV)
    m.add((1, 5, 1), (14, 1, 14), {"up": grate, "down": grate, **faces(solid(GALV_D, 0.03, 0), SIDE4)})
    m.add((7, 6, 7), (2, 9, 2), faces(striped, SIDE4))
    for o, s in (((6, 7, 2), (4, 6, 1)), ((2, 7, 6), (1, 6, 4)), ((13, 7, 6), (1, 6, 4))):
        m.add(o, s, faces(sector_panel))

    def dish(c: Canvas, face):
        c.fill(CLEAR)
        r = c.w / 2
        c.circle(r, r, r - 0.2, rgb("d9dcde"))
        c.circle(r, r, r - 1.4, rgb("c3c7ca"))
        c.px(int(r), int(r), DARK)
    m.add((5, 8, 12.5), (6, 6, 0.5), {"south": dish, "north": solid(GALV_D, 0.02, 0)})
    m.add((7.5, 10.5, 11.5), (1, 1, 1), faces(solid(GALV_D, 0.02, 0)))
    m.add((6.75, 15, 6.75), (2.5, 1, 2.5), faces(beacon(online), ("north", "south", "east", "west", "up")))
    return m


def model_prism_antenna(online: bool) -> Model:
    """Three tall 4G panels arranged as a prism around a central mast, purple status ring."""
    m = Model("geometry.tc_prism_antenna")
    prism_legs(m, 0, 4)
    m.add((7, 0, 7), (2, 16, 2), faces(solid(PRISM, 0.05, -0.2), SIDE4))

    def panel(c: Canvas, face):
        c.noise(rgb("f1f0ec"), 0.025)
        c.frame(0, 0, c.w, c.h, rgb("b6b3aa"))
        if face in ("north", "south", "east", "west") and c.h > 6:
            for y in range(2, c.h - 2, 3):
                c.hline(1, y, c.w - 2, rgb("dedcd5"))
    m.add((5.5, 5, 3.5), (5, 10, 1), faces(panel))
    m.add((3.4, 5, 8.5), (1, 10, 5), faces(panel), rotation=(0, 22.5, 0), pivot=(3.9, 5, 11))
    m.add((11.6, 5, 8.5), (1, 10, 5), faces(panel), rotation=(0, -22.5, 0), pivot=(12.1, 5, 11))
    ring = PRISM_ACCENT if online else shade(PRISM_ACCENT, -0.6)
    m.add((6, 12, 6), (4, 1, 4), faces(beacon(online, ring, ring), ALL))
    m.add((7.25, 15, 7.25), (1.5, 1, 1.5), faces(beacon(online), ("north", "south", "east", "west", "up")))
    return m


def model_spire_antenna(online: bool) -> Model:
    """5G small-cell canisters on a white needle with a glowing cyan ring."""
    m = Model("geometry.tc_spire_antenna")
    monopole(m, 0, 6)

    def canister(c: Canvas, face):
        c.noise(rgb("f6f7f8"), 0.02)
        c.hline(0, 0, c.w, rgb("cfd5da"))
        c.hline(0, c.h - 1, c.w, rgb("cfd5da"))
    for (x, z) in ((4.5, 6.5), (9.5, 6.5), (7, 4), (7, 9)):
        m.add((x, 6, z), (2, 5, 3) if z in (6.5,) else (2, 5, 3), faces(canister))
    glow = SPIRE_ACCENT if online else shade(SPIRE_ACCENT, -0.65)
    m.add((5, 11, 5), (6, 1, 6), faces(beacon(online, glow, glow), ALL))
    m.add((7.25, 12, 7.25), (1.5, 4, 1.5), faces(solid(SPIRE, 0.02, -0.1), SIDE4))
    m.add((7, 15, 7), (2, 1, 2), faces(beacon(online), ("north", "south", "east", "west", "up")))
    return m


# ---------------------------------------------------------------------------
# Fiber equipment
# ---------------------------------------------------------------------------

def model_olt() -> Model:
    """Optical Line Terminal: 2U chassis with a row of yellow fiber ports."""
    m = Model("geometry.tc_olt")
    case = rgb("2c3038")

    def front(c: Canvas, face):
        c.noise(case, 0.04)
        c.bevel(0, 0, c.w, c.h, shade(case, 0.25), shade(case, -0.4))
        for i in range(6):
            x = 1 + i * 2
            c.px(x, 2, FIBER)
            c.px(x, 3, FIBER_D)
            c.px(x, 1, LED_G if i % 3 else LED_A)
        c.text(1, c.h - 2, "", case)

    def top(c: Canvas, face):
        c.noise(case, 0.04)
        for x in range(2, c.w - 2, 2):
            c.vline(x, 2, c.h - 4, DARKER)
    m.add((1, 0, 3), (14, 6, 10), {"north": front, "south": vents(case), "east": solid(case, 0.04, -0.3),
                                   "west": solid(case, 0.04, -0.3), "up": top, "down": solid(DARKER)})
    # patch cables looping out of the ports
    m.add((2, 2, 1.5), (12, 0.6, 1.5), faces(solid(FIBER, 0.04, 0), ("north", "up", "down", "east", "west")))
    add_lamps(m, 12, 4, 2, 2, 1, 1)
    return m


def model_ont() -> Model:
    """Optical Network Terminal: white wall box with PON/LOS/LAN lights."""
    m = Model("geometry.tc_ont")
    shell = rgb("f2f1ec")

    def front(c: Canvas, face):
        c.noise(shell, 0.025)
        c.bevel(0, 0, c.w, c.h, shade(shell, 0.05), shade(shell, -0.2))
        c.rect(2, 2, c.w - 4, 1, SPIRE_ACCENT)
        for i, col in enumerate((LED_G, LED_OFF, LED_G)):
            c.px(2 + i * 2, 4, col)

    def bottom(c: Canvas, face):
        c.noise(shell, 0.025)
        c.rect(2, 1, 2, 1, FIBER)
        c.rect(c.w - 4, 1, 2, 1, rgb("2f6fd1"))
    m.add((4, 0, 6), (8, 9, 4), {"north": front, "south": solid(shell, 0.02, -0.15), "east": solid(shell, 0.02, -0.15),
                                 "west": solid(shell, 0.02, -0.15), "up": solid(shell, 0.02, -0.1), "down": bottom})
    add_lamps(m, 9, 6.5, 5, 1.5, 1.5, 1)
    return m


def model_chiller() -> Model:
    """Data-centre chiller: big top fan, cold (blue) and warm (red) pipes, gauge."""
    m = Model("geometry.tc_chiller")
    body = rgb("8d969f")

    def side(c: Canvas, face):
        vents(body)(c, face)
        if face == "north":
            c.rect(2, 2, 4, 4, DARKER)
            c.circle(4, 4, 1.6, rgb("e9e9e2"))
            c.px(4, 3, RED)
            c.rect(c.w - 6, 2, 4, 2, rgb("10151a"))
            c.px(c.w - 5, 2, SPIRE_ACCENT)

    def top(c: Canvas, face):
        c.noise(body, 0.04)
        cx, cy = c.w / 2, c.h / 2
        c.circle(cx, cy, 6, rgb("15181c"))
        for a in range(6):
            ang = a * math.pi / 3 + 0.3
            for r in range(1, 6):
                c.px(int(cx + math.cos(ang) * r), int(cy + math.sin(ang) * r), STEEL_L)
        c.circle(cx, cy, 6.5, STEEL_D, filled=False)
        c.circle(cx, cy, 1, STEEL_L)
    m.add((1, 0, 1), (14, 13, 14), {"north": side, "south": side, "east": side, "west": side, "up": solid(body),
                                    "down": solid(DARKER)})
    m.add((2, 13, 2), (12, 1, 12), {**faces(solid(STEEL_D, 0.03, -0.2), SIDE4), "up": top})
    cold, warm = rgb("3a7fd8"), rgb("d1503e")
    m.add((0, 2, 4), (1, 9, 2), faces(solid(cold, 0.05, -0.2)))
    m.add((0, 2, 10), (1, 9, 2), faces(solid(warm, 0.05, -0.2)))
    m.add((15, 2, 7), (1, 9, 2), faces(solid(cold, 0.05, -0.2)))
    add_lamps(m, 11, 9, 0.5, 2, 2, 1)
    return m


def model_desktop_pc() -> Model:
    """Beige CRT computer: monitor with curved-glass screen, tower case and keyboard.
    The screen has three bones keyed to tc:lamp: off (no power), NO CARRIER, online."""
    m = Model("geometry.tc_desktop_pc")

    def case(c: Canvas, face):
        c.noise(BEIGE, 0.03)
        c.bevel(0, 0, c.w, c.h, shade(BEIGE, 0.12), shade(BEIGE, -0.25))

    def tower_front(c: Canvas, face):
        case(c, face)
        c.rect(1, 2, c.w - 2, 2, BEIGE_D)  # floppy bay
        c.hline(2, 3, c.w - 4, DARKER)
        c.rect(1, 6, c.w - 2, 2, BEIGE_D)  # cd bay
        c.px(1, c.h - 3, LED_G)
        c.rect(c.w - 3, c.h - 4, 2, 2, shade(BEIGE, -0.35))  # power button

    def monitor_back(c: Canvas, face):
        c.noise(BEIGE, 0.03)
        for y in range(2, c.h - 2, 2):
            c.hline(2, y, c.w - 4, BEIGE_D)

    def bezel(c: Canvas, face):
        case(c, face)
        if face == "north":
            c.text(1, c.h - 1, "", BEIGE)
            c.px(c.w - 2, c.h - 2, LED_G)

    # tower (east side), monitor (centre-west), keyboard (front)
    m.add((11, 0, 4), (4, 10, 9), {"north": tower_front, "south": case, "east": case, "west": case, "up": case, "down": case})
    m.add((2, 0, 6), (8, 1, 6), faces(case))  # monitor foot
    m.add((1.5, 1, 5), (9, 9, 7), {"north": bezel, "south": monitor_back, "east": case, "west": case, "up": monitor_back, "down": case})
    m.add((3, 2, 12), (5, 6, 2), faces(monitor_back, ("south", "east", "west", "up", "down")))  # CRT tube bulge

    def keyboard(c: Canvas, face):
        c.noise(BEIGE, 0.03)
        if face == "up":
            for y in range(1, c.h - 1):
                for x in range(1, c.w - 1):
                    if (x + y) % 2 == 0 or y == c.h - 2:
                        c.px(x, y, shade(BEIGE, -0.18))
    m.add((2, 0, 1), (9, 1, 3), faces(keyboard))

    def screen(kind):
        def paint(c: Canvas, face):
            if kind == "off":
                c.noise(rgb("1d2420"), 0.04)
                c.px(1, 1, rgb("3a4a40"))
                return
            bg = rgb("0b2412")
            ink = rgb("47ff7a") if kind == "on" else rgb("ffb52e")
            c.fill(bg)
            for y in range(0, c.h, 2):
                c.hline(0, y, c.w, shade(bg, 0.12))
            if kind == "on":
                c.hline(1, 1, 4, ink); c.hline(1, 3, 6, shade(ink, -0.3)); c.hline(1, 5, 5, shade(ink, -0.3))
                c.px(6, 5, ink)
            else:
                c.hline(1, 2, 5, ink); c.px(1, 4, ink)
        return paint
    for kind, bone in (("off", "screen_off"), ("nocarrier", "screen_wait"), ("on", "screen_on")):
        m.add((2.5, 2.5, 4.9), (7, 6, 0.1), {"north": screen(kind)}, bone=bone)
    return m


SCREEN_BONES = {
    "screen_off": "q.block_state('tc:lamp') == 0",
    "screen_wait": "q.block_state('tc:lamp') == 1",
    "screen_on": "q.block_state('tc:lamp') == 2",
}


# ---------------------------------------------------------------------------
# Item icons
# ---------------------------------------------------------------------------

def ic_repair_kit(c: Canvas):
    c.rect(2, 5, 12, 9, rgb("c8322a"))
    c.frame(2, 5, 12, 9, rgb("7f1f1a"))
    c.rect(6, 3, 4, 2, DARK)
    c.rect(7, 7, 2, 5, rgb("f2f1ec"))
    c.rect(5, 8, 6, 2, rgb("f2f1ec"))


def ic_fiber_spool(c: Canvas):
    c.circle(8, 8, 6.5, rgb("8a6a3c"))
    c.circle(8, 8, 5.2, FIBER)
    for r in (4.4, 3.4):
        c.circle(8, 8, r, FIBER_D, filled=False)
    c.circle(8, 8, 2, rgb("8a6a3c"))
    c.px(8, 8, DARK)


def ic_drone_part(c: Canvas):
    c.rect(5, 6, 6, 4, DARK)
    for (x, y) in ((1, 3), (11, 3), (1, 11), (11, 11)):
        c.rect(x, y, 4, 2, STEEL_L)
    c.line(4, 5, 6, 7, STEEL)
    c.line(11, 5, 9, 7, STEEL)
    c.line(4, 11, 6, 9, STEEL)
    c.line(11, 11, 9, 9, STEEL)
    c.px(8, 8, LED_G)


# ---------------------------------------------------------------------------
# Entities: delivery drone and field technician (per-face UV, entity space)
# ---------------------------------------------------------------------------

def model_drone() -> Model:
    m = Model("geometry.tc_delivery_drone", ppu=2, block_space=False)
    m.bone("root", parent=None)
    m.bones["root"]["parent"] = None
    m.bone("body", parent="root", pivot=(0, 6, 0))
    shell = rgb("e9ecef")

    def top(c: Canvas, face):
        c.noise(shell, 0.03)
        c.frame(0, 0, c.w, c.h, rgb("b8bec4"))
        c.rect(c.w // 2 - 2, c.h // 2 - 2, 4, 4, DARK)
        c.px(c.w // 2, c.h // 2, LED_G)

    def side(c: Canvas, face):
        c.noise(shell, 0.03)
        c.hline(0, c.h - 1, c.w, rgb("b8bec4"))
        if face == "north":
            c.rect(c.w // 2 - 1, 1, 2, 2, rgb("1b1e22"))  # camera
    m.add((-3, 5, -3), (6, 2, 6), {"up": top, "down": solid(rgb("9aa1a8")), "north": side, "south": side, "east": side, "west": side}, bone="body")
    arm = faces(solid(DARK, 0.04, 0))
    # two crossed arms reaching the four rotors on the diagonals
    m.add((-7, 5.5, -0.5), (14, 1, 1), dict(arm), bone="body", rotation=(0, 45, 0), pivot=(0, 6, 0))
    m.add((-7, 5.5, -0.5), (14, 1, 1), dict(arm), bone="body", rotation=(0, -45, 0), pivot=(0, 6, 0))
    for i, (x, z) in enumerate(((-5, -5), (5, -5), (-5, 5), (5, 5))):
        name = f"rotor{i}"
        m.bone(name, parent="body", pivot=(x, 7, z))
        m.add((x - 0.75, 6, z - 0.75), (1.5, 1, 1.5), faces(solid(STEEL_D, 0.04, 0)), bone=name)

        def blade(c: Canvas, face):
            c.fill(CLEAR)
            c.hline(0, c.h // 2, c.w, (40, 44, 50, 230))
            c.vline(c.w // 2, 0, c.h, (40, 44, 50, 230))
            c.circle(c.w / 2, c.h / 2, c.w / 2 - 0.3, (160, 170, 180, 90), filled=False)
        m.add((x - 3, 7.1, z - 3), (6, 0, 6), {"up": blade, "down": blade}, bone=name)
    m.bone("package", parent="body", pivot=(0, 5, 0))

    def box_side(c: Canvas, face):
        c.noise(rgb("b98a52"), 0.05)
        c.vline(c.w // 2, 0, c.h, rgb("d9c08a"))
        c.frame(0, 0, c.w, c.h, rgb("8a6236"))

    def box_top(c: Canvas, face):
        box_side(c, face)
        c.hline(0, c.h // 2, c.w, rgb("d9c08a"))
    m.add((-2, 1, -2), (4, 3, 4), {"north": box_side, "south": box_side, "east": box_side, "west": box_side, "up": box_top, "down": box_top}, bone="package")
    m.add((-0.25, 4, -0.25), (0.5, 1, 0.5), faces(solid(DARK, 0.02, 0), SIDE4), bone="package")
    return m


def model_technician(gas: bool = False) -> Model:
    """Humanoid technician: hard hat, hi-vis vest, work trousers, tool belt.
    With gas=True it becomes the Gas Supplier: red overalls, green cap, fuel can on the back."""
    m = Model("geometry.tc_gas_supplier" if gas else "geometry.tc_technician", ppu=1, block_space=False)
    m.bone("root", parent=None)
    m.bones["root"]["parent"] = None
    m.bone("body", parent="root", pivot=(0, 24, 0))
    m.bone("head", parent="body", pivot=(0, 24, 0))
    m.bone("leftArm", parent="body", pivot=(5, 22, 0))
    m.bone("rightArm", parent="body", pivot=(-5, 22, 0))
    m.bone("leftLeg", parent="root", pivot=(1.9, 12, 0))
    m.bone("rightLeg", parent="root", pivot=(-1.9, 12, 0))
    skin, skin_d = rgb("c99a72"), rgb("a8794f")
    vest, stripe = rgb("ff8a1e"), rgb("e8f0f2")
    shirt = rgb("3a5f9e")
    trousers = rgb("2d3a4f")
    hat = rgb("f2c21a")
    if gas:
        vest, stripe = rgb("c8302a"), rgb("f2c21a")
        shirt = rgb("e9e2d0")
        trousers = rgb("8a2420")
        hat = rgb("2f8a3e")

    def face_front(c: Canvas, face):
        c.noise(skin, 0.03)
        c.rect(1, 3, 2, 1, rgb("ffffff")); c.px(2, 3, rgb("2a3a5a"))
        c.rect(5, 3, 2, 1, rgb("ffffff")); c.px(5, 3, rgb("2a3a5a"))
        c.hline(1, 2, 2, rgb("5a3a22")); c.hline(5, 2, 2, rgb("5a3a22"))
        c.rect(3, 4, 2, 2, skin_d)
        c.hline(2, 6, 4, rgb("7a4a32"))
        c.rect(0, 0, 8, 1, rgb("5a3a22"))

    def head_side(c: Canvas, face):
        c.noise(skin, 0.03)
        c.rect(0, 0, c.w, 2, rgb("5a3a22"))
        if face in ("east", "west"):
            c.rect(3, 3, 2, 2, skin_d)  # ear

    def hair(c: Canvas, face):
        c.noise(rgb("5a3a22"), 0.05)
    m.add((-4, 24, -4), (8, 8, 8), {"north": face_front, "south": hair, "east": head_side, "west": head_side, "up": hair, "down": solid(skin)}, bone="head")

    def hat_side(c: Canvas, face):
        c.noise(hat, 0.03)
        c.hline(0, c.h - 1, c.w, shade(hat, -0.25))
        if face == "north":
            c.rect(c.w // 2 - 1, 1, 2, 2, rgb("f2c21a") if gas else rgb("1d3f86"))  # company badge
    m.add((-4.5, 30, -4.5), (9, 3, 9), {"north": hat_side, "south": hat_side, "east": hat_side, "west": hat_side, "up": solid(hat, 0.03, -0.15)}, bone="head")
    m.add((-4.5, 30, -6.5), (9, 1, 2), faces(solid(hat, 0.03, -0.2), ("north", "east", "west", "up", "down")), bone="head")

    def torso(c: Canvas, face):
        c.noise(shirt, 0.04)
        # hi-vis vest over the shirt
        c.rect(0, 0, c.w, c.h - 3, vest)
        if face == "north":
            c.rect(3, 0, 2, c.h - 3, shirt)  # open front
        c.hline(0, 5, c.w, stripe)
        c.hline(0, 8, c.w, stripe)
        c.rect(0, c.h - 3, c.w, 2, rgb("3b2a1a"))  # tool belt
        if face == "north":
            c.px(1, c.h - 3, rgb("c9ced5")); c.px(6, c.h - 3, YELLOW)
        c.hline(0, c.h - 1, c.w, trousers)
    m.add((-4, 12, -2), (8, 12, 4), {"north": torso, "south": torso, "east": torso, "west": torso, "up": solid(vest), "down": solid(trousers)}, bone="body")
    # tool pouch on the belt (right hip)
    m.add((-5, 12.5, -1), (1, 2, 2), faces(solid(rgb("4a3420"), 0.05, -0.2)), bone="body")

    def arm(c: Canvas, face):
        c.noise(shirt, 0.04)
        c.rect(0, 0, c.w, 4, vest if face != "down" else shirt)
        c.rect(0, c.h - 3, c.w, 3, skin)
        c.hline(0, c.h - 4, c.w, rgb("2b2b2b"))  # glove cuff
    m.add((4, 12, -2), (4, 12, 4), {f: arm for f in ("north", "south", "east", "west")} | {"up": solid(vest), "down": solid(skin)}, bone="leftArm")
    m.add((-8, 12, -2), (4, 12, 4), {f: arm for f in ("north", "south", "east", "west")} | {"up": solid(vest), "down": solid(skin)}, bone="rightArm")
    if gas:
        # red fuel can on the back with a yellow spout, and a nozzle in the right hand
        can = rgb("d23a2a")

        def can_side(c: Canvas, face):
            c.noise(can, 0.04)
            c.frame(0, 0, c.w, c.h, shade(can, -0.3))
            if face == "south":
                c.line(1, 1, c.w - 2, c.h - 2, shade(can, 0.25))
                c.line(c.w - 2, 1, 1, c.h - 2, shade(can, 0.25))
        m.add((-3, 14, 2), (6, 8, 3), {f: can_side for f in ("north", "south", "east", "west")} | {"up": solid(can, 0.03, -0.1), "down": solid(can, 0.03, -0.3)}, bone="body")
        m.add((1, 22, 3), (1.5, 2, 1.5), faces(solid(YELLOW, 0.02, 0)), bone="body")
        m.add((-2.5, 22, 3), (2.5, 1, 1), faces(solid(rgb("2b2b2b"), 0.02, 0)), bone="body")
        m.add((-7, 9, -3), (1, 4, 1), faces(solid(rgb("2b2b2b"), 0.03, 0)), bone="rightArm")
        m.add((-7, 8, -5), (1, 1, 3), faces(solid(STEEL_L, 0.03, 0)), bone="rightArm")
    else:
        # wrench in the right hand
        m.add((-7, 9, -3), (1, 4, 1), faces(solid(STEEL_L, 0.03, 0)), bone="rightArm")
        m.add((-7.5, 8, -3.5), (2, 1, 2), faces(solid(STEEL, 0.03, 0)), bone="rightArm")

    def leg(c: Canvas, face):
        c.noise(trousers, 0.04)
        c.rect(0, c.h - 2, c.w, 2, rgb("2a2018"))  # boots
        if face == "north":
            c.hline(0, 5, c.w, stripe)
    m.add((-0.1, 0, -2), (4, 12, 4), {f: leg for f in ("north", "south", "east", "west")} | {"up": solid(trousers), "down": solid(rgb("2a2018"))}, bone="leftLeg")
    m.add((-3.9, 0, -2), (4, 12, 4), {f: leg for f in ("north", "south", "east", "west")} | {"up": solid(trousers), "down": solid(rgb("2a2018"))}, bone="rightLeg")
    return m


# ---------------------------------------------------------------------------
# Desktop PC browser UI ("Craftnet Navigator" on a beige CRT), drawn at 2x
# Layout (UI units) is shared with the JSON written by pc_ui_json().
# ---------------------------------------------------------------------------
from PIL import Image  # noqa: E402

PC_S = 2
PC_W, PC_H = 280, 200
PC_GLASS = (12, 10, 256, 164)
PC_TITLE = (16, 14, 248, 11)
PC_TOOL = (16, 25, 248, 14)
PC_BACK = (18, 27, 30, 10)
PC_HOME = (50, 27, 30, 10)
PC_ADDR = (84, 27, 178, 10)
PC_PAGE = (16, 40, 248, 119)
PC_STATUS = (16, 160, 248, 10)
WIN_GREY = rgb("c3c3bd")
NAVY = rgb("1f3f8f")


def _rr(c, x, y, w, h, r, col):
    B.rounded_rect(c, x, y, w, h, r, col, s=PC_S)


def _bevel(c, x, y, w, h, raised=True):
    X, Y, W, H = x * PC_S, y * PC_S, w * PC_S, h * PC_S
    hi, lo = (rgb("ffffff"), rgb("6d6d68")) if raised else (rgb("6d6d68"), rgb("ffffff"))
    c.hline(X, Y, W, hi)
    c.vline(X, Y, H, hi)
    c.hline(X, Y + H - 1, W, lo)
    c.vline(X + W - 1, Y, H, lo)


def pc_frame() -> Image.Image:
    img = Image.new("RGBA", (PC_W * PC_S, PC_H * PC_S), CLEAR)
    c = Canvas(img, 0, 0, img.width, img.height, seed=21)

    def plastic(i, j, W, H):
        t = j / H
        base = shade(BEIGE, 0.1) if t < 0.04 else shade(BEIGE, -0.22) if t > 0.95 else BEIGE
        n = ((i * 11 + j * 7) % 13) / 13 - 0.5
        return shade(base, n * 0.035)
    _rr(c, 0, 0, PC_W, PC_H - 6, 10, plastic)
    _rr(c, 6, 4, PC_W - 12, 172, 8, shade(BEIGE, -0.18))  # recessed bezel
    gx, gy, gw, gh = PC_GLASS
    _rr(c, gx, gy, gw, gh, 7, rgb("15181a"))  # dark glass edge
    _rr(c, gx + 2, gy + 2, gw - 4, gh - 4, 6, WIN_GREY)
    # title bar gradient
    tx, ty, tw, th = PC_TITLE
    for i in range(tw * PC_S):
        for j in range(th * PC_S):
            c.px(tx * PC_S + i, ty * PC_S + j, mix(NAVY, rgb("4f86d6"), i / (tw * PC_S)))
    # window buttons (decorative) on the title bar
    for k in range(3):
        bx = tx + tw - 9 - k * 9
        c.rect(bx * PC_S, (ty + 2) * PC_S, 7 * PC_S, 7 * PC_S, WIN_GREY)
        _bevel(c, bx, ty + 2, 7, 7)
    c.line((tx + tw - 7) * PC_S, (ty + 4) * PC_S, (tx + tw - 4) * PC_S, (ty + 7) * PC_S, DARKER)
    c.line((tx + tw - 4) * PC_S, (ty + 4) * PC_S, (tx + tw - 7) * PC_S, (ty + 7) * PC_S, DARKER)
    # globe logo
    c.circle((tx + 5) * PC_S, (ty + 5.5) * PC_S, 3.5 * PC_S, rgb("3fae4b"))
    c.circle((tx + 5) * PC_S, (ty + 5.5) * PC_S, 3.5 * PC_S, rgb("e8f0f2"), filled=False)
    # toolbar
    _bevel(c, *PC_TOOL)
    c.rect(PC_ADDR[0] * PC_S, PC_ADDR[1] * PC_S, PC_ADDR[2] * PC_S, PC_ADDR[3] * PC_S, rgb("ffffff"))
    _bevel(c, *PC_ADDR, raised=False)
    # page
    px_, py_, pw, ph = PC_PAGE
    c.rect(px_ * PC_S, py_ * PC_S, pw * PC_S, ph * PC_S, rgb("fbfbf7"))
    _bevel(c, *PC_PAGE, raised=False)
    # status bar
    _bevel(c, *PC_STATUS, raised=False)
    # screen glare (very subtle)
    for j in range(20 * PC_S):
        for i in range(60 * PC_S - j * 2):
            x, y = (gx + 4) * PC_S + i, (gy + 4) * PC_S + j
            r, g, b, a = img.getpixel((x, y))
            img.putpixel((x, y), (min(255, r + 6), min(255, g + 6), min(255, b + 6), a))
    # brand + power button + LED on the lower bezel
    c.text(18 * PC_S, 179 * PC_S, "CRAFTSTATION 1000", shade(BEIGE, -0.45), scale=2)
    _rr(c, 238, 178, 12, 8, 2, shade(BEIGE, -0.3))
    c.rect(254 * PC_S, 181 * PC_S, 4 * PC_S, 2 * PC_S, LED_G)
    # monitor foot
    _rr(c, 110, PC_H - 8, 60, 8, 2, shade(BEIGE, -0.25))
    return img


def pc_button(kind, w=30, h=10) -> Image.Image:
    img = Image.new("RGBA", (w * PC_S, h * PC_S), CLEAR)
    c = Canvas(img, 0, 0, img.width, img.height)
    col = {"idle": WIN_GREY, "hover": shade(WIN_GREY, 0.12), "pressed": shade(WIN_GREY, -0.08)}[kind]
    c.rect(0, 0, img.width, img.height, col)
    hi, lo = (rgb("ffffff"), rgb("55554f")) if kind != "pressed" else (rgb("55554f"), rgb("ffffff"))
    c.hline(0, 0, img.width, hi); c.vline(0, 0, img.height, hi)
    c.hline(0, img.height - 1, img.width, lo); c.vline(img.width - 1, 0, img.height, lo)
    c.hline(1, img.height - 2, img.width - 2, shade(lo, 0.3)); c.vline(img.width - 2, 1, img.height - 2, shade(lo, 0.3))
    return img


def pc_solid(col) -> Image.Image:
    return Image.new("RGBA", (4, 4), col)


def button_icon(size, extra=None):
    """An image showing the form button's icon (ActionFormData.button(text, iconPath))."""
    d = {"type": "image", "size": [size, size], "layer": 41, "bindings": [
        {"binding_name": "#form_button_texture", "binding_name_override": "#texture", "binding_type": "collection", "binding_collection_name": "form_buttons"},
        {"binding_name": "#form_button_texture_file_system", "binding_name_override": "#texture_file_system", "binding_type": "collection", "binding_collection_name": "form_buttons"},
        {"binding_type": "view", "source_property_name": "(not ((#texture = '') or (#texture = 'loading')))", "target_property_name": "#visible"}]}
    if extra:
        d.update(extra)
    return d


def _lbl(text_expr_marker, size, color, align="left", scale=0.7, extra=None):
    d = {
        "type": "label", "size": size, "shadow": False, "font_size": "normal", "font_scale_factor": scale,
        "color": color, "layer": 30, "text": "#text", "text_alignment": align,
        "bindings": [
            {"binding_name": "#form_button_text", "binding_type": "collection", "binding_collection_name": "form_buttons"},
            {"binding_type": "view", "source_property_name": f"(#form_button_text - '{text_expr_marker}')", "target_property_name": "#text"},
        ],
    }
    if extra:
        d.update(extra)
    return d


def pc_ui_json() -> dict:
    tl = {"anchor_from": "top_left", "anchor_to": "top_left"}
    black = [0.08, 0.08, 0.08]
    link = [0.1, 0.2, 0.75]

    def btn(idx, w, h, idle="pc_btn_idle", hover="pc_btn_hover", pressed="pc_btn_pressed"):
        return {
            "size": [w, h], "layer": 40, "collection_index": idx,
            "$pressed_button_name": "button.form_button_click",
            "default_control": "default", "hover_control": "hover", "pressed_control": "pressed",
            "controls": [
                {"default": {"type": "image", "texture": f"textures/ui/tc_pc/{idle}", "keep_ratio": False}},
                {"hover": {"type": "image", "texture": f"textures/ui/tc_pc/{hover}", "keep_ratio": False}},
                {"pressed": {"type": "image", "texture": f"textures/ui/tc_pc/{pressed}", "keep_ratio": False}},
            ],
            "bindings": [{"binding_type": "collection_details", "binding_collection_name": "form_buttons"}],
        }

    hidden_marks = "((((#form_button_text - 'tcnav:') - 'tcurl:') - 'tcsts:') = #form_button_text)"
    gap = lambda w, h: {"type": "panel", "size": [w, h]}
    return {
        "namespace": "tc_pc",
        "empty": {"type": "panel", "size": [0, 0]},
        "pc_root": {
            "type": "panel", "size": [PC_W, PC_H], "layer": 2,
            "controls": [
                {"frame": {"type": "image", "texture": "textures/ui/tc_pc/frame", "size": [PC_W, PC_H], "layer": 1, "keep_ratio": False}},
                {"title": {"type": "label", "size": [PC_TITLE[2] - 46, 8], "offset": [PC_TITLE[0] + 11, PC_TITLE[1] + 2], **tl,
                           "shadow": False, "font_size": "normal", "font_scale_factor": 0.75, "color": [1, 1, 1], "layer": 30,
                           "text": "#text",
                           "bindings": [{"binding_name": "#title_text"},
                                        {"binding_type": "view", "source_property_name": "((#title_text - 'TCP:') + ' - Craftnet Navigator')", "target_property_name": "#text"}]}},
                {"toolbar": {"type": "stack_panel", "orientation": "horizontal", "size": [PC_TOOL[2], 10], "offset": [PC_BACK[0], PC_BACK[1]], **tl,
                             "layer": 40, "collection_name": "form_buttons",
                             "controls": [
                                 {"back@common.button": btn(0, PC_BACK[2], PC_BACK[3])},
                                 {"g1": gap(PC_HOME[0] - PC_BACK[0] - PC_BACK[2], 10)},
                                 {"home@common.button": btn(1, PC_HOME[2], PC_HOME[3])},
                                 {"g2": gap(PC_ADDR[0] - PC_HOME[0] - PC_HOME[2], 10)},
                                 {"addr@common.button": btn(2, PC_ADDR[2], PC_ADDR[3], "clear", "addr_hover", "addr_hover")},
                             ]}},
                {"toolbar_labels": {"type": "stack_panel", "orientation": "horizontal", "size": [PC_TOOL[2], 8], "offset": [PC_BACK[0], PC_BACK[1] + 2], **tl,
                                    "layer": 45, "collection_name": "form_buttons",
                                    "controls": [
                                        {"p0": gap(8, 8)},
                                        {"back_lbl": _lbl("tcnav:", [PC_BACK[2] - 8, 8], black, "center", 0.7, {"collection_index": 0})},
                                        {"g1": gap(PC_HOME[0] - PC_BACK[0] - PC_BACK[2], 8)},
                                        {"p1": gap(8, 8)},
                                        {"home_lbl": _lbl("tcnav:", [PC_HOME[2] - 8, 8], black, "center", 0.7, {"collection_index": 1})},
                                        {"g2": gap(PC_ADDR[0] - PC_HOME[0] - PC_HOME[2] + 3, 8)},
                                        {"addr_lbl": _lbl("tcurl:", [PC_ADDR[2] - 6, 8], [0.15, 0.15, 0.15], "left", 0.7, {"collection_index": 2})},
                                    ]}},
                {"toolbar_icons": {"type": "stack_panel", "orientation": "horizontal", "size": [PC_TOOL[2], 8], "offset": [PC_BACK[0] + 2, PC_BACK[1] + 1], **tl,
                                   "layer": 46, "collection_name": "form_buttons",
                                   "controls": [
                                       {"back_ic": button_icon(8, {"collection_index": 0})},
                                       {"g1": gap(PC_HOME[0] - PC_BACK[0] - 8, 8)},
                                       {"home_ic": button_icon(8, {"collection_index": 1})},
                                   ]}},
                {"status": {"type": "stack_panel", "orientation": "horizontal", "size": [PC_STATUS[2] - 6, 8], "offset": [PC_STATUS[0] + 3, PC_STATUS[1] + 2], **tl,
                            "layer": 45, "collection_name": "form_buttons",
                            "controls": [{"status_lbl": _lbl("tcsts:", [PC_STATUS[2] - 6, 8], [0.2, 0.2, 0.2], "left", 0.62, {"collection_index": 3})}]}},
                {"page@tc_pc.page_view": {"offset": [PC_PAGE[0] + 2, PC_PAGE[1] + 2], **tl}},
            ],
        },
        "page_view": {
            "type": "panel", "size": [PC_PAGE[2] - 4, PC_PAGE[3] - 4], "layer": 10,
            "controls": [{"scroller@common.scrolling_panel": {
                **tl, "size": ["100%", "100%"], "$show_background": False,
                "$scrolling_content": "tc_pc.page_content",
                "$scroll_size": [4, "100% - 2px"],
                "$scroll_background_image_control": "tc_pc.empty",
                "$scroll_track_image_control": "tc_pc.scroll_track",
                "$scroll_box_mouse_image_control": "tc_pc.scroll_box",
                "$scroll_box_touch_image_control": "tc_pc.scroll_box",
                "$scrolling_pane_size": ["100% - 6px", "100%"],
                "$scrolling_pane_offset": [0, 0],
                "$scroll_bar_right_padding_size": [0, 0],
            }}],
        },
        "scroll_box": {"type": "image", "texture": "textures/ui/tc_pc/pc_btn_idle", "keep_ratio": False},
        "scroll_track": {"type": "image", "texture": "textures/ui/tc_pc/track", "keep_ratio": False},
        "page_content": {
            "type": "stack_panel", "orientation": "vertical", "size": ["100%", "100%c + 4px"],
            "controls": [
                {"body_wrap": {"type": "panel", "size": ["100%", "100%c + 4px"],
                               "controls": [{"body_label": {"type": "label", "size": ["100% - 6px", "default"], "offset": [3, 2], **tl,
                                                            "shadow": False, "font_size": "normal", "font_scale_factor": 0.75,
                                                            "color": black, "layer": 30, "text": "#form_text",
                                                            "bindings": [{"binding_name": "#form_text"}]}}],
                               "bindings": [{"binding_name": "#form_text"},
                                            {"binding_type": "view", "source_property_name": "(not (#form_text = ''))", "target_property_name": "#visible"}]}},
                {"rows_holder": {"type": "panel", "size": ["100%", "100%c"],
                                 "controls": [{"rows": {"type": "stack_panel", "size": ["100%", "100%c"], "orientation": "vertical", **tl,
                                                        "factory": {"name": "buttons", "control_name": "tc_pc.link_row"},
                                                        "collection_name": "form_buttons",
                                                        "bindings": [{"binding_name": "#form_button_length", "binding_name_override": "#collection_length"}]}}]}},
            ],
        },
        "link_label": {"type": "label", "size": ["100% - 18px", 8], "offset": [14, 0], "anchor_from": "left_middle", "anchor_to": "left_middle",
                       "shadow": False, "font_size": "normal", "font_scale_factor": 0.75, "layer": 32, "text": "#form_button_text",
                       "bindings": [{"binding_name": "#form_button_text", "binding_type": "collection", "binding_collection_name": "form_buttons"}]},
        "link_row": {
            "type": "panel", "size": ["100%", 11],
            "controls": [{"row_button@common.button": {
                "size": ["100%", 11], "$pressed_button_name": "button.form_button_click",
                "default_control": "default", "hover_control": "hover", "pressed_control": "pressed",
                "controls": [
                    {"default": {"type": "panel", "controls": [
                        {"bullet": {"type": "image", "texture": "textures/ui/tc_pc/link", "size": [2, 2], "offset": [2, 0], "anchor_from": "left_middle", "anchor_to": "left_middle", "layer": 31, "keep_ratio": False}},
                        {"lbl@tc_pc.link_label": {"color": link}},
                        {"line": {"type": "image", "texture": "textures/ui/tc_pc/link", "size": ["100% - 10px", 1], "offset": [5, -1], "anchor_from": "bottom_left", "anchor_to": "bottom_left", "alpha": 0.25, "layer": 31, "keep_ratio": False}}]}},
                    {"hover": {"type": "panel", "controls": [
                        {"bg": {"type": "image", "texture": "textures/ui/tc_pc/row_hover", "size": ["100%", "100%"], "layer": 1, "keep_ratio": False}},
                        {"lbl@tc_pc.link_label": {"color": [1, 1, 1]}}]}},
                    {"pressed": {"type": "panel", "controls": [
                        {"bg": {"type": "image", "texture": "textures/ui/tc_pc/row_pressed", "size": ["100%", "100%"], "layer": 1, "keep_ratio": False}},
                        {"lbl@tc_pc.link_label": {"color": [1, 1, 0.8]}}]}},
                ],
                "bindings": [{"binding_type": "collection_details", "binding_collection_name": "form_buttons"}],
            }},
                {"icon": {**button_icon(9), "offset": [3, 0], "anchor_from": "left_middle", "anchor_to": "left_middle"}}],
            "bindings": [
                {"binding_name": "#form_button_text", "binding_type": "collection", "binding_collection_name": "form_buttons"},
                {"binding_type": "view", "source_property_name": hidden_marks, "target_property_name": "#visible"},
            ],
        },
    }


def build_pc_ui(rp_dir):
    import json
    import os
    ui = os.path.join(rp_dir, "textures", "ui", "tc_pc")
    os.makedirs(ui, exist_ok=True)
    pc_frame().save(os.path.join(ui, "frame.png"))
    for k in ("idle", "hover", "pressed"):
        pc_button(k).save(os.path.join(ui, f"pc_btn_{k}.png"))
    pc_solid((0, 0, 0, 0)).save(os.path.join(ui, "clear.png"))
    pc_solid((31, 63, 143, 40)).save(os.path.join(ui, "addr_hover.png"))
    pc_solid((31, 63, 143, 255)).save(os.path.join(ui, "row_hover.png"))
    pc_solid((15, 35, 95, 255)).save(os.path.join(ui, "row_pressed.png"))
    pc_solid((26, 51, 191, 255)).save(os.path.join(ui, "link.png"))
    pc_solid((220, 220, 214, 255)).save(os.path.join(ui, "track.png"))
    with open(os.path.join(rp_dir, "ui", "tc_pc.json"), "w", encoding="utf-8") as f:
        json.dump(pc_ui_json(), f, indent=2)
        f.write("\n")
