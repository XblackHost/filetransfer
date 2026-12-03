# Author: HumanlyInfinite
"""Beta "Going Mobile" content (merged into Release 1.0): home networking, green power,
the pole grid, rack hardware, mobile devices and the Smartphone UI skin.
Imported by build_assets.py."""
from __future__ import annotations

import json
import os

from PIL import Image

from pixlib import CLEAR, Canvas, Model, mix, rgb, shade, text_width

import build_assets as B
from build_assets import (COPPER, COPPER_L, CONCRETE, DARK, DARKER, GALV, GALV_D, LED_A, LED_G, LED_R, PLASTIC, RED,
                          RUBBER, STEEL, STEEL_D, STEEL_L, YELLOW, add_lamps, solid, steel_panel, vents)

ALL = ("north", "south", "east", "west", "up", "down")
SIDE4 = ("north", "south", "east", "west")

WHITE = rgb("eceeea")
WHITE_D = rgb("b9bcb6")
NET_BLUE = rgb("2f6fd6")
ETH_BLUE = rgb("3b82e0")
WOOD = rgb("6b4a2c")
WOOD_D = rgb("4a321d")
UTIL_GREEN = rgb("4f6b4a")
INSULATOR = rgb("6fbfa4")
WATER = rgb("3a6fd0")
SILVER = rgb("b8bec6")
GRAPHITE = rgb("2b2f36")
PCB = rgb("1f6b3a")
GOLD = rgb("e0b64a")


def faces(painter, which=ALL):
    return {f: painter for f in which}


def box_paint(base, var=0.03, edge=-0.25):
    def paint(c: Canvas, face):
        c.noise(base, var)
        c.bevel(0, 0, c.w, c.h, shade(base, 0.15), shade(base, edge))
    return paint


def ports(c: Canvas, x, y, n, col=DARKER, step=2, led=None):
    for i in range(n):
        c.px(x + i * step, y, col)
        if led:
            c.px(x + i * step, y - 1, led)


# ---------------------------------------------------------------------------
# Home networking
# ---------------------------------------------------------------------------

def model_router() -> Model:
    """Home router: dark box with blue trim, two antennas at the back and port LEDs."""
    m = Model("geometry.tc_router")
    shell = GRAPHITE

    def front(c: Canvas, face):
        c.noise(shell, 0.03)
        c.hline(0, 0, c.w, NET_BLUE)
        for i, col in enumerate((LED_G, LED_G, LED_A, LED_G, LED_G)):
            c.px(2 + i * 2, 2, col)

    def back(c: Canvas, face):
        c.noise(shell, 0.03)
        ports(c, 2, 2, 4, ETH_BLUE)
        c.px(c.w - 3, 2, COPPER)  # coax / DSL in

    def top(c: Canvas, face):
        c.noise(shell, 0.03)
        for y in range(2, c.h - 2, 2):
            c.hline(3, y, c.w - 6, shade(shell, 0.12))
        c.hline(0, 0, c.w, NET_BLUE)
    m.add((2, 0, 4), (12, 4, 8), {"north": front, "south": back, "east": box_paint(shell), "west": box_paint(shell), "up": top, "down": solid(DARKER)})
    add_lamps(m, 10.5, 1.5, 3, 2, 1, 1.5)
    ant = faces(solid(RUBBER, 0.05, 0), ("north", "south", "east", "west", "up"))
    m.add((3, 4, 10.5), (1, 7, 1), ant, rotation=(-12, 0, 8), pivot=(3.5, 4, 11))
    m.add((12, 4, 10.5), (1, 7, 1), ant, rotation=(-12, 0, -8), pivot=(12.5, 4, 11))
    return m


def model_switch() -> Model:
    """Network switch: flat grey box with a row of 8 Ethernet ports and link LEDs."""
    m = Model("geometry.tc_network_switch")
    shell = rgb("8a9099")

    def front(c: Canvas, face):
        c.noise(shell, 0.03)
        c.bevel(0, 0, c.w, c.h, shade(shell, 0.2), shade(shell, -0.3))
        for i in range(8):
            x = 1 + i * 1.5
            c.px(int(x) + 1, c.h - 2, DARKER)
            c.px(int(x) + 1, 1, LED_G if i % 3 else LED_A)

    m.add((1, 0, 4), (14, 3, 9), {"north": front, "south": box_paint(shell), "east": box_paint(shell), "west": box_paint(shell),
                                 "up": steel_panel(shell, rivets=False), "down": solid(DARK)})
    add_lamps(m, 1.5, 3, 4.5, 1.5, 1, 1.5)
    return m


