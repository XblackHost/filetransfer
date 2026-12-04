# Author: HumanlyInfinite
"""Imports the smartphone OS UI (from HumanlyInfinite's "Actual Mobile Phone" add-on, vendored in
tools/vendor/amp) into the Telecom Craft resource pack:

- ui files go to ui/amp/ (comments stripped, re-written as plain JSON),
- server_form.json is merged: the phone OS screens, plus the Telecom Craft skins
  (Brick/Flip "TCB:"/"TCK:", PC "TCP:", old Smartphone "TCS:"), and the vanilla form only
  when no skin matches,
- textures, the emoji font pages and the music tracks are copied,
- the music sound definitions are merged into sounds/sound_definitions.json.

Run by build_assets.py after it writes its own files."""
from __future__ import annotations

import json
import os
import re
import shutil

HERE = os.path.dirname(os.path.abspath(__file__))
VENDOR = os.path.join(HERE, "vendor", "amp")

TC_PREFIXES = ("TCB:", "TCK:", "TCP:", "TCS:")
VANILLA_FILES = ("hud_screen.json",)


def load_loose(path):
    """Bedrock UI JSON allows // comments and raw control characters in strings."""
    text = open(path, encoding="utf-8").read()
    text = re.sub(r"(?m)^\s*//.*$", "", text)
    return json.loads(text, strict=False)


def dump(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)


def tc_controls():
    """The Telecom Craft skins, each shown only for its title prefix."""
    def ctrl(name, ref, cond):
        return {f"{name}@{ref}": {"bindings": [{"binding_name": "#title_text"},
                                               {"binding_type": "view", "source_property_name": cond, "target_property_name": "#visible"}]}}
    return [
        ctrl("tc_brick_phone", "tc_brick.phone_root", "((('%.4s' * #title_text) = 'TCB:') or (('%.4s' * #title_text) = 'TCK:'))"),
        ctrl("tc_pc_browser", "tc_pc.pc_root", "(('%.4s' * #title_text) = 'TCP:')"),
        ctrl("tc_smartphone", "tc_smart.smart_root", "(('%.4s' * #title_text) = 'TCS:')"),
    ]


def merged_server_form():
    """Their server_form, untouched, plus our skins. The vanilla form (their first long_form control)
    is wrapped in a gate panel that hides it for our title prefixes. Adding our check to its own
    (very long) visibility expression broke it in game: the vanilla form then showed behind every skin."""
    sf = load_loose(os.path.join(VENDOR, "ui", "server_form.json"))
    lf = sf["long_form"]
    vanilla = lf["controls"][0]
    # "#title_text - 'X'" (substring removal) never matched in game, so the vanilla form showed
    # behind our skins. Compare the first 4 characters instead, the test our own skins use.
    prefixes = TC_PREFIXES + ("AMP_",)
    tests = [f"(('%.4s' * #title_text) = '{p}')" for p in prefixes] + ["(('%.11s' * #title_text) = 'phoneScreen')"]
    not_tc = "not (" + " or ".join(tests) + ")"
    gate = {"vanilla_gate": {
        "type": "panel",
        "size": ["100%", "100%"],
        "controls": [vanilla],
        "bindings": [{"binding_name": "#title_text"},
                     {"binding_type": "view", "source_property_name": f"({not_tc})", "target_property_name": "#visible"}],
    }}
    # and the same test on the vanilla control's own visibility, in case the gate panel's binding isn't used
    vk = next(iter(vanilla))
    for b in vanilla[vk].get("bindings", []):
        if b.get("binding_type") == "view" and b.get("target_property_name") == "#visible":
            b["source_property_name"] = f"(({b['source_property_name']}) and ({not_tc}))"
    lf["controls"][0] = gate
    lf["controls"].extend(tc_controls())
    return sf


