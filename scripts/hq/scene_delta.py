"""Measure the footprint of a change at two scales. This is not a quality score."""
import json
from pathlib import Path
import sys

import numpy as np
from canopy_report import crop


def footprint(before, after, size):
    """Fraction of tiles with mean colour change >10, ignoring sub-tile flicker."""
    if before.shape != after.shape or before.ndim != 3 or before.shape[2] != 3:
        raise ValueError("Expected matching RGB frames")
    h, w, _ = before.shape
    if size <= 0 or h % size or w % size:
        raise ValueError("Tile size must divide both dimensions")
    delta = after.astype(np.float32) - before
    blocks = delta.reshape(h // size, size, w // size, size, 3)
    rgb = blocks.mean(axis=(1, 3))
    return float((np.abs(rgb).mean(axis=2) > 10).mean())


def compare(base, candidate):
    for view in ("tee", "fly2", "green", "roughball"):
        frames = [crop(folder, view, (0, 0, 1920, 1080)) for folder in (base, candidate)]
        yield dict(view=view, **{f"fraction_{n}px": footprint(*frames, n) for n in (8, 40)})


if __name__ == "__main__":
    for row in compare(*map(Path, sys.argv[1:])):
        print(json.dumps(row))
