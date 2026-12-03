# Author: HumanlyInfinite
"""1.1 "Telecom Tycoon" content: noise-cancelling headphones (icons + worn models),
the Telecom Craft Menu, tower upgrade kits, the Electricity Grid block and the small
button icons used by the Brick/Flip Phone and PC skins. Imported by build_assets.py."""
from __future__ import annotations

import os

from PIL import Image

from pixlib import CLEAR, Canvas, Model, mix, rgb, shade

import build_assets as B
from build_assets import DARK, DARKER, LED_G, LED_R, STEEL, STEEL_D, STEEL_L, YELLOW, add_lamps, solid, steel_panel, vents

ALL = ("north", "south", "east", "west", "up", "down")
GOLD = rgb("e0b64a")
NAVY = rgb("1f2f5a")
FOAM = rgb("8d9198")
BLACK = rgb("1a1b1f")
TC_ORANGE = rgb("ff8a1e")
TC_BLUE = rgb("2f6fd6")

# ---------------------------------------------------------------------------
# Headphones: three tiers. (band colour, cup colour, cushion colour, accent)
# ---------------------------------------------------------------------------

PHONES = {
    "headphones_basic": (rgb("5a5e66"), rgb("3a3d43"), FOAM, rgb("9aa0a8")),
    "headphones_studio": (NAVY, rgb("2a3f78"), rgb("23252b"), STEEL_L),
    "headphones_pro": (BLACK, rgb("26272c"), rgb("3a2c22"), GOLD),
}


def _phones_icon(band, cup, cushion, accent):
    def draw(c: Canvas):
        # headband arc
        for x in range(3, 13):
            y = 3 if 5 <= x <= 10 else 4
            c.px(x, y, band)
            c.px(x, y + 1, shade(band, -0.25))
        c.vline(2, 5, 4, band)
        c.vline(13, 5, 4, band)
        # cups
        for x0 in (1, 11):
            c.rect(x0, 8, 4, 6, cup)
            c.frame(x0, 8, 4, 6, shade(cup, -0.35))
            c.vline(x0 + (3 if x0 == 1 else 0), 9, 4, cushion)
            c.px(x0 + 1 if x0 == 1 else x0 + 2, 10, accent)
            c.px(x0 + 1 if x0 == 1 else x0 + 2, 11, shade(accent, -0.2))
    return draw


def ic_telecom_menu(c: Canvas):
    """A small orange-and-blue tablet with the TC mark and a checklist."""
    c.rect(2, 1, 12, 14, rgb("23262c"))
    c.frame(2, 1, 12, 14, rgb("4a4f58"))
    c.rect(3, 2, 10, 4, TC_ORANGE)
    c.px(5, 3, rgb("ffffff")); c.hline(4, 3, 3, rgb("ffffff")); c.vline(5, 3, 2, rgb("ffffff"))
    c.hline(8, 3, 3, rgb("ffffff")); c.vline(8, 3, 2, rgb("ffffff")); c.hline(8, 4, 3, rgb("ffffff"))
    for i, y in enumerate((8, 10, 12)):
        c.px(4, y, LED_G if i < 2 else rgb("5a5e66"))
        c.hline(6, y, 6 - i, rgb("9aa3b0"))


def _kit_icon(gen_col, label):
    def draw(c: Canvas):
        c.rect(1, 5, 14, 10, rgb("7a5a34"))
        c.frame(1, 5, 14, 10, rgb("4f3a20"))
        c.hline(1, 8, 14, rgb("4f3a20"))
        c.rect(3, 2, 10, 4, gen_col)
        c.frame(3, 2, 10, 4, shade(gen_col, -0.35))
        c.text(4, 5, label, rgb("ffffff"))
        c.vline(8, 9, 5, rgb("c9b07a"))
    return draw


ICONS = {
    **{name: _phones_icon(*cols) for name, cols in PHONES.items()},
    "telecom_menu": ic_telecom_menu,
    "upgrade_kit_3g": _kit_icon(rgb("3f9a4a"), "3G"),
    "upgrade_kit_4g": _kit_icon(rgb("2f6fd6"), "4G"),
    "upgrade_kit_5g": _kit_icon(rgb("8a4fd6"), "5G"),
}


