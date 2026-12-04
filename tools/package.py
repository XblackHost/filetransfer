#!/usr/bin/env python3
# Author: HumanlyInfinite
"""Rebuilds generated assets and zips both packs into dist/*.mcaddon."""
import json
import os
import subprocess
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PACKS = ["TelecomCraft_BP", "TelecomCraft_RP"]


def check_ui(ui_dir):
    """JSON UI rules learned the hard way (each one broke a playtest):
    * collection_name / collection_index only work on stack_panel/grid and their direct children
    * a '#' inside a quoted string in a binding expression starts a variable and breaks it"""
    import re
    bad = 0
    for f in sorted(os.listdir(ui_dir)):
        if not f.endswith(".json") or f.startswith("_"):
            continue
        data = json.load(open(os.path.join(ui_dir, f), encoding="utf-8"))

        def walk(name, ctrl, parent_type):
            nonlocal bad
            if not isinstance(ctrl, dict):
                return
            t = ctrl.get("type")
            if "collection_name" in ctrl and t not in ("stack_panel", "grid"):
                print(f"UI {f}: {name} has collection_name but is a {t}"); bad += 1
            if "collection_index" in ctrl and parent_type not in ("stack_panel", "grid"):
                print(f"UI {f}: {name} has collection_index but its parent is a {parent_type}"); bad += 1
            for b in ctrl.get("bindings", []):
                expr = b.get("source_property_name", "")
                for lit in re.findall(r"'([^']*)'", expr):
                    if "#" in lit:
                        print(f"UI {f}: {name} has '#' inside a string literal: {lit}"); bad += 1
            for child in ctrl.get("controls", []):
                for cname, cctrl in child.items():
                    walk(cname, cctrl, t)
        for name, ctrl in data.items():
            if name != "namespace":
                walk(name, ctrl, None)
    return bad


def main():
    subprocess.check_call([sys.executable, os.path.join(ROOT, "tools", "build_assets.py")])
    # every JSON file must parse
    bad = 0
    for pack in PACKS:
        for dp, _, files in os.walk(os.path.join(ROOT, "packs", pack)):
            for f in files:
                if f.endswith(".json"):
                    try:
                        json.load(open(os.path.join(dp, f), encoding="utf-8"))
                    except Exception as e:
                        print(f"invalid JSON: {os.path.join(dp, f)}: {e}")
                        bad += 1
    bad += check_ui(os.path.join(ROOT, "packs", "TelecomCraft_RP", "ui"))
    if bad:
        sys.exit(1)
    ver = json.load(open(os.path.join(ROOT, "packs", PACKS[0], "manifest.json")))["header"]["version"]
    vtext = ".".join(map(str, ver))
    for pack in PACKS:  # the version must be visible in the pack list, so players can tell which copy is active
        hdr = json.load(open(os.path.join(ROOT, "packs", pack, "manifest.json"), encoding="utf-8"))["header"]
        if hdr["version"] != ver or vtext not in hdr["name"]:
            print(f"{pack}: header version/name must show {vtext} (name is {hdr['name']!r})")
            sys.exit(1)
    os.makedirs(os.path.join(ROOT, "dist"), exist_ok=True)
    phase = "Alpha_" if ver[0] == 0 else ""
    out = os.path.join(ROOT, "dist", f"TelecomCraft_{phase}{'.'.join(map(str, ver))}.mcaddon")
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for pack in PACKS:
            base = os.path.join(ROOT, "packs", pack)
            for dp, _, files in os.walk(base):
                for f in sorted(files):
                    full = os.path.join(dp, f)
                    z.write(full, os.path.join(pack, os.path.relpath(full, base)))
    print(f"built {out} ({os.path.getsize(out) // 1024} KB)")


if __name__ == "__main__":
    main()