def telecom_icon(path):
    """32x32 'Telecom' app icon in the phone OS icon style: rounded tile, gradient, white tower glyph."""
    from PIL import Image, ImageDraw
    im = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    top, bot = (255, 170, 60), (230, 100, 20)
    for y in range(1, 31):
        t = (y - 1) / 29
        c = tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3)) + (255,)
        x0 = 2 if y in (1, 30) else 1
        d.line([(x0, y), (31 - x0, y)], fill=c)
    d.line([(4, 2), (27, 2)], fill=(200, 200, 200, 255))  # top highlight
    d.line([(2, 30), (29, 30)], fill=(190, 80, 15, 255))  # bottom shade
    w = (255, 255, 255, 255)
    # lattice tower: legs, three cross bars, diagonals in each bay, antenna mast
    def leg_x(y, side):  # legs run from (16,11) to (10/22,27)
        return 16 + side * (y - 11) * 6 / 16
    for y in range(11, 28):
        for side in (-1, 1):
            x = round(leg_x(y, side))
            d.rectangle([x - (1 if side < 0 else 0), y, x + (0 if side < 0 else 1), y], fill=w)
    bars = (16, 21, 27)
    for y in bars:
        d.line([(round(leg_x(y, -1)), y), (round(leg_x(y, 1)), y)], fill=w)
    for y0, y1 in ((16, 21), (21, 27)):
        d.line([(round(leg_x(y0, -1)) + 1, y0 + 1), (round(leg_x(y1, 1)) - 1, y1 - 1)], fill=w)
    d.rectangle([15, 6, 16, 11], fill=w)
    d.rectangle([14, 5, 17, 6], fill=w)
    # signal waves either side of the antenna
    for x, pts in ((-1, ((11, 4), (10, 5), (10, 6), (11, 7))), (1, ((20, 4), (21, 5), (21, 6), (20, 7)))):
        for px, py in pts:
            d.point((px, py), fill=w)
    for px, py in ((8, 3), (7, 4), (7, 5), (7, 6), (7, 7), (8, 8), (23, 3), (24, 4), (24, 5), (24, 6), (24, 7), (23, 8)):
        d.point((px, py), fill=(255, 255, 255, 190))
    im.save(path)


def build(rp):
    ui_out = os.path.join(rp, "ui")
    defs = []
    for root, _, files in os.walk(os.path.join(VENDOR, "ui")):
        for fn in files:
            if not fn.endswith(".json") or fn in ("_ui_defs.json", "server_form.json"):
                continue
            src = os.path.join(root, fn)
            rel = os.path.relpath(src, os.path.join(VENDOR, "ui")).replace(os.sep, "/")
            if rel in VANILLA_FILES:  # overrides of vanilla screens must sit at the vanilla path
                dump(os.path.join(ui_out, rel), load_loose(src))
                defs.append(f"ui/{rel}")
                continue
            dump(os.path.join(ui_out, "amp", rel), load_loose(src))
            defs.append(f"ui/amp/{rel}")
    dump(os.path.join(ui_out, "server_form.json"), merged_server_form())

    # ui defs: ours + the phone OS files
    defs_path = os.path.join(ui_out, "_ui_defs.json")
    ours = json.load(open(defs_path)) if os.path.exists(defs_path) else {"ui_defs": []}
    keep = [d for d in ours["ui_defs"] if not d.startswith("ui/amp/") and d not in [f"ui/{v}" for v in VANILLA_FILES]]
    if "ui/server_form.json" not in keep:
        keep.append("ui/server_form.json")
    dump(defs_path, {"ui_defs": keep + sorted(set(defs))})

    # textures, font pages, music
    for sub in ("phone", "icon", "radar", "game_assets", "cover_img"):
        dst = os.path.join(rp, "textures", sub)
        if os.path.exists(dst):
            shutil.rmtree(dst)
        shutil.copytree(os.path.join(VENDOR, "textures", sub), dst)
    shutil.copy(os.path.join(VENDOR, "textures", "_blank.png"), os.path.join(rp, "textures", "_blank.png"))
    telecom_icon(os.path.join(rp, "textures", "phone", "icon", "telecom_app.png"))
    font = os.path.join(rp, "font")
    os.makedirs(font, exist_ok=True)
    for fn in os.listdir(os.path.join(VENDOR, "font")):
        shutil.copy(os.path.join(VENDOR, "font", fn), os.path.join(font, fn))
    music = os.path.join(rp, "sounds", "music")
    os.makedirs(music, exist_ok=True)
    for fn in os.listdir(os.path.join(VENDOR, "sounds", "music")):
        shutil.copy(os.path.join(VENDOR, "sounds", "music", fn), os.path.join(music, fn))
    sd_path = os.path.join(rp, "sounds", "sound_definitions.json")
    sd = json.load(open(sd_path))
    theirs = load_loose(os.path.join(VENDOR, "sounds", "sound_definitions.json"))
    sd["sound_definitions"].update(theirs["sound_definitions"])
    dump(sd_path, sd)
    print(f"phone OS UI imported ({len(defs)} ui files)")


if __name__ == "__main__":
    build(os.path.join(HERE, "..", "packs", "TelecomCraft_RP"))
