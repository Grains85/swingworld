#!/usr/bin/env python3
"""One set of menu pictures, for everyone: public/assets/menu/shared and public/assets/backdrops/shared.

Picks one motif per menu item from the kids/adult/original sets and gives them all the same light:
golden hour highlights, deep fairway-green shadows, the same exposure, neon tamed.
The golf courses are not here: their previews stay in kids/ and adult/.

    python3 scripts/grade-menu-art.py        (needs Pillow and numpy)
"""
import os
import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "assets")

# menu item -> the set its motif comes from ("" = the original, before the kids/adult versions)
CARDS = {
    "world": "", "fantasy-golf": "adult", "pony-world": "adult", "sports": "", "robot-zombie": "", "blocks": "",
    "pony": "", "runt-hagen": "", "knattecupen": "", "hopptavling": "", "galopplopp": "", "guldapplejakt": "", "ponnyspa": "",
    "football": "", "bandy": "", "hockey": "", "bowling": "", "dart": "", "bullseye": "", "duck-pond": "", "bubble-shooter": "", "mini-golf": "",
    "boss-battle": "", "hyper-rail": "", "train": "", "robotfaltet": "", "zombietaget": "", "tradgardskriget": "", "garden-3d": "", "garden-adventure": "",
    "crystal-front": "", "desert-marksman": "",
}
# sports and robots borrow the two sunset motifs from the cards: their own backdrops were grey and cold
BACKDROPS = {
    "world": "backdrops/adult", "fantasy-golf": "backdrops/adult", "pony-world": "backdrops/adult",
    "sports": "menu", "robot-zombie": "menu",
}

# a group card may borrow the picture of one of its games
BORROW = {"robot-zombie": "boss-battle"}
# dim rooms stay dim
EXPOSURE = {"dart": 0.24}

LUMA = np.array([0.2126, 0.7152, 0.0722])
SHADOW = np.array([0.060, 0.105, 0.080])     # deep fairway green
HIGHLIGHT = np.array([1.0, 0.90, 0.70])      # low sun


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def grade(img, mean, tint):
    a = np.asarray(img.convert("RGB")).astype(np.float64) / 255
    # the same exposure on every picture
    lo, hi = 0.62, 1.45
    for _ in range(12):
        mid = (lo + hi) / 2
        if ((a ** mid) @ LUMA).mean() > mean:
            lo = mid
        else:
            hi = mid
    a = a ** ((lo + hi) / 2)
    y = (a @ LUMA)[..., None]
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    chroma = a.max(-1) - a.min(-1)
    # blue, violet and pink are what break the set apart: hold those back, leave greens, golds and reds
    cool = smooth(0.02, 0.35, b - np.minimum(r, g))[..., None]
    a = y + (a - y) * (1 - 0.52 * cool)
    # fairways are properly green
    green = smooth(0.02, 0.25, g - np.maximum(r * 0.94, b))[..., None]
    a = y + (a - y) * (1 + 0.16 * green)
    # and nothing is neon
    a = y + (a - y) * (1 - 0.26 * smooth(0.45, 0.95, chroma))[..., None]
    # one light: green in the shadows, gold in the lights
    y = (a @ LUMA)[..., None]
    split = SHADOW + (HIGHLIGHT - SHADOW) * y
    split *= y / np.maximum((split @ LUMA)[..., None], 1e-4)
    a = a + (split - a) * tint
    a = a * np.array([1.035, 1.0, 0.93])
    # gentle vignette
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    d = np.hypot((xx / w - 0.5) * 1.05, yy / h - 0.48)
    a *= (1 - 0.14 * smooth(0.42, 0.78, d))[..., None]
    return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))


def main():
    for kind, items, mean, tint in (
        ("menu", {k: "menu/" + v for k, v in CARDS.items()}, 0.43, 0.17),
        ("backdrops", BACKDROPS, 0.46, 0.17),
    ):
        out = os.path.join(ROOT, kind, "shared")
        os.makedirs(out, exist_ok=True)
        for name, src in items.items():
            motif = BORROW.get(name, name) if kind == "menu" else name
            img = Image.open(os.path.join(ROOT, src, motif + ".webp"))
            grade(img, EXPOSURE.get(name, mean), tint).save(os.path.join(out, name + ".webp"), quality=84, method=6)
        print(kind, len(items))


if __name__ == "__main__":
    main()