def model_repeater() -> Model:
    """Line repeater: a small yellow-banded junction box with a port on every side."""
    m = Model("geometry.tc_repeater")
    shell = rgb("6d747c")

    def side(c: Canvas, face):
        c.noise(shell, 0.04)
        c.bevel(0, 0, c.w, c.h, shade(shell, 0.2), shade(shell, -0.35))
        c.rect(c.w // 2 - 1, c.h // 2 - 1, 2, 2, DARKER)
        c.hline(0, 1, c.w, YELLOW)

    def top(c: Canvas, face):
        c.noise(shell, 0.04)
        c.bevel(0, 0, c.w, c.h, shade(shell, 0.2), shade(shell, -0.35))
        c.rect(c.w // 2 - 1, c.h // 2 - 1, 2, 2, DARKER)
    m.add((4, 4, 4), (8, 8, 8), {"north": side, "south": side, "east": side, "west": side, "up": top, "down": top})
    stub = faces(solid(DARK, 0.04, 0))
    for (o, s) in (((6.5, 6.5, 3), (3, 3, 1)), ((6.5, 6.5, 12), (3, 3, 1)), ((3, 6.5, 6.5), (1, 3, 3)), ((12, 6.5, 6.5), (1, 3, 3)),
                   ((6.5, 3, 6.5), (3, 1, 3))):
        m.add(o, s, dict(stub))
    add_lamps(m, 7, 12, 7.5, 2, 1, 1)
    return m


def model_wifi_router() -> Model:
    """Wi-Fi router: white box with three tall antennas."""
    m = Model("geometry.tc_wifi_router")

    def front(c: Canvas, face):
        c.noise(WHITE, 0.02)
        c.hline(0, c.h - 1, c.w, WHITE_D)
        # wifi arcs logo
        cx = c.w // 2
        c.px(cx, 2, NET_BLUE)
        c.hline(cx - 1, 1, 3, shade(NET_BLUE, 0.2))

    def top(c: Canvas, face):
        c.noise(WHITE, 0.02)
        c.frame(0, 0, c.w, c.h, WHITE_D)
        for x in range(2, c.w - 2, 2):
            c.vline(x, 2, c.h - 4, shade(WHITE, -0.1))
    m.add((3, 0, 5), (10, 3, 7), {"north": front, "south": box_paint(WHITE, 0.02, -0.15), "east": box_paint(WHITE, 0.02, -0.15),
                                 "west": box_paint(WHITE, 0.02, -0.15), "up": top, "down": solid(WHITE_D)})
    ant = faces(solid(rgb("1d1f23"), 0.05, 0), ("north", "south", "east", "west", "up"))
    for x, r in ((4, 10), (7.5, 0), (11, -10)):
        m.add((x, 3, 10.5), (1, 9, 1), ant, rotation=(0, 0, r), pivot=(x + 0.5, 3, 11))
    add_lamps(m, 10, 1, 4, 2, 1, 1.5)
    return m


def model_charging_dock() -> Model:
    """Charging dock: a slanted pad with a glowing coil and a phone slot."""
    m = Model("geometry.tc_charging_dock")
    shell = rgb("30343b")

    def top(c: Canvas, face):
        c.noise(shell, 0.03)
        c.frame(0, 0, c.w, c.h, shade(shell, 0.25))
        c.circle(c.w / 2, c.h / 2, 3, rgb("42d1ff"), filled=False)
        c.circle(c.w / 2, c.h / 2, 1.6, rgb("1d7fa8"), filled=False)
        c.px(c.w // 2, c.h // 2, rgb("bff4ff"))
    m.add((2, 0, 3), (12, 2, 10), {"up": top, "north": box_paint(shell), "south": box_paint(shell), "east": box_paint(shell),
                                  "west": box_paint(shell), "down": solid(DARKER)})

    def stand(c: Canvas, face):
        c.noise(shell, 0.03)
        if face == "north":
            c.rect(1, 1, c.w - 2, c.h - 2, rgb("1b1e22"))
            c.hline(2, 2, c.w - 4, rgb("2a6f8a"))
    m.add((4, 2, 10), (8, 7, 2), {"north": stand, "south": box_paint(shell), "east": box_paint(shell), "west": box_paint(shell), "up": box_paint(shell)},
          rotation=(-15, 0, 0), pivot=(8, 2, 11))
    add_lamps(m, 12, 2, 3, 1.5, 1, 1)
    return m


# ---------------------------------------------------------------------------
# Green power
# ---------------------------------------------------------------------------

def model_wind_base() -> Model:
    """Wind turbine foot: concrete plinth, tapered white tower start with a service door."""
    m = Model("geometry.tc_wind_turbine")

    def plinth(c: Canvas, face):
        c.noise(CONCRETE, 0.06)
        c.bevel(0, 0, c.w, c.h, shade(CONCRETE, 0.15), shade(CONCRETE, -0.3))
    m.add((0, 0, 0), (16, 3, 16), faces(plinth))

    def tower(c: Canvas, face):
        c.noise(WHITE, 0.015)
        c.vline(0, 0, c.h, shade(WHITE, 0.08))
        c.vline(c.w - 1, 0, c.h, WHITE_D)
        if face == "north":
            c.rect(c.w // 2 - 2, c.h - 8, 4, 7, rgb("8c939b"))
            c.frame(c.w // 2 - 2, c.h - 8, 4, 7, rgb("5c636b"))
            c.px(c.w // 2 + 1, c.h - 5, DARK)
    m.add((3, 3, 3), (10, 5, 10), faces(tower, ("north", "south", "east", "west", "up")))
    m.add((4, 8, 4), (8, 8, 8), faces(tower, SIDE4))
    add_lamps(m, 10, 5, 2.5, 1.5, 1.5, 1)
    return m


def model_wind_pole() -> Model:
    m = Model("geometry.tc_wind_pole")

    def tower(c: Canvas, face):
        c.noise(WHITE, 0.015)
        c.vline(0, 0, c.h, shade(WHITE, 0.08))
        c.vline(c.w - 1, 0, c.h, WHITE_D)
    m.add((5, 0, 5), (6, 16, 6), faces(tower, SIDE4))
    return m


ROTOR_STEPS = 4  # tc:angle 0..3, 22.5 degrees each (four blades repeat every 90)


def model_wind_head() -> Model:
    """Nacelle with a four-blade rotor. Four rotor bones at 0/22.5/45/67.5 degrees;
    the block's tc:angle state shows one, and the script steps it to spin the rotor."""
    m = Model("geometry.tc_wind_head")

    def tower(c: Canvas, face):
        c.noise(WHITE, 0.015)
        c.vline(c.w - 1, 0, c.h, WHITE_D)
    m.add((5, 0, 5), (6, 10, 6), faces(tower, SIDE4))

    def nacelle(c: Canvas, face):
        c.noise(WHITE, 0.015)
        c.bevel(0, 0, c.w, c.h, shade(WHITE, 0.06), WHITE_D)
        if face in ("east", "west"):
            c.hline(1, c.h // 2, c.w - 2, rgb("2f8fd6"))
            c.text(2, 1, "TC", rgb("2f8fd6"))
        if face == "up":
            for x in range(2, c.w - 2, 3):
                c.vline(x, 2, c.h - 4, WHITE_D)
    m.add((4.5, 10, 3), (7, 6, 12), faces(nacelle))
    hub = faces(box_paint(rgb("dfe2df"), 0.02, -0.2))
    m.add((6.5, 11.5, 1), (3, 3, 2), hub)

    def blade(c: Canvas, face):
        c.noise(WHITE, 0.015)
        c.vline(0, 0, c.h, shade(WHITE, 0.1))
        c.vline(c.w - 1, 0, c.h, WHITE_D)
        c.rect(0, 0, c.w, 2, RED)  # red tips
    hx, hy, hz = 8, 13, 1.5
    for step in range(ROTOR_STEPS):
        bone = f"rotor_{step}"
        m.bone(bone)
        for k in range(4):
            ang = step * 22.5 + k * 90
            m.add((hx - 1, hy + 1.5, hz - 0.25), (2, 11, 0.5), faces(blade, ("north", "south", "east", "west", "up")),
                  bone=bone, rotation=(0, 0, ang), pivot=(hx, hy, hz))
    return m


ROTOR_BONES = {f"rotor_{i}": f"q.block_state('tc:angle') == {i}" for i in range(ROTOR_STEPS)}


def model_hydro_turbine() -> Model:
    """Hydro turbine: steel housing with an open water wheel on both sides and a penstock on top."""
    m = Model("geometry.tc_hydro_turbine")
    shell = rgb("4a5560")

    def side(c: Canvas, face):
        c.noise(shell, 0.04)
        c.bevel(0, 0, c.w, c.h, shade(shell, 0.2), shade(shell, -0.35))
        for x in range(2, c.w - 2, 3):
            c.vline(x, 2, c.h - 4, shade(shell, -0.15))

    def top(c: Canvas, face):
        c.noise(shell, 0.04)
        c.rect(4, 4, c.w - 8, c.h - 8, WATER)
        c.frame(4, 4, c.w - 8, c.h - 8, shade(shell, -0.35))
    m.add((2, 0, 2), (12, 12, 12), {"north": side, "south": side, "east": side, "west": side, "up": top, "down": solid(DARK)})
    wheel = B.wheel_painter(rgb("9fb2c4"))
    m.add((0.5, 1, 3), (1.5, 10, 10), {"west": wheel, "east": wheel, "north": solid(STEEL_D), "south": solid(STEEL_D), "up": solid(STEEL_D)})
    m.add((14, 1, 3), (1.5, 10, 10), {"west": wheel, "east": wheel, "north": solid(STEEL_D), "south": solid(STEEL_D), "up": solid(STEEL_D)})
    pipe = faces(box_paint(rgb("6a7884"), 0.03, -0.3), ("north", "south", "east", "west", "up"))
    m.add((6, 12, 6), (4, 3, 4), pipe)
    add_lamps(m, 11, 9, 1.5, 1.5, 1.5, 1)
    return m


def wood(c: Canvas, face):
    c.noise(WOOD, 0.06)
    for x in range(0, c.w, 2):
        c.vline(x, 0, c.h, shade(WOOD, -0.08))
    c.vline(c.w - 1, 0, c.h, WOOD_D)


def model_pole_base() -> Model:
    m = Model("geometry.tc_utility_pole")

    def foot(c: Canvas, face):
        c.noise(CONCRETE, 0.05)
        c.bevel(0, 0, c.w, c.h, shade(CONCRETE, 0.15), shade(CONCRETE, -0.3))
    m.add((4, 0, 4), (8, 2, 8), faces(foot))
    m.add((6, 2, 6), (4, 14, 4), faces(wood, SIDE4))

    def tag(c: Canvas, face):
        c.fill(YELLOW)
        c.px(1, 1, DARK); c.px(2, 1, DARK)
    m.add((7, 8, 5.8), (2, 2, 0.2), {"north": tag})
    add_lamps(m, 7.25, 5, 4.8, 1.5, 1.5, 1)
    return m


def model_pole_segment() -> Model:
    m = Model("geometry.tc_pole_segment")
    m.add((6, 0, 6), (4, 16, 4), faces(wood, SIDE4))

    def step(c: Canvas, face):
        c.noise(STEEL_D, 0.05)
    m.add((10, 5, 7.5), (2, 1, 1), faces(step))
    m.add((4, 11, 7.5), (2, 1, 1), faces(step))
    return m


def model_pole_top() -> Model:
    """Pole top with a crossarm and three glass insulators."""
    m = Model("geometry.tc_pole_top")
    m.add((6, 0, 6), (4, 13, 4), faces(wood, ("north", "south", "east", "west", "up")))
    m.add((0, 10, 7), (16, 2, 2), faces(wood))

    def ins(c: Canvas, face):
        c.noise(INSULATOR, 0.05)
        c.hline(0, 1, c.w, shade(INSULATOR, 0.25))
    for x in (1, 7, 13):
        m.add((x, 12, 7), (2, 2, 2), faces(ins, ("north", "south", "east", "west", "up")))
    brace = faces(solid(STEEL_D, 0.04, 0))
    m.add((3.5, 7, 7.5), (1, 5, 1), brace, rotation=(0, 0, 45), pivot=(4, 9.5, 8))
    m.add((11.5, 7, 7.5), (1, 5, 1), brace, rotation=(0, 0, -45), pivot=(12, 9.5, 8))
    return m


def model_transformer() -> Model:
    """Pad-mounted transformer: green cabinet with cooling fins and a high-voltage sign."""
    m = Model("geometry.tc_transformer")

    def cab(c: Canvas, face):
        c.noise(UTIL_GREEN, 0.03)
        c.bevel(0, 0, c.w, c.h, shade(UTIL_GREEN, 0.2), shade(UTIL_GREEN, -0.35))
        if face == "north":
            c.vline(c.w // 2, 1, c.h - 2, shade(UTIL_GREEN, -0.3))
            # warning triangle
            cx = c.w // 2 - 3
            for k in range(3):
                c.hline(cx - k + 1, 2 + k, 2 * k + 1, YELLOW)
            c.px(cx + 1, 3, DARK)
    m.add((2, 0, 3), (12, 11, 10), {"north": cab, "south": cab, "east": cab, "west": cab, "up": box_paint(UTIL_GREEN), "down": solid(DARK)})

    def fin(c: Canvas, face):
        c.noise(shade(UTIL_GREEN, -0.1), 0.03)
        for y in range(0, c.h, 2):
            c.hline(0, y, c.w, shade(UTIL_GREEN, -0.3))
    for x in (0.5, 14):
        m.add((x, 1, 4), (1.5, 8, 8), faces(fin, ("north", "south", "east", "west", "up")))
    bush = faces(solid(rgb("a9b0a6"), 0.04, 0))
    for x in (4, 7.5, 11):
        m.add((x, 11, 9), (1, 2, 1), dict(bush))
    add_lamps(m, 11.5, 8, 2, 1.5, 1.5, 1)
    return m


def model_breaker() -> Model:
    """Circuit breaker box with a big lever: up = on, down = tripped/off (tc:closed)."""
    m = Model("geometry.tc_breaker")
    shell = rgb("9aa0a6")

    def front(c: Canvas, face):
        c.noise(shell, 0.03)
        c.bevel(0, 0, c.w, c.h, shade(shell, 0.2), shade(shell, -0.35))
        c.rect(3, 2, c.w - 6, c.h - 4, shade(shell, -0.25))
        c.text(2, c.h - 6, "", DARK)
    m.add((3, 0, 6), (10, 13, 6), {"north": front, "south": box_paint(shell), "east": box_paint(shell), "west": box_paint(shell),
                                  "up": box_paint(shell), "down": solid(DARK)})

    def handle(col):
        def p(c: Canvas, face):
            c.noise(col, 0.04)
            c.hline(0, 0, c.w, shade(col, 0.3))
        return p
    m.bone("lever_on")
    m.bone("lever_off")
    m.add((7, 6, 4.5), (2, 5, 1.5), faces(handle(rgb("3fae4b"))), bone="lever_on")
    m.add((7, 2, 4.5), (2, 5, 1.5), faces(handle(rgb("d33b33"))), bone="lever_off")
    m.add((6, 5.5, 5), (4, 2, 1), faces(solid(DARK, 0.03, 0)))
    add_lamps(m, 10, 11, 5, 1.5, 1, 1)
    return m


BREAKER_BONES = {"lever_on": "q.block_state('tc:closed')", "lever_off": "!q.block_state('tc:closed')"}


def model_air_conditioner() -> Model:
    """Industrial air conditioner: white cabinet, big fan grille on top, front louvres."""
    m = Model("geometry.tc_air_conditioner")
    shell = rgb("d9dcd8")

    def front(c: Canvas, face):
        c.noise(shell, 0.02)
        c.bevel(0, 0, c.w, c.h, shade(shell, 0.1), shade(shell, -0.25))
        for y in range(2, c.h - 3, 2):
            c.hline(2, y, c.w - 4, shade(shell, -0.22))
        c.rect(2, c.h - 3, 4, 1, rgb("3a8fd6"))

    def top(c: Canvas, face):
        c.noise(shell, 0.02)
        c.circle(c.w / 2, c.h / 2, c.w / 2 - 1.5, DARKER)
        c.circle(c.w / 2, c.h / 2, c.w / 2 - 1.5, STEEL, filled=False)
        for k in range(-4, 5):
            c.px(c.w // 2 + k, c.h // 2, STEEL_L)
            c.px(c.w // 2, c.h // 2 + k, STEEL_L)
        c.rect(c.w // 2 - 1, c.h // 2 - 1, 2, 2, STEEL_D)

    def side(c: Canvas, face):
        c.noise(shell, 0.02)
        c.bevel(0, 0, c.w, c.h, shade(shell, 0.1), shade(shell, -0.25))
        for x in range(2, c.w - 2, 2):
            c.vline(x, 2, c.h - 4, shade(shell, -0.15))
    m.add((1, 0, 1), (14, 13, 14), {"north": front, "south": side, "east": side, "west": side, "up": top, "down": solid(DARK)})
    add_lamps(m, 11.5, 10, 0.5, 1.5, 1.5, 1)
    return m


# ---------------------------------------------------------------------------
# Item icons (16x16)
# ---------------------------------------------------------------------------

def ic_flip_phone(c: Canvas):
    # open clamshell: screen half on top, keypad half below
    c.rect(4, 0, 8, 7, SILVER)
    c.frame(4, 0, 8, 7, shade(SILVER, -0.4))
    c.rect(5, 1, 6, 5, rgb("7fc6ff"))
    c.hline(5, 1, 6, rgb("c8ecff"))
    c.rect(4, 7, 8, 1, shade(SILVER, -0.45))  # hinge
    c.rect(4, 8, 8, 8, SILVER)
    c.frame(4, 8, 8, 8, shade(SILVER, -0.4))
    for y in (10, 12, 14):
        for x in (5, 7, 9):
            c.rect(x, y, 2, 1, rgb("4a4f58"))


def ic_smartphone(c: Canvas):
    c.rect(4, 0, 8, 16, rgb("15171b"))
    c.frame(4, 0, 8, 16, rgb("3a3f48"))
    for y in range(2, 14):
        c.hline(5, y, 6, mix(rgb("3f7fe0"), rgb("8a5cf0"), (y - 2) / 12))
    for (x, y) in ((6, 4), (8, 4), (6, 7), (8, 7), (6, 10), (8, 10)):
        c.px(x, y, rgb("ffffff"))
    c.hline(7, 14, 2, rgb("6c727a"))
    c.px(8, 1, rgb("3a3f48"))


def ic_laptop(c: Canvas):
    c.rect(2, 2, 12, 8, rgb("2b2f36"))
    c.rect(3, 3, 10, 6, rgb("3f7fe0"))
    c.hline(3, 3, 10, rgb("8fb8ff"))
    c.rect(0, 10, 16, 3, SILVER)
    c.hline(0, 12, 16, shade(SILVER, -0.4))
    for x in range(2, 14, 2):
        c.px(x, 11, rgb("6c727a"))
    c.hline(6, 12, 4, shade(SILVER, -0.2))


def ic_sim_card(c: Canvas):
    c.rect(3, 2, 10, 12, rgb("f2f1ec"))
    c.px(12, 2, CLEAR); c.px(11, 2, CLEAR); c.px(12, 3, CLEAR)
    c.frame(3, 2, 10, 12, rgb("b9bcb6"))
    c.rect(5, 6, 6, 5, GOLD)
    c.vline(8, 6, 5, shade(GOLD, -0.35)); c.hline(5, 8, 6, shade(GOLD, -0.35))
    c.hline(5, 4, 4, rgb("2f8fd6"))


def ic_gpu(c: Canvas):
    c.rect(1, 4, 14, 8, rgb("1d2126"))
    c.frame(1, 4, 14, 8, rgb("454c55"))
    c.circle(5, 8, 2.6, rgb("3a3f48")); c.circle(5, 8, 1, rgb("8d939c"))
    c.circle(11, 8, 2.6, rgb("3a3f48")); c.circle(11, 8, 1, rgb("8d939c"))
    c.hline(2, 12, 12, GOLD)
    c.hline(1, 4, 14, rgb("54f25f"))


def ic_storage(c: Canvas):
    c.rect(2, 3, 12, 10, rgb("8d939c"))
    c.frame(2, 3, 12, 10, rgb("5c636b"))
    c.circle(7, 8, 3.6, rgb("c9ced5"))
    c.circle(7, 8, 1, rgb("5c636b"))
    c.line(9, 6, 12, 11, rgb("2b2f36"))
    c.px(12, 4, LED_G)


def ic_psu(c: Canvas):
    c.rect(1, 3, 14, 10, rgb("3a3f48"))
    c.frame(1, 3, 14, 10, rgb("5c636b"))
    c.circle(6, 8, 3.5, DARKER)
    for k in range(-3, 4):
        c.px(6 + k, 8, STEEL); c.px(6, 8 + k, STEEL)
    c.rect(11, 5, 3, 2, DARKER)
    c.px(12, 9, YELLOW); c.px(12, 10, YELLOW); c.px(11, 10, YELLOW)


def ic_nic(c: Canvas):
    c.rect(1, 4, 12, 7, PCB)
    c.frame(1, 4, 12, 7, shade(PCB, -0.3))
    c.rect(3, 6, 4, 3, DARKER)
    c.rect(8, 6, 2, 2, rgb("8d939c"))
    c.hline(2, 11, 10, GOLD)
    c.rect(13, 3, 2, 9, STEEL_L)
    c.rect(13, 5, 2, 2, ETH_BLUE)


def ic_water_kit(c: Canvas):
    c.rect(3, 5, 7, 7, rgb("3a3f48"))
    c.frame(3, 5, 7, 7, rgb("5c636b"))
    c.rect(4, 6, 5, 5, WATER)
    c.hline(4, 6, 5, rgb("8fc0ff"))
    c.line(10, 7, 14, 3, rgb("2b6fd6"))
    c.line(10, 10, 14, 14, rgb("2b6fd6"))
    c.px(14, 3, rgb("8fc0ff")); c.px(14, 14, rgb("8fc0ff"))


ICONS = {
    "flip_phone": ic_flip_phone, "smartphone": ic_smartphone, "laptop": ic_laptop, "sim_card": ic_sim_card,
    "gpu": ic_gpu, "storage_drive": ic_storage, "psu": ic_psu, "network_card": ic_nic, "water_cooling_kit": ic_water_kit,
}


# ---------------------------------------------------------------------------
# Held (attachable) models, entity space
# ---------------------------------------------------------------------------

def _held(ident):
    m = Model(ident, ppu=4, block_space=False)
    m.bone("root", parent=None)
    m.bones["root"]["parent"] = None
    m.bone("rightItem", parent="root", binding="q.item_slot_to_bone_name(c.item_slot)")
    m.bone("phone_body", parent="rightItem")
    return m


def model_flip_held() -> Model:
    """Open flip phone: keypad half and a screen half tilted back on the hinge."""
    m = _held("geometry.tc_flip_phone")

    def keypad(c: Canvas, face):
        c.noise(SILVER, 0.03)
        c.bevel(0, 0, c.w, c.h, shade(SILVER, 0.2), shade(SILVER, -0.4))
        c.rect(2, 2, c.w - 4, 3, rgb("4a4f58"))
        c.px(3, 3, rgb("3fae4b")); c.px(c.w - 4, 3, rgb("d33b33"))
        for row in range(4):
            for col in range(3):
                c.rect(2 + col * 4, 7 + row * 4, 3, 3, rgb("2b2f36"))
                c.px(3 + col * 4, 8 + row * 4, rgb("dfe3e8"))

    def screen(c: Canvas, face):
        c.noise(SILVER, 0.03)
        c.bevel(0, 0, c.w, c.h, shade(SILVER, 0.2), shade(SILVER, -0.4))
        c.rect(2, 4, c.w - 4, c.h - 8, rgb("101317"))
        c.rect(3, 5, c.w - 6, c.h - 10, rgb("6fb8f0"))
        c.hline(3, 5, c.w - 6, rgb("c8ecff"))
        c.text(4, 8, "12", rgb("0e2a44"))
        c.rect(c.w // 2 - 2, 1, 4, 1, DARK)

    def back(c: Canvas, face):
        c.noise(shade(SILVER, -0.1), 0.03)
        c.rect(c.w // 2 - 3, 3, 6, 4, rgb("26333c"))

    side = solid(shade(SILVER, -0.2), 0.03, 0)
    m.add((-2, 0, -0.75), (4, 6, 1.5), {"north": keypad, "south": back, "east": side, "west": side, "up": side, "down": side}, bone="phone_body")
    m.add((-2, 6, -0.75), (4, 6, 1), {"north": screen, "south": back, "east": side, "west": side, "up": side, "down": side}, bone="phone_body",
          rotation=(-20, 0, 0), pivot=(0, 6, 0))
    m.add((-2.25, 5.5, -0.5), (4.5, 1, 1), {f: solid(rgb("6c727a"), 0.03, 0) for f in ALL}, bone="phone_body")
    return m


def model_smart_held() -> Model:
    m = _held("geometry.tc_smartphone")

    def screen(c: Canvas, face):
        c.fill(rgb("101216"))
        for y in range(2, c.h - 3):
            c.hline(1, y, c.w - 2, mix(rgb("3f7fe0"), rgb("8a5cf0"), (y - 2) / (c.h - 5)))
        for (x, y) in ((3, 6), (7, 6), (11, 6), (3, 12), (7, 12), (11, 12), (3, 18), (7, 18), (11, 18)):
            c.rect(x, y, 2, 2, rgb("ffffff"))
        c.rect(c.w // 2 - 2, 1, 4, 1, rgb("2a2d33"))
        c.hline(c.w // 2 - 2, c.h - 2, 4, rgb("6c727a"))

    def back(c: Canvas, face):
        c.noise(rgb("2b2f36"), 0.03)
        c.rect(1, 1, 4, 5, rgb("15171b"))
        c.circle(3, 2.5, 1, rgb("45607a"))
        c.circle(3, 4.5, 1, rgb("45607a"))

    edge = solid(rgb("8d939c"), 0.03, 0)
    m.add((-2, 0, -0.4), (4, 8, 0.8), {"north": screen, "south": back, "east": edge, "west": edge, "up": edge, "down": edge}, bone="phone_body")
    return m


def model_laptop_held() -> Model:
    m = _held("geometry.tc_laptop")

    def deck(c: Canvas, face):
        c.noise(SILVER, 0.02)
        if face == "up":
            for y in range(2, c.h // 2 + 3, 2):
                for x in range(2, c.w - 2, 2):
                    c.px(x, y, rgb("3a3f48"))
            c.rect(c.w // 2 - 4, c.h - 9, 8, 6, shade(SILVER, -0.15))

    def lid_front(c: Canvas, face):
        c.fill(rgb("1d2126"))
        c.rect(2, 2, c.w - 4, c.h - 4, rgb("0f2a52"))
        c.rect(2, 2, c.w - 4, 4, rgb("1f3f8f"))
        for y in range(8, c.h - 3, 3):
            c.hline(4, y, c.w - 10, rgb("8fb8ff"))

    def lid_back(c: Canvas, face):
        c.noise(SILVER, 0.02)
        c.text(c.w // 2 - 3, c.h // 2 - 2, "TC", shade(SILVER, -0.3))

    edge = solid(shade(SILVER, -0.15), 0.02, 0)
    m.add((-4, 0, -3), (8, 0.6, 6), {"up": deck, "down": edge, "north": edge, "south": edge, "east": edge, "west": edge}, bone="phone_body")
    m.add((-4, 0.6, 2.6), (8, 5.5, 0.4), {"north": lid_front, "south": lid_back, "east": edge, "west": edge, "up": edge}, bone="phone_body",
          rotation=(15, 0, 0), pivot=(0, 0.6, 3))
    return m


HELD = {
    # name: (model fn, first person [pos, rot, scale], third person [pos, rot, scale])
    "flip_phone": (model_flip_held, ([0.5, 3.0, -4.0], [126.5, -56.3, 84.7], 0.85), ([0.0, -2.5, -3.0], [-35.0, 180.0, 0.0], 0.72)),
    "smartphone": (model_smart_held, ([0.5, 3.5, -4.0], [126.5, -56.3, 84.7], 0.9), ([0.0, -2.0, -3.0], [-35.0, 180.0, 0.0], 0.75)),
    "laptop": (model_laptop_held, ([1.0, 4.0, -2.0], [20.0, -40.0, 0.0], 0.75), ([0.0, -3.0, -4.0], [-70.0, 180.0, 0.0], 0.55)),
}


# ---------------------------------------------------------------------------
# Flip phone frame (same layout as the brick phone so tc_brick.json fits both)
# ---------------------------------------------------------------------------

def flip_frame() -> Image.Image:
    """The brick frame drawn again with a brushed-silver body, a hinge band and no long antenna.
    Same layout, so tc_brick.json fits both phones."""
    old = B.PLASTIC
    B.PLASTIC = rgb("8f969f")
    try:
        out = B.ui_frame()
    finally:
        B.PLASTIC = old
    S = B.UI_S
    W, H = out.size
    px = out.load()
    for y in range(0, 16 * S):  # drop the antenna
        for x in range(W):
            px[x, y] = (0, 0, 0, 0)
    for y in range(int(115.5 * S), int(119 * S)):  # hinge band between the two halves
        for x in range(8 * S, 142 * S):
            if px[x, y][3]:
                t = (y - 115.5 * S) / (3.5 * S)
                col = shade(rgb("5a6068"), 0.35 - abs(t - 0.5) * 0.9)
                px[x, y] = (*col[:3], 255)
    c = Canvas(out, 0, 0, W, H)
    B.rounded_rect(c, 116, 10, 9, 8, 3, rgb("4a4f58"))  # stub antenna
    return out


# ---------------------------------------------------------------------------
# Smartphone UI skin ("TCS:"), drawn at 2x. Layout (UI units) shared with smart_ui_json().
# ---------------------------------------------------------------------------

SM_S = 2
SM_W, SM_H = 150, 250
SM_SCREEN = (9, 12, 132, 226)
SM_STATUS = (12, 15, 126, 8)
SM_TITLE = (12, 25, 126, 14)
SM_PAGE = (12, 41, 126, 174)
SM_BACK = (16, 220, 54, 13)
SM_HOME = (80, 220, 54, 13)
SM_BG = rgb("12151b")
SM_CARD = rgb("1f2430")
SM_ACCENT = rgb("4f8cff")


def sm_frame() -> Image.Image:
    img = Image.new("RGBA", (SM_W * SM_S, SM_H * SM_S), CLEAR)
    c = Canvas(img, 0, 0, img.width, img.height, seed=31)

    def body(i, j, W, H):
        t = i / W
        base = rgb("3a3f48") if t < 0.02 or t > 0.98 else rgb("1a1d22")
        return base
    B.rounded_rect(c, 2, 2, SM_W - 4, SM_H - 4, 18, rgb("8d939c"), s=SM_S)  # metal rim
    B.rounded_rect(c, 3, 3, SM_W - 6, SM_H - 6, 17, body, s=SM_S)
    x, y, w, h = SM_SCREEN

    def screen(i, j, W, H):
        t = j / H
        return mix(rgb("161a24"), SM_BG, t)
    B.rounded_rect(c, x, y, w, h, 12, screen, s=SM_S)
    # camera notch
    B.rounded_rect(c, SM_W // 2 - 14, y, 28, 6, 3, rgb("050608"), s=SM_S)
    c.circle((SM_W // 2 + 8) * SM_S, (y + 3) * SM_S, 1.5 * SM_S, rgb("1f3550"))
    # title underline
    tx, ty, tw, th = SM_TITLE
    for i in range(tw * SM_S):
        c.px(tx * SM_S + i, (ty + th) * SM_S, mix(SM_ACCENT, rgb("8a5cf0"), i / (tw * SM_S)))
    # bottom bar area
    c.rect((x + 4) * SM_S, (SM_BACK[1] - 3) * SM_S, (w - 8) * SM_S, 1, rgb("2a303c"))
    # home indicator
    B.rounded_rect(c, SM_W // 2 - 18, SM_H - 9, 36, 2, 1, rgb("6c727a"), s=SM_S)
    # side buttons
    c.rect(0, 50 * SM_S, 2 * SM_S, 16 * SM_S, rgb("6c727a"))
    c.rect(img.width - 2 * SM_S, 40 * SM_S, 2 * SM_S, 10 * SM_S, rgb("6c727a"))
    c.rect(img.width - 2 * SM_S, 56 * SM_S, 2 * SM_S, 10 * SM_S, rgb("6c727a"))
    return img


def sm_pill(col, w=54, h=13) -> Image.Image:
    img = Image.new("RGBA", (w * SM_S, h * SM_S), CLEAR)
    B.rounded_rect(Canvas(img, 0, 0, img.width, img.height), 0, 0, w, h, 6, col, s=SM_S)
    return img


def sm_card(col, w=126, h=16) -> Image.Image:
    img = Image.new("RGBA", (w * SM_S, h * SM_S), CLEAR)
    B.rounded_rect(Canvas(img, 0, 0, img.width, img.height), 0, 0, w, h, 4, col, s=SM_S)
    return img


def _sm_lbl(marker, size, color, align="center", scale=0.75, idx=None):
    d = {
        "type": "label", "size": size, "shadow": False, "font_size": "normal", "font_scale_factor": scale,
        "color": color, "layer": 30, "text": "#text", "text_alignment": align,
        "bindings": [
            {"binding_name": "#form_button_text", "binding_type": "collection", "binding_collection_name": "form_buttons"},
            {"binding_type": "view", "source_property_name": f"(#form_button_text - '{marker}')", "target_property_name": "#text"},
        ],
    }
    if idx is not None:
        d["collection_index"] = idx
    return d


def smart_ui_json() -> dict:
    tl = {"anchor_from": "top_left", "anchor_to": "top_left"}
    white = [0.95, 0.96, 0.98]
    grey = [0.62, 0.66, 0.74]

    def btn(idx, w, h):
        return {
            "size": [w, h], "layer": 40, "collection_index": idx,
            "$pressed_button_name": "button.form_button_click",
            "default_control": "default", "hover_control": "hover", "pressed_control": "pressed",
            "controls": [
                {"default": {"type": "image", "texture": "textures/ui/tc_smart/pill_idle", "keep_ratio": False}},
                {"hover": {"type": "image", "texture": "textures/ui/tc_smart/pill_hover", "keep_ratio": False}},
                {"pressed": {"type": "image", "texture": "textures/ui/tc_smart/pill_pressed", "keep_ratio": False}},
            ],
            "bindings": [{"binding_type": "collection_details", "binding_collection_name": "form_buttons"}],
        }

    hidden_marks = "(((#form_button_text - 'tcnav:') - 'tcsts:') = #form_button_text)"
    gap = lambda w, h: {"type": "panel", "size": [w, h]}
    return {
        "namespace": "tc_smart",
        "empty": {"type": "panel", "size": [0, 0]},
        "smart_root": {
            "type": "panel", "size": [SM_W, SM_H], "layer": 2,
            "controls": [
                {"frame": {"type": "image", "texture": "textures/ui/tc_smart/frame", "size": [SM_W, SM_H], "layer": 1, "keep_ratio": False}},
                {"status": {"type": "stack_panel", "orientation": "horizontal", "size": [SM_STATUS[2], SM_STATUS[3]], "offset": [SM_STATUS[0], SM_STATUS[1]], **tl,
                            "layer": 45, "collection_name": "form_buttons",
                            "controls": [{"status_lbl": _sm_lbl("tcsts:", [SM_STATUS[2], SM_STATUS[3]], grey, "center", 0.6, 2)}]}},
                {"title": {"type": "label", "size": [SM_TITLE[2] - 4, 10], "offset": [SM_TITLE[0] + 2, SM_TITLE[1] + 3], **tl,
                           "shadow": False, "font_size": "normal", "font_scale_factor": 1.0, "color": white, "layer": 30,
                           "text": "#text", "text_alignment": "left",
                           "bindings": [{"binding_name": "#title_text"},
                                        {"binding_type": "view", "source_property_name": "(#title_text - 'TCS:')", "target_property_name": "#text"}]}},
                {"page@tc_smart.page_view": {"offset": [SM_PAGE[0], SM_PAGE[1]], **tl}},
                {"navbar": {"type": "stack_panel", "orientation": "horizontal", "size": [SM_HOME[0] + SM_HOME[2] - SM_BACK[0], SM_BACK[3]],
                            "offset": [SM_BACK[0], SM_BACK[1]], **tl, "layer": 40, "collection_name": "form_buttons",
                            "controls": [
                                {"back@common.button": btn(0, SM_BACK[2], SM_BACK[3])},
                                {"g1": gap(SM_HOME[0] - SM_BACK[0] - SM_BACK[2], SM_BACK[3])},
                                {"home@common.button": btn(1, SM_HOME[2], SM_HOME[3])},
                            ]}},
                {"navbar_labels": {"type": "stack_panel", "orientation": "horizontal", "size": [SM_HOME[0] + SM_HOME[2] - SM_BACK[0], 8],
                                   "offset": [SM_BACK[0], SM_BACK[1] + 3], **tl, "layer": 45, "collection_name": "form_buttons",
                                   "controls": [
                                       {"back_lbl": _sm_lbl("tcnav:", [SM_BACK[2], 8], white, "center", 0.75, 0)},
                                       {"g1": gap(SM_HOME[0] - SM_BACK[0] - SM_BACK[2], 8)},
                                       {"home_lbl": _sm_lbl("tcnav:", [SM_HOME[2], 8], white, "center", 0.75, 1)},
                                   ]}},
            ],
        },
        "page_view": {
            "type": "panel", "size": [SM_PAGE[2], SM_PAGE[3]], "layer": 10,
            "controls": [{"scroller@common.scrolling_panel": {
                **tl, "size": ["100%", "100%"], "$show_background": False,
                "$scrolling_content": "tc_smart.page_content",
                "$scroll_size": [3, "100% - 2px"],
                "$scroll_background_image_control": "tc_smart.empty",
                "$scroll_track_image_control": "tc_smart.empty",
                "$scroll_box_mouse_image_control": "tc_smart.scroll_box",
                "$scroll_box_touch_image_control": "tc_smart.scroll_box",
                "$scrolling_pane_size": ["100% - 4px", "100%"],
                "$scrolling_pane_offset": [0, 0],
                "$scroll_bar_right_padding_size": [0, 0],
            }}],
        },
        "scroll_box": {"type": "image", "texture": "textures/ui/tc_smart/pill_hover", "keep_ratio": False},
        "page_content": {
            "type": "stack_panel", "orientation": "vertical", "size": ["100%", "100%c + 4px"],
            "controls": [
                {"body_wrap": {"type": "panel", "size": ["100%", "100%c + 6px"],
                               "controls": [{"body_label": {"type": "label", "size": ["100% - 6px", "default"], "offset": [3, 2], **tl,
                                                            "shadow": False, "font_size": "normal", "font_scale_factor": 0.75,
                                                            "color": [0.82, 0.85, 0.9], "layer": 30, "text": "#form_text",
                                                            "bindings": [{"binding_name": "#form_text"}]}}],
                               "bindings": [{"binding_name": "#form_text"},
                                            {"binding_type": "view", "source_property_name": "(not (#form_text = ''))", "target_property_name": "#visible"}]}},
                {"rows_holder": {"type": "panel", "size": ["100%", "100%c"],
                                 "controls": [{"rows": {"type": "stack_panel", "size": ["100%", "100%c"], "orientation": "vertical", **tl,
                                                        "factory": {"name": "buttons", "control_name": "tc_smart.card_row"},
                                                        "collection_name": "form_buttons",
                                                        "bindings": [{"binding_name": "#form_button_length", "binding_name_override": "#collection_length"}]}}]}},
            ],
        },
        "card_label": {"type": "label", "size": ["100% - 14px", 8], "offset": [7, 0], "anchor_from": "left_middle", "anchor_to": "left_middle",
                       "shadow": False, "font_size": "normal", "font_scale_factor": 0.75, "layer": 32, "text": "#form_button_text",
                       "bindings": [{"binding_name": "#form_button_text", "binding_type": "collection", "binding_collection_name": "form_buttons"}]},
        "card_row": {
            "type": "panel", "size": ["100%", 18],
            "controls": [{"card_button@common.button": {
                "size": ["100% - 2px", 16], "offset": [1, 0], "$pressed_button_name": "button.form_button_click",
                "default_control": "default", "hover_control": "hover", "pressed_control": "pressed",
                "controls": [
                    {"default": {"type": "panel", "controls": [
                        {"bg": {"type": "image", "texture": "textures/ui/tc_smart/card_idle", "size": ["100%", "100%"], "layer": 1, "keep_ratio": False}},
                        {"dot": {"type": "image", "texture": "textures/ui/tc_smart/accent", "size": [2, 8], "offset": [3, 0], "anchor_from": "left_middle", "anchor_to": "left_middle", "layer": 31, "keep_ratio": False}},
                        {"lbl@tc_smart.card_label": {"color": white}}]}},
                    {"hover": {"type": "panel", "controls": [
                        {"bg": {"type": "image", "texture": "textures/ui/tc_smart/card_hover", "size": ["100%", "100%"], "layer": 1, "keep_ratio": False}},
                        {"lbl@tc_smart.card_label": {"color": [1, 1, 1]}}]}},
                    {"pressed": {"type": "panel", "controls": [
                        {"bg": {"type": "image", "texture": "textures/ui/tc_smart/card_pressed", "size": ["100%", "100%"], "layer": 1, "keep_ratio": False}},
                        {"lbl@tc_smart.card_label": {"color": [0.85, 0.9, 1]}}]}},
                ],
                "bindings": [{"binding_type": "collection_details", "binding_collection_name": "form_buttons"}],
            }}],
            "bindings": [
                {"binding_name": "#form_button_text", "binding_type": "collection", "binding_collection_name": "form_buttons"},
                {"binding_type": "view", "source_property_name": hidden_marks, "target_property_name": "#visible"},
            ],
        },
    }


def build_ui(rp_dir):
    tc = os.path.join(rp_dir, "textures", "ui", "tc_smart")
    os.makedirs(tc, exist_ok=True)
    sm_frame().save(os.path.join(tc, "frame.png"))
    sm_pill((40, 46, 58, 255)).save(os.path.join(tc, "pill_idle.png"))
    sm_pill((79, 140, 255, 255)).save(os.path.join(tc, "pill_hover.png"))
    sm_pill((50, 100, 210, 255)).save(os.path.join(tc, "pill_pressed.png"))
    sm_card(SM_CARD).save(os.path.join(tc, "card_idle.png"))
    sm_card((52, 88, 170, 255)).save(os.path.join(tc, "card_hover.png"))
    sm_card((38, 66, 130, 255)).save(os.path.join(tc, "card_pressed.png"))
    Image.new("RGBA", (4, 4), SM_ACCENT).save(os.path.join(tc, "accent.png"))
    with open(os.path.join(rp_dir, "ui", "tc_smart.json"), "w", encoding="utf-8") as f:
        json.dump(smart_ui_json(), f, indent=2)
        f.write("\n")
    flip_frame().save(os.path.join(rp_dir, "textures", "ui", "tc_brick", "frame_flip.png"))


# ---------------------------------------------------------------------------
# Wire particle for the utility poles
# ---------------------------------------------------------------------------

def build_particles(rp_dir):
    tex = os.path.join(rp_dir, "textures", "particle", "tc_wire.png")
    os.makedirs(os.path.dirname(tex), exist_ok=True)
    Image.new("RGBA", (4, 4), (38, 40, 44, 255)).save(tex)
    data = {
        "format_version": "1.10.0",
        "particle_effect": {
            "description": {
                "identifier": "tc:wire",
                "basic_render_parameters": {"material": "particles_alpha", "texture": "textures/particle/tc_wire"},
            },
            "components": {
                "minecraft:emitter_rate_instant": {"num_particles": 1},
                "minecraft:emitter_lifetime_once": {"active_time": 0},
                "minecraft:emitter_shape_point": {},
                "minecraft:particle_lifetime_expression": {"max_lifetime": 1.1},
                "minecraft:particle_appearance_billboard": {
                    "size": [0.045, 0.045], "facing_camera_mode": "rotate_xyz",
                    "uv": {"texture_width": 4, "texture_height": 4, "uv": [0, 0], "uv_size": [4, 4]},
                },
                "minecraft:particle_appearance_lighting": {},
            },
        },
    }
    path = os.path.join(rp_dir, "particles", "tc_wire.json")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)
        f.write("\n")
