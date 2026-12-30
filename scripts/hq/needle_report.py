"""Measure masked spruce interiors in diagnostic renders only. Requires ffmpeg and numpy."""
from pathlib import Path
import json
import sys

import numpy as np
from canopy_report import crop

REGIONS = {"tee": (340, 110, 140, 245), "fly2": (1260, 150, 320, 375)}


def coverage(rgb):
    r, g, b = rgb.astype(float).transpose(2, 0, 1)
    return np.minimum(r, b) - g > 40


def holes(mask, reference=None):
    """Four-connected voids completely enclosed by needles. Ignore crop edges."""
    seen = mask.copy()
    h, w = seen.shape
    sizes = []
    for y, x in zip(*np.where(~seen)):
        if seen[y, x]:
            continue
        seen[y, x] = True
        queue = [(int(y), int(x))]
        edge = False
        for i, j in queue:
            for a, b in ((i-1, j), (i+1, j), (i, j-1), (i, j+1)):
                if not (0 <= a < h and 0 <= b < w):
                    edge = True
                elif not seen[a, b]:
                    seen[a, b] = True
                    queue.append((a, b))
        if not edge:
            sizes.append((len(queue), sum(bool(reference[i, j]) for i, j in queue)
                          if reference is not None and len(queue) > 64 else 0))
    return sizes


def polygon(mask):
    """Convex envelope of pixel centres. For a group this includes gaps between trees."""
    points = []
    for y, row in enumerate(mask):
        xs = np.flatnonzero(row)
        if xs.size:
            points.extend([(int(xs[0]), y), (int(xs[-1]), y)])
    points = sorted(set(points))
    if len(points) < 3:
        return []

    def cross(a, b, c):
        return (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0])

    def chain(vertices):
        out = []
        for vertex in vertices:
            while len(out) >= 2 and cross(out[-2], out[-1], vertex) <= 0:
                out.pop()
            out.append(vertex)
        return out[:-1]

    return chain(points) + chain(reversed(points))


def hull_area(mask):
    hull = polygon(mask)
    return abs(sum(a[0]*b[1]-a[1]*b[0] for a, b in zip(hull, hull[1:] + hull[:1])))/2


def thirds(control, candidate):
    """Use the control outline for both measurements, including all open gaps."""
    hull = polygon(control)
    if not hull:
        raise ValueError("Empty crown envelope")
    y, x = np.indices(control.shape)
    inside = np.ones_like(control)
    for (a, b), (c, d) in zip(hull, hull[1:] + hull[:1]):
        inside &= (c-a)*(y-b) >= (d-b)*(x-a)
    rows = np.flatnonzero(inside.any(axis=1))
    values = []
    for group in np.array_split(rows, 3):
        values.append(float(candidate[group][inside[group]].mean()))
    return values


def measure(mask):
    gaps = [size for size, _ in holes(mask)]
    return dict(hull=hull_area(mask), pixels=int(mask.sum()), enclosed_area=int(mask.sum())+sum(gaps),
                small=sum(n <= 4 for n in gaps), large=sum(n > 64 for n in gaps))


def compare(control, candidate):
    base, test = measure(control), measure(candidate)
    if not base["small"] or not base["large"] or not base["hull"]:
        raise ValueError("Missing measurable control openings or silhouette")
    # Require the old large gaps to remain open in place. Counting new gaps
    # elsewhere would let a different set of holes pass.
    retained = sum(size-covered > 64 for size, covered in holes(control, candidate))
    return dict(small_reduction=1-test["small"]/base["small"],
                large_retained=retained/base["large"],
                envelope_change=test["hull"]/base["hull"]-1)


if __name__ == "__main__":
    control = {}
    for directory in sys.argv[1:]:
        for view, region in REGIONS.items():
            mask = coverage(crop(Path(directory), view, region))
            changes = compare(control[view], mask) if view in control else {}
            control.setdefault(view, mask)
            if view == "tee":
                changes["coverage_thirds"] = thirds(control[view], mask)
            print(json.dumps(dict(folder=directory, view=view, **measure(mask), **changes)))