def model_worn_phones(ident, band, cup, cushion, accent) -> Model:
    """Headphones worn on the head. The 'head' bone is bound to the player's head."""
    m = Model(ident, ppu=2, block_space=False)
    m.bone("head", parent=None, pivot=(0, 24, 0))
    m.bone("phones", parent="head", pivot=(0, 24, 0))

    def paint(col, var=0.04):
        def p(c: Canvas, face):
            c.noise(col, var)
        return p

    def cup_face(c: Canvas, face):
        c.noise(cup, 0.04)
        if face in ("east", "west"):
            c.frame(0, 0, c.w, c.h, shade(cup, -0.3))
            c.rect(c.w // 2 - 1, c.h // 2 - 1, 2, 2, accent)

    band_p = paint(band)
    # top band, side drops
    m.add((-4.5, 32.2, -1), (9, 1, 2), {f: band_p for f in ALL}, bone="phones")
    m.add((-5.2, 28, -1), (1, 4.5, 2), {f: band_p for f in ALL}, bone="phones")
    m.add((4.2, 28, -1), (1, 4.5, 2), {f: band_p for f in ALL}, bone="phones")
    # ear cups (outside the head: head spans x -4..4)
    m.add((-6, 25, -2), (1.8, 4, 4), {f: cup_face for f in ALL}, bone="phones")
    m.add((4.2, 25, -2), (1.8, 4, 4), {f: cup_face for f in ALL}, bone="phones")
    # cushions against the head
    m.add((-4.4, 25.5, -1.5), (0.5, 3, 3), {f: paint(cushion) for f in ALL}, bone="phones")
    m.add((3.9, 25.5, -1.5), (0.5, 3, 3), {f: paint(cushion) for f in ALL}, bone="phones")
    return m


# ---------------------------------------------------------------------------
# Electricity Grid: a utility substation cabinet with a meter
# ---------------------------------------------------------------------------

def model_grid_connection() -> Model:
    m = Model("geometry.tc_grid_connection")
    green = rgb("4f6b4a")

    def cabinet(c: Canvas, face):
        c.noise(green, 0.03)
        c.bevel(0, 0, c.w, c.h, shade(green, 0.15), shade(green, -0.3))
        if face == "north":
            c.rect(2, 2, c.w - 4, 5, rgb("e9ecef"))  # meter window
            c.frame(2, 2, c.w - 4, 5, DARKER)
            c.hline(3, 4, c.w - 9, rgb("1d2b1d"))
            c.px(c.w - 5, 4, LED_R)
            c.rect(c.w // 2 - 3, 9, 6, 4, YELLOW)  # warning sign
            c.px(c.w // 2, 10, DARK); c.px(c.w // 2, 11, DARK)
            c.vline(c.w - 2, 8, c.h - 10, shade(green, -0.4))  # door edge
        if face == "up":
            c.noise(shade(green, -0.1), 0.03)
    m.add((2, 0, 3), (12, 13, 10), {f: cabinet for f in ALL})
    m.add((1, 0, 2), (14, 1, 12), {f: solid(rgb("8b8e92"), 0.04, -0.2) for f in ALL})  # concrete pad
    # insulators + cable stubs on the roof
    for x in (4, 8, 12):
        m.add((x - 0.5, 13, 7), (1, 2, 1), {f: solid(rgb("6fbfa4"), 0.03, -0.2) for f in ALL})
    add_lamps(m, 11.5, 10, 2.5, 1.5, 1.5, 1)
    return m


# ---------------------------------------------------------------------------
# Button icons for the Brick/Flip Phone LCD rows and the PC browser (16x16)
# ---------------------------------------------------------------------------

def _ui_icons():
    W = rgb("ffffff")
    out = {}

    def make(name, draw):
        img = Image.new("RGBA", (16, 16), CLEAR)
        draw(Canvas(img, 0, 0, 16, 16, seed=5))
        out[name] = img

    def tile(col):
        def bg(c):
            c.rect(1, 1, 14, 14, col)
            c.frame(1, 1, 14, 14, shade(col, -0.35))
            c.hline(2, 2, 12, shade(col, 0.2))
        return bg

    def icon(name, col, glyph):
        def d(c):
            tile(col)(c)
            glyph(c)
        make(name, d)

    icon("back", rgb("6c727a"), lambda c: (c.line(9, 4, 5, 8, W), c.line(5, 8, 9, 12, W), c.hline(6, 8, 6, W)))
    icon("home", rgb("3a7bd5"), lambda c: (c.line(3, 8, 8, 3, W), c.line(8, 3, 13, 8, W), c.rect(5, 8, 6, 5, W), c.rect(7, 10, 2, 3, rgb("3a7bd5"))))
    icon("reload", rgb("3a9a5a"), lambda c: (c.circle(8, 8, 4.5, W, filled=False), c.rect(10, 3, 3, 3, rgb("3a9a5a")), c.px(11, 4, W), c.px(12, 5, W), c.px(10, 5, W)))
    icon("call", rgb("2fae5a"), lambda c: (c.line(4, 5, 6, 3, W), c.line(4, 5, 10, 11, W), c.line(10, 11, 12, 9, W), c.line(5, 5, 10, 10, W)))
    icon("messages", rgb("2f86e0"), lambda c: (c.rect(3, 4, 10, 6, W), c.px(5, 10, W), c.px(5, 11, W), c.px(6, 10, W), c.hline(5, 6, 6, rgb("2f86e0")), c.hline(5, 8, 4, rgb("2f86e0"))))
    icon("contacts", rgb("e07a2f"), lambda c: (c.circle(8, 6, 2.2, W), c.rect(4, 10, 8, 3, W), c.px(4, 10, rgb("e07a2f")), c.px(11, 10, rgb("e07a2f"))))
    icon("calllog", rgb("5a6fd0"), lambda c: (c.circle(8, 8, 4.5, W, filled=False), c.vline(8, 5, 4, W), c.hline(8, 8, 3, W)))
    icon("web", rgb("2a9fb0"), lambda c: (c.circle(8, 8, 4.5, W, filled=False), c.hline(4, 8, 9, W), c.vline(8, 4, 9, W), c.line(6, 4, 6, 12, shade(W, -0.2)), c.line(10, 4, 10, 12, shade(W, -0.2))))
    icon("settings", rgb("6c727a"), lambda c: (c.circle(8, 8, 3.6, W), c.circle(8, 8, 1.4, rgb("6c727a")), *[c.px(x, y, W) for x, y in ((8, 3), (8, 12), (3, 8), (12, 8), (4, 4), (11, 11), (4, 11), (11, 4))]))
    icon("guide", rgb("b0782f"), lambda c: (c.rect(4, 3, 8, 10, W), c.vline(5, 3, 10, rgb("b0782f")), c.hline(7, 6, 4, rgb("b0782f")), c.hline(7, 8, 3, rgb("b0782f"))))
    icon("maps", rgb("3a9a5a"), lambda c: (c.rect(3, 4, 10, 8, rgb("cfe8c6")), c.line(3, 10, 13, 6, rgb("e0c25a")), c.circle(9, 7, 1.8, LED_R), c.px(9, 9, LED_R)))
    icon("chat", rgb("8a4fd6"), lambda c: (c.rect(3, 4, 7, 5, W), c.rect(7, 7, 6, 5, shade(W, -0.15)), c.px(4, 9, W), c.px(12, 12, shade(W, -0.15))))
    icon("mail", rgb("d04a3a"), lambda c: (c.rect(3, 5, 10, 7, W), c.line(3, 5, 8, 9, rgb("d04a3a")), c.line(8, 9, 12, 5, rgb("d04a3a"))))
    icon("market", rgb("e0a12f"), lambda c: (c.rect(4, 6, 8, 7, W), c.line(5, 6, 6, 3, W), c.line(11, 6, 10, 3, W), c.hline(6, 3, 5, W)))
    icon("bank", rgb("2f8a6a"), lambda c: (c.line(3, 6, 8, 3, W), c.line(8, 3, 13, 6, W), c.hline(3, 6, 11, W), *[c.vline(x, 7, 4, W) for x in (4, 7, 9, 12)], c.hline(3, 12, 11, W)))
    icon("search", rgb("6c727a"), lambda c: (c.circle(7, 7, 3.2, W, filled=False), c.line(9, 9, 12, 12, W), c.line(10, 9, 13, 12, W)))
    icon("enterprise", TC_ORANGE, lambda c: (c.rect(4, 5, 8, 8, W), *[c.px(x, y, TC_ORANGE) for x in (6, 9) for y in (7, 10)], c.rect(7, 3, 2, 2, W)))
    icon("power", rgb("d0a12f"), lambda c: (c.line(9, 3, 6, 8, W), c.hline(6, 8, 4, W), c.line(10, 8, 7, 13, W)))
    icon("rack", rgb("4a4f58"), lambda c: (c.rect(4, 3, 8, 10, rgb("1b1e22")), *[c.hline(5, y, 6, rgb("8a9099")) for y in (5, 7, 9, 11)], c.px(10, 5, LED_G), c.px(10, 7, LED_G)))
    icon("tower", rgb("5a6fd0"), lambda c: (c.line(8, 3, 5, 13, W), c.line(8, 3, 11, 13, W), c.hline(6, 9, 5, W), c.px(8, 2, LED_R)))
    icon("license", rgb("8a4fd6"), lambda c: (c.rect(3, 4, 10, 8, W), c.circle(10, 10, 2, GOLD), c.hline(5, 6, 5, rgb("8a4fd6")), c.hline(5, 8, 3, rgb("8a4fd6"))))
    icon("promo", rgb("d04a7a"), lambda c: (c.line(3, 7, 11, 4, W), c.line(3, 9, 11, 12, W), c.vline(3, 7, 3, W), c.vline(11, 4, 9, W), c.vline(12, 6, 4, W)))
    icon("store", rgb("2fae5a"), lambda c: (c.rect(3, 7, 10, 6, W), c.rect(3, 4, 10, 3, rgb("ffd27a")), c.rect(7, 9, 2, 4, rgb("2fae5a"))))
    icon("report", rgb("3a7bd5"), lambda c: (c.vline(4, 10, 3, W), c.vline(7, 7, 6, W), c.vline(10, 5, 8, W), c.hline(3, 13, 10, W)))
    icon("info", rgb("3a7bd5"), lambda c: (c.px(8, 4, W), c.vline(8, 6, 6, W), c.hline(7, 12, 3, W)))
    icon("list", rgb("6c727a"), lambda c: [c.hline(4, y, 8, W) for y in (5, 8, 11)])
    icon("wifi", rgb("2a9fb0"), lambda c: (c.circle(8, 12, 7, W, filled=False), c.circle(8, 12, 4.5, W, filled=False), c.rect(1, 13, 14, 2, rgb("2a9fb0")), c.px(8, 12, W)))
    icon("star", rgb("e0a12f"), lambda c: (c.line(8, 3, 6, 12, W), c.line(8, 3, 10, 12, W), c.line(3, 7, 13, 7, W), c.line(3, 7, 10, 12, W), c.line(13, 7, 6, 12, W)))
    icon("people", rgb("e07a2f"), lambda c: (c.circle(6, 6, 1.8, W), c.circle(10, 6, 1.8, W), c.rect(3, 9, 5, 3, W), c.rect(8, 9, 5, 3, W)))
    icon("weather", rgb("2a9fb0"), lambda c: (c.circle(6, 6, 2.5, rgb("ffd27a")), c.rect(5, 8, 8, 4, W), c.circle(10, 8, 2.2, W)))
    icon("ok", rgb("2fae5a"), lambda c: (c.line(4, 8, 7, 11, W), c.line(7, 11, 12, 5, W)))
    icon("close", rgb("d04a3a"), lambda c: (c.line(5, 5, 11, 11, W), c.line(11, 5, 5, 11, W)))
    icon("sites", rgb("2a9fb0"), lambda c: (c.rect(3, 4, 10, 8, W), c.hline(3, 5, 10, rgb("8a9099")), c.px(4, 4, LED_R), c.rect(5, 7, 3, 3, rgb("8a9099"))))
    icon("game", rgb("8a4fd6"), lambda c: (c.rect(3, 6, 10, 5, W), c.hline(4, 8, 3, rgb("8a4fd6")), c.vline(5, 7, 3, rgb("8a4fd6")), c.px(10, 7, LED_R), c.px(11, 9, LED_G)))
    icon("music", rgb("2fae5a"), lambda c: (c.vline(7, 3, 8, W), c.vline(12, 3, 7, W), c.hline(7, 3, 6, W), c.circle(6, 11, 1.6, W), c.circle(11, 10, 1.6, W)))
    icon("phone", rgb("4a4f58"), lambda c: (c.rect(5, 2, 6, 12, W), c.rect(6, 3, 4, 7, rgb("8fd16a")), c.px(8, 12, rgb("4a4f58"))))
    return out


UI_ICON_DIR = ("textures", "ui", "tc_icons")


def build(rp):
    """Worn headphones, Electricity Grid model files and the UI button icons."""
    for name, cols in PHONES.items():
        ident = f"geometry.tc_{name}_worn"
        geo, img = model_worn_phones(ident, *cols).build(atlas_w=32)
        B.write_json(os.path.join(rp, "models", "entity", f"tc_{name}.geo.json"), geo)
        B.save_png(img, os.path.join(rp, "textures", "models", "tc", f"{name}.png"))
        B.write_json(os.path.join(rp, "attachables", f"{name}.json"), {
            "format_version": "1.10.0",
            "minecraft:attachable": {"description": {
                "identifier": f"tc:{name}",
                "materials": {"default": "entity_alphatest", "enchanted": "entity_alphatest_glint"},
                "textures": {"default": f"textures/models/tc/{name}", "enchanted": "textures/misc/enchanted_item_glint"},
                "geometry": {"default": ident},
                "render_controllers": ["controller.render.tc_worn"],
            }}})
    B.write_json(os.path.join(rp, "render_controllers", "tc_worn.render_controllers.json"), {
        "format_version": "1.10.0",
        "render_controllers": {"controller.render.tc_worn": {
            "geometry": "Geometry.default", "materials": [{"*": "Material.default"}], "textures": ["Texture.default"],
            # only drawn on the head: held in a hand it shows nothing extra
            "part_visibility": [{"*": "c.item_slot == 'head'"}]}}})
    for name, img in _ui_icons().items():
        B.save_png(img, os.path.join(rp, *UI_ICON_DIR, f"{name}.png"))


UI_ICON_NAMES = tuple(_ui_icons().keys())
