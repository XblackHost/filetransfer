# Author: HumanlyInfinite
"""Small pixel-art + Bedrock geometry toolkit used by build_assets.py.

Models are described as cubes in block space (0..16 on every axis). Each cube
face gets a painter that draws into a shared texture atlas, and the toolkit
writes the matching per-face UV geometry JSON.
"""
from __future__ import annotations

import json
import math
import random
from dataclasses import dataclass, field
from typing import Callable, Dict, List, Optional, Tuple

from PIL import Image

RGBA = Tuple[int, int, int, int]


def rgb(hexstr: str, a: int = 255) -> RGBA:
    h = hexstr.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def shade(c: RGBA, f: float) -> RGBA:
    """f > 0 lightens, f < 0 darkens."""
    r, g, b, a = c
    if f >= 0:
        return (int(r + (255 - r) * f), int(g + (255 - g) * f), int(b + (255 - b) * f), a)
    f = -f
    return (int(r * (1 - f)), int(g * (1 - f)), int(b * (1 - f)), a)


def mix(c1: RGBA, c2: RGBA, t: float) -> RGBA:
    return tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(4))  # type: ignore


CLEAR: RGBA = (0, 0, 0, 0)


class Canvas:
    """Drawing helpers over a PIL image region (x, y, w, h)."""

    def __init__(self, img: Image.Image, x: int, y: int, w: int, h: int, seed: int = 1):
        self.img, self.x, self.y, self.w, self.h = img, x, y, w, h
        self.rng = random.Random(seed)

    def px(self, x: int, y: int, c: RGBA):
        if 0 <= x < self.w and 0 <= y < self.h:
            self.img.putpixel((self.x + x, self.y + y), c)

    def get(self, x: int, y: int) -> RGBA:
        return self.img.getpixel((self.x + x, self.y + y))

    def rect(self, x: int, y: int, w: int, h: int, c: RGBA):
        for j in range(y, y + h):
            for i in range(x, x + w):
                self.px(i, j, c)

    def fill(self, c: RGBA):
        self.rect(0, 0, self.w, self.h, c)

    def noise(self, base: RGBA, var: float = 0.06, x=0, y=0, w=None, h=None):
        w = self.w if w is None else w
        h = self.h if h is None else h
        for j in range(y, y + h):
            for i in range(x, x + w):
                self.px(i, j, shade(base, self.rng.uniform(-var, var)))

    def hline(self, x: int, y: int, w: int, c: RGBA):
        self.rect(x, y, w, 1, c)

    def vline(self, x: int, y: int, h: int, c: RGBA):
        self.rect(x, y, 1, h, c)

    def frame(self, x: int, y: int, w: int, h: int, c: RGBA):
        self.hline(x, y, w, c)
        self.hline(x, y + h - 1, w, c)
        self.vline(x, y, h, c)
        self.vline(x + w - 1, y, h, c)

    def bevel(self, x: int, y: int, w: int, h: int, light: RGBA, dark: RGBA):
        self.hline(x, y, w, light)
        self.vline(x, y, h, light)
        self.hline(x, y + h - 1, w, dark)
        self.vline(x + w - 1, y, h, dark)

    def border(self, c: RGBA, light: Optional[RGBA] = None, dark: Optional[RGBA] = None):
        if light and dark:
            self.bevel(0, 0, self.w, self.h, light, dark)
        else:
            self.frame(0, 0, self.w, self.h, c)

    def line(self, x0: int, y0: int, x1: int, y1: int, c: RGBA):
        dx, dy = abs(x1 - x0), -abs(y1 - y0)
        sx, sy = (1 if x0 < x1 else -1), (1 if y0 < y1 else -1)
        err = dx + dy
        while True:
            self.px(x0, y0, c)
            if x0 == x1 and y0 == y1:
                break
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                x0 += sx
            if e2 <= dx:
                err += dx
                y0 += sy

    def circle(self, cx: float, cy: float, r: float, c: RGBA, filled=True):
        for j in range(self.h):
            for i in range(self.w):
                d = math.hypot(i + 0.5 - cx, j + 0.5 - cy)
                if (filled and d <= r) or (not filled and r - 0.75 <= d <= r + 0.25):
                    self.px(i, j, c)

    def rivet(self, x: int, y: int, c: RGBA):
        self.px(x, y, shade(c, 0.35))
        self.px(x + 1, y, c)
        self.px(x, y + 1, c)
        self.px(x + 1, y + 1, shade(c, -0.35))

    def text(self, x: int, y: int, s: str, c: RGBA, scale: int = 1, font=None):
        font = font or FONT3x5
        cx = x
        for ch in s.upper():
            g = font.get(ch)
            if g is None:
                cx += 2 * scale
                continue
            for row, bits in enumerate(g):
                for col, bit in enumerate(bits):
                    if bit == "1":
                        self.rect(cx + col * scale, y + row * scale, scale, scale, c)
            cx += (len(g[0]) + 1) * scale
        return cx


