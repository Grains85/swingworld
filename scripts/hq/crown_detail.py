"""Fixed crown interiors in Autumn Ridge summer captures, at 1920x1080.

Log-luminance contrast at branch and leaf scales is insensitive to uniform
multiplication. Blue sky fraction is only an RGB proxy, not a coverage mask.
"""
import json
from pathlib import Path
import sys

import numpy as np
from canopy_report import crop

REGIONS = {
    "tee": (1450, 85, 365, 168),
    "fly2": (1590, 92, 255, 300),
    "green": (170, 85, 395, 205),
}


def blur(a, sigma):
    pad = int(np.ceil(3*sigma))
    weights = np.exp(-.5*(np.arange(-pad, pad+1)/sigma)**2)
    weights /= weights.sum()
    for axis in (0, 1):
        a = np.apply_along_axis(
            lambda row: np.convolve(np.pad(row, pad, "reflect"), weights, "valid"),
            axis, a,
        )
    return a


def metrics(rgb):
    rgb = rgb.astype(float)
    raw = rgb @ [.2126, .7152, .0722]
    if raw.max() == raw.min():
        raise ValueError("No detail in sample")
    lum = np.log(np.maximum(raw.mean()*.01, raw))
    fine = (lum-blur(lum, 1.5)).std()
    band = (blur(lum, 4)-blur(lum, 24)).std()
    r, g, b = rgb.transpose(2, 0, 1)
    return dict(ratio=float(band/fine), fine=float(fine),
                sky=float(np.mean((b > r+20) & (b > g))))


if __name__ == "__main__":
    if len(sys.argv) < 3:
        raise SystemExit("usage: crown_detail.py CONTROL CANDIDATE ...")
    for view, region in REGIONS.items():
        control = metrics(crop(Path(sys.argv[1]), view, region))
        for folder in map(Path, sys.argv[2:]):
            sample = metrics(crop(folder, view, region))
            print(json.dumps(dict(view=view, candidate=folder.name, baseline=control,
                                  sample=sample, relative=sample["ratio"]/control["ratio"])))
