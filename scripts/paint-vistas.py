#!/usr/bin/env python3
"""
Painted copies of the photographic far scenery, for the drawn look (Tecknat).

A photograph behind a drawn course reads as a poster hung behind a model: every leaf and ripple
is in it, and nothing in front of it has any. This flattens the picture into areas of even colour
with clean edges (mean shift), at twice the size so that those edges stay sharp on the screen.

    pip install opencv-python-headless
    python3 scripts/paint-vistas.py                 # all of PHOTOGRAPHS
    python3 scripts/paint-vistas.py autumn-ridge    # one

Reads public/assets/vistas/<name>.webp, writes public/assets/vistas/painted/<name>.webp.
The list is the one in src/modes/fantasy/course/drawnVista.ts (PAINTED): keep the two the same.
"""
import os
import sys

import cv2

PHOTOGRAPHS = [
    "autumn-ridge", "pebble-beach", "monterey", "pacific",
    "st-andrews", "links-dunes", "links-fields", "horse-golf",
]

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "assets", "vistas")
os.makedirs(os.path.join(root, "painted"), exist_ok=True)

for name in sys.argv[1:] or PHOTOGRAPHS:
    picture = cv2.imread(os.path.join(root, name + ".webp"), cv2.IMREAD_COLOR)
    if picture is None:
        sys.exit(f"no picture: {name}")
    picture = cv2.resize(picture, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
    # spatial radius 22 px, colour radius 42: leaves, ripples and grain go, a tree keeps its outline
    painted = cv2.pyrMeanShiftFiltering(picture, 22, 42, maxLevel=2)
    out = os.path.join(root, "painted", name + ".webp")
    cv2.imwrite(out, painted, [cv2.IMWRITE_WEBP_QUALITY, 86])
    print(f"{name}: {painted.shape[1]}x{painted.shape[0]}, {os.path.getsize(out) // 1024} kB")