def text_width(s: str, scale: int = 1, font=None) -> int:
    font = font or FONT3x5
    w = 0
    for ch in s.upper():
        g = font.get(ch)
        w += ((len(g[0]) if g else 1) + 1) * scale
    return max(0, w - scale)


# 3x5 pixel font (digits, symbols, capitals)
FONT3x5: Dict[str, List[str]] = {
    "0": ["111", "101", "101", "101", "111"],
    "1": ["010", "110", "010", "010", "111"],
    "2": ["111", "001", "111", "100", "111"],
    "3": ["111", "001", "011", "001", "111"],
    "4": ["101", "101", "111", "001", "001"],
    "5": ["111", "100", "111", "001", "111"],
    "6": ["111", "100", "111", "101", "111"],
    "7": ["111", "001", "010", "010", "010"],
    "8": ["111", "101", "111", "101", "111"],
    "9": ["111", "101", "111", "001", "111"],
    "*": ["000", "101", "010", "101", "000"],
    "#": ["101", "111", "101", "111", "101"],
    "-": ["000", "000", "111", "000", "000"],
    ".": ["0", "0", "0", "0", "1"],
    "A": ["010", "101", "111", "101", "101"],
    "B": ["110", "101", "110", "101", "110"],
    "C": ["011", "100", "100", "100", "011"],
    "D": ["110", "101", "101", "101", "110"],
    "E": ["111", "100", "110", "100", "111"],
    "F": ["111", "100", "110", "100", "100"],
    "G": ["011", "100", "101", "101", "011"],
    "H": ["101", "101", "111", "101", "101"],
    "I": ["111", "010", "010", "010", "111"],
    "J": ["001", "001", "001", "101", "010"],
    "K": ["101", "110", "100", "110", "101"],
    "L": ["100", "100", "100", "100", "111"],
    "M": ["10001", "11011", "10101", "10001", "10001"],
    "N": ["1001", "1101", "1011", "1001", "1001"],
    "O": ["010", "101", "101", "101", "010"],
    "P": ["110", "101", "110", "100", "100"],
    "Q": ["010", "101", "101", "110", "011"],
    "R": ["110", "101", "110", "101", "101"],
    "S": ["011", "100", "010", "001", "110"],
    "T": ["111", "010", "010", "010", "010"],
    "U": ["101", "101", "101", "101", "111"],
    "V": ["101", "101", "101", "101", "010"],
    "W": ["10001", "10001", "10101", "11011", "10001"],
    "X": ["101", "101", "010", "101", "101"],
    "Y": ["101", "101", "010", "010", "010"],
    "Z": ["111", "001", "010", "100", "111"],
    "+": ["000", "010", "111", "010", "000"],
}


# ---------------------------------------------------------------------------
# Atlas + geometry
# ---------------------------------------------------------------------------

Painter = Callable[[Canvas, str], None]


@dataclass
class Cube:
    origin: Tuple[float, float, float]
    size: Tuple[float, float, float]
    faces: Dict[str, Optional[Painter]]
    bone: str = "root"
    rotation: Optional[Tuple[float, float, float]] = None
    pivot: Optional[Tuple[float, float, float]] = None
    inflate: float = 0.0


FACE_DIMS = {
    "north": (0, 1),  # (w axis, h axis) indexes into size
    "south": (0, 1),
    "east": (2, 1),
    "west": (2, 1),
    "up": (0, 2),
    "down": (0, 2),
}


