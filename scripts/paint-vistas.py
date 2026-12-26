#!/usr/bin/env python3
"""
Painted copies of the photographic far scenery, for the drawn look (Tecknat).

A photograph behind a drawn course reads as a poster hung behind a model: every leaf and ripple
is in it, and nothing in front of it has any. This flattens the picture into areas of even colour
with clean edges (mean shift), enlarged so that those edges stay sharp on the screen.

A photograph is also taken from among near things. Round a golf hole a maple or a cypress at the
photographer's elbow stood the height of a hill, and where the picture meets its mirror image the
tree at its edge stood as a pair of twins. FAR gives, for such a picture, the part of its width that
is far scenery only: that part alone is painted, and the game shows it more times round the horizon
(TURNS in src/modes/fantasy/course/drawnVista.ts) so that it keeps its proportions.

    pip install opencv-python-headless
    python3 scripts/paint-vistas.py                 # all of PHOTOGRAPHS
    python3 scripts/paint-vistas.py autumn-ridge    # one

Reads public/assets/vistas/<name>.webp, writes public/assets/vistas/painted/<name>.webp.
PHOTOGRAPHS is PAINTED in drawnVista.ts, and a picture in FAR has its TURNS there: keep them the same.
"""
import os
import sys

import cv2

PHOTOGRAPHS = [
    "autumn-ridge", "cliff-coast", "cypress-hills", "pacific",
    "old-heath", "links-dunes", "links-fields", "horse-golf",
]

# name: (from, to) as fractions of the picture's width
FAR = {
    "autumn-ridge": (0.385, 0.735),  # the far shore and the hills, between the maples on either hand
    "cliff-coast": (0.44, 0.79),    # the headlands and the surf, between the cypress and the near cliff
}

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "assets", "vistas")
os.makedirs(os.path.join(root, "painted"), exist_ok=True)

for name in sys.argv[1:] or PHOTOGRAPHS:
    picture = cv2.imread(os.path.join(root, name + ".webp"), cv2.IMREAD_COLOR)
    if picture is None:
        sys.exit(f"no picture: {name}")
    size = 2
    if name in FAR:
        width = picture.shape[1]
        picture = picture[:, round(FAR[name][0] * width):round(FAR[name][1] * width)]
        size = 3  # a part of the width is shown as wide as the whole was
    picture = cv2.resize(picture, None, fx=size, fy=size, interpolation=cv2.INTER_CUBIC)
    # spatial radius 11 px of the photograph, colour radius 42: leaves, ripples and grain go, a tree keeps its outline
    painted = cv2.pyrMeanShiftFiltering(picture, 11 * size, 42, maxLevel=2)
    out = os.path.join(root, "painted", name + ".webp")
    cv2.imwrite(out, painted, [cv2.IMWRITE_WEBP_QUALITY, 86])
    print(f"{name}: {painted.shape[1]}x{painted.shape[0]}, {os.path.getsize(out) // 1024} kB")
