"""Estimate substrate visibility in two fixed roughball crops, using keyed captures."""
import json
from pathlib import Path
import sys

import numpy as np

from canopy_report import crop


REGIONS = ((840, 700, 270, 280), (400, 800, 170, 200))


def key_fraction(rgb, threshold):
    """Count magenta bleed at a specified threshold, including shaded pixels."""
    if rgb.ndim != 3 or rgb.shape[2] != 3 or rgb.size == 0:
        raise ValueError("Expected non-empty RGB")
    r, g, b = rgb.astype(float).transpose(2, 0, 1)
    return float(np.mean(np.minimum(r, b) - g > threshold))


def compare(control, candidate):
    if control.shape != candidate.shape:
        raise ValueError("Mismatched crops")
    result = {}
    for threshold in (10, 30, 50):
        before = key_fraction(control, threshold)
        after = key_fraction(candidate, threshold)
        if threshold == 30 and not before:
            raise ValueError("Control has no visible key. Check material and view.")
        result[threshold] = dict(before=before, after=after,
                                 reduction=1 - after / before if before else None)
    return result


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("usage: rough_cover.py CONTROL_KEY_FOLDER CANDIDATE_KEY_FOLDER")
    for rect in REGIONS:
        frames = [crop(Path(folder), "roughball", rect) for folder in sys.argv[1:]]
        print(json.dumps(dict(rect=rect, estimates=compare(*frames))))
