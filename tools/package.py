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
    if bad:
        sys.exit(1)
    ver = json.load(open(os.path.join(ROOT, "packs", PACKS[0], "manifest.json")))["header"]["version"]
    os.makedirs(os.path.join(ROOT, "dist"), exist_ok=True)
    out = os.path.join(ROOT, "dist", f"TelecomCraft_Alpha_{'.'.join(map(str, ver))}.mcaddon")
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
