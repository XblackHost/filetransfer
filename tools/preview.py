#!/usr/bin/env python3
# Author: HumanlyInfinite
"""Renders generated Bedrock geometry + textures to PNG previews (isometric).

Usage: python3 tools/preview.py OUT.png geo.json:texture.png [geo.json:texture.png ...]
"""
import json
import math
import sys

from PIL import Image, ImageDraw


def rot_matrix(rx, ry, rz):
    rx, ry, rz = (math.radians(a) for a in (rx, ry, rz))
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    X = [[1, 0, 0], [0, cx, -sx], [0, sx, cx]]
    Y = [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]
    Z = [[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]

    def mul(A, B):
        return [[sum(A[i][k] * B[k][j] for k in range(3)) for j in range(3)] for i in range(3)]
    return mul(Z, mul(Y, X))


def apply(M, p):
    return [sum(M[i][k] * p[k] for k in range(3)) for i in range(3)]


# face -> (origin corner fn, u-vector, v-vector, normal) in cube-local terms
def face_frame(o, s, face):
    x0, y0, z0 = o
    x1, y1, z1 = o[0] + s[0], o[1] + s[1], o[2] + s[2]
    if face == "north":  # -Z, u: +X -> -X, v: down
        return (x1, y1, z0), (-s[0], 0, 0), (0, -s[1], 0), (0, 0, -1)
    if face == "south":
        return (x0, y1, z1), (s[0], 0, 0), (0, -s[1], 0), (0, 0, 1)
    if face == "east":  # +X, u: +Z -> -Z
        return (x1, y1, z1), (0, 0, -s[2]), (0, -s[1], 0), (1, 0, 0)
    if face == "west":
        return (x0, y1, z0), (0, 0, s[2]), (0, -s[1], 0), (-1, 0, 0)
    if face == "up":  # u: +X, v: +Z
        return (x0, y1, z0), (s[0], 0, 0), (0, 0, s[2]), (0, 1, 0)
    if face == "down":
        return (x0, y0, z1), (s[0], 0, 0), (0, 0, -s[2]), (0, -1, 0)


def unmirror(geo):
    """Block geometry renders with X mirrored (model +X = world west). Flip it back so the
    preview shows world space: +X = east."""
    for bone in geo["bones"]:
        if "pivot" in bone:
            bone["pivot"][0] = -bone["pivot"][0]
        for c in bone.get("cubes", []):
            c["origin"][0] = -(c["origin"][0] + c["size"][0])
            if "pivot" in c:
                c["pivot"][0] = -c["pivot"][0]
            if "rotation" in c:
                c["rotation"] = [c["rotation"][0], -c["rotation"][1], -c["rotation"][2]]


def render(geo_path, tex_path, size=220, view=(-1, 1, -1), hidden=(), block=True):
    geo = json.load(open(geo_path))["minecraft:geometry"][0]
    if block:
        unmirror(geo)
    tex = Image.open(tex_path).convert("RGBA")
    tw, th = geo["description"]["texture_width"], geo["description"]["texture_height"]
    sx, sy = tex.width / tw, tex.height / th
    # camera: isometric from direction `view` (vector pointing from target to camera)
    vx, vy, vz = view
    yaw = math.atan2(vx, vz)
    pitch = math.atan2(vy, math.hypot(vx, vz))
    quads = []
    for bone in geo["bones"]:
        if bone["name"] in hidden:
            continue
        for cube in bone.get("cubes", []):
            o, s = cube["origin"], cube["size"]
            M = rot_matrix(*cube.get("rotation", [0, 0, 0]))
            piv = cube.get("pivot", [0, 0, 0])
            for face, uv in cube["uv"].items():
                corner, du, dv, n = face_frame(o, s, face)
                u0, v0 = uv["uv"]
                uw, vh = uv["uv_size"]
                if uw == 0 or vh == 0:
                    continue
                nu, nv = abs(int(round(uw))), abs(int(round(vh)))
                stepu, stepv = (1 if uw > 0 else -1), (1 if vh > 0 else -1)
                for j in range(nv):
                    for i in range(nu):
                        px = u0 + (i * stepu) + (0 if stepu > 0 else -1)
                        py = v0 + (j * stepv) + (0 if stepv > 0 else -1)
                        col = tex.getpixel((min(tex.width - 1, int(px * sx)), min(tex.height - 1, int(py * sy))))
                        if col[3] < 128:
                            continue
                        pts = []
                        for (a, b) in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)):
                            p = [corner[k] + du[k] * a / nu + dv[k] * b / nv for k in range(3)]
                            p = [p[k] - piv[k] for k in range(3)]
                            p = apply(M, p)
                            p = [p[k] + piv[k] for k in range(3)]
                            pts.append(p)
                        nn = apply(M, n)
                        quads.append((pts, col, nn))
    # project
    def proj(p):
        x, y, z = p
        # rotate around Y by -yaw then X by pitch
        cx, sx_ = math.cos(-yaw), math.sin(-yaw)
        x1, z1 = x * cx + z * sx_, -x * sx_ + z * cx
        cp, sp = math.cos(pitch), math.sin(pitch)
        y2, z2 = y * cp - z1 * sp, y * sp + z1 * cp
        return x1, y2, z2

    light = [0.4, 0.85, 0.3]
    projected = []
    for pts, col, n in quads:
        pp = [proj(p) for p in pts]
        depth = sum(p[2] for p in pp) / 4
        # back-face cull: normal facing camera
        ndot = n[0] * vx + n[1] * vy + n[2] * vz
        if ndot < -1e-6:
            continue
        lam = 0.55 + 0.45 * max(0, (n[0] * light[0] + n[1] * light[1] + n[2] * light[2]))
        c = tuple(int(col[k] * lam) for k in range(3)) + (255,)
        projected.append((depth, pp, c))
    projected.sort(key=lambda q: q[0])
    img = Image.new("RGBA", (size, size), (40, 44, 52, 255))
    d = ImageDraw.Draw(img)
    scale = size / 34
    for _, pp, c in projected:
        d.polygon([(size / 2 + p[0] * scale, size * 0.72 - p[1] * scale) for p in pp], fill=c)
    return img


if __name__ == "__main__":
    out = sys.argv[1]
    tiles = []
    for arg in sys.argv[2:]:
        g, t = arg.split(":")
        tiles.append(render(g, t, view=(-1, 0.8, -1.3)))
        tiles.append(render(g, t, view=(1.2, 0.8, 1)))
    cols = 4
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new("RGBA", (cols * 220, rows * 220), (30, 30, 30, 255))
    for i, t in enumerate(tiles):
        sheet.paste(t, ((i % cols) * 220, (i // cols) * 220))
    sheet.save(out)