@dataclass
class Model:
    identifier: str
    ppu: int = 1  # texture pixels per model unit
    cubes: List[Cube] = field(default_factory=list)
    bones: Dict[str, dict] = field(default_factory=dict)  # name -> {parent, pivot, binding}
    block_space: bool = True  # shift x/z by -8 for block geometry

    def add(self, origin, size, faces, bone="root", rotation=None, pivot=None):
        self.cubes.append(Cube(tuple(origin), tuple(size), faces, bone, rotation, pivot))
        if bone not in self.bones:
            self.bones[bone] = {"parent": None if bone == "root" else "root", "pivot": [0, 0, 0]}

    def bone(self, name, parent="root", pivot=(0, 0, 0), binding=None):
        self.bones[name] = {"parent": parent, "pivot": list(pivot), "binding": binding}

    def build(self, atlas_w: int = 64, seed: int = 7) -> Tuple[dict, Image.Image]:
        # Gather face rectangles
        rects = []
        for ci, cube in enumerate(self.cubes):
            for face, painter in cube.faces.items():
                if painter is None:
                    continue
                a, b = FACE_DIMS[face]
                w = max(1, int(round(cube.size[a] * self.ppu)))
                h = max(1, int(round(cube.size[b] * self.ppu)))
                if cube.size[a] == 0 or cube.size[b] == 0:
                    continue
                rects.append((ci, face, w, h))
        # Shelf packing, tallest first
        order = sorted(range(len(rects)), key=lambda i: (-rects[i][3], -rects[i][2]))
        x = y = shelf_h = 0
        pos = {}
        for i in order:
            _, _, w, h = rects[i]
            if x + w > atlas_w:
                x, y, shelf_h = 0, y + shelf_h, 0
            pos[i] = (x, y)
            x += w
            shelf_h = max(shelf_h, h)
        total_h = y + shelf_h
        atlas_h = 16
        while atlas_h < total_h:
            atlas_h *= 2
        img = Image.new("RGBA", (atlas_w, atlas_h), CLEAR)
        uvs: Dict[Tuple[int, str], dict] = {}
        for i, (ci, face, w, h) in enumerate(rects):
            px, py = pos[i]
            cube = self.cubes[ci]
            cube.faces[face](Canvas(img, px, py, w, h, seed=seed * 131 + ci * 17 + sum(map(ord, face))), face)
            if face == "down":
                uvs[(ci, face)] = {"uv": [px, py + h], "uv_size": [w, -h]}
            else:
                uvs[(ci, face)] = {"uv": [px, py], "uv_size": [w, h]}

        shift = 8 if self.block_space else 0
        # Bedrock block geometry has a mirrored X axis: model +X renders toward world WEST,
        # while the face named "east" is drawn on the model's -X side (Blockbench negates X
        # on export for the same reason). We design in world terms (x=16 is the east edge),
        # so block models are mirrored on export. Face names stay as they are.
        mirror = self.block_space

        def ox(x0, w=0.0):  # exported x origin for a span starting at design x0 with width w
            return round((shift - x0 - w) if mirror else (x0 - shift), 4)

        def rot(r):
            return [r[0], -r[1], -r[2]] if mirror else list(r)

        bones_out = []
        for name, info in self.bones.items():
            bone = {"name": name, "pivot": [ox(info["pivot"][0]), info["pivot"][1], info["pivot"][2] - shift]}
            if info.get("parent"):
                bone["parent"] = info["parent"]
            if info.get("binding"):
                bone["binding"] = info["binding"]
            cubes = []
            for ci, cube in enumerate(self.cubes):
                if cube.bone != name:
                    continue
                c = {
                    "origin": [ox(cube.origin[0], cube.size[0]), round(cube.origin[1], 4), round(cube.origin[2] - shift, 4)],
                    "size": [round(s, 4) for s in cube.size],
                    "uv": {f: uvs[(ci, f)] for f in cube.faces if (ci, f) in uvs},
                }
                if cube.rotation:
                    c["rotation"] = rot(cube.rotation)
                    p = cube.pivot or tuple(cube.origin[k] + cube.size[k] / 2 for k in range(3))
                    c["pivot"] = [ox(p[0]), p[1], p[2] - shift]
                cubes.append(c)
            if cubes:
                bone["cubes"] = cubes
            bones_out.append(bone)
        geo = {
            "format_version": "1.16.0",
            "minecraft:geometry": [
                {
                    "description": {
                        "identifier": self.identifier,
                        "texture_width": atlas_w,
                        "texture_height": atlas_h,
                        "visible_bounds_width": 3,
                        "visible_bounds_height": 3,
                        "visible_bounds_offset": [0, 0.75, 0],
                    },
                    "bones": bones_out,
                }
            ],
        }
        return geo, img


def write_json(path, data):
    import os

    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")


def save_png(img: Image.Image, path: str):
    import os

    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path)
