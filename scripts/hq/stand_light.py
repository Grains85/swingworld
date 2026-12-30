"""Fixed summer tee camera. Flag local exposure shifts without scoring art."""
import json
from pathlib import Path
import sys

import numpy as np
from canopy_report import crop

# Fractional bounds from the art review, measured on the game frame only.
REGIONS = {"tee": (.18, .62, .60, .88), "fairway": (.32, .32, .54, .41),
           "right_crown": (.72, .18, .96, .34), "shore": (.09, .44, .89, .49)}


def measure(rgb):
    h, w, _ = rgb.shape
    result = {}
    for key, (x, y, u, v) in REGIONS.items():
        patch = rgb[round(y*h):round(v*h), round(x*w):round(u*w)]
        low, med, high = np.percentile(patch @ [.2126, .7152, .0722], [10, 50, 90])
        result[key] = dict(median=float(med), spread=float(high-low))
    return result


def compare(before, after):
    changes = {}
    for region in ('tee', 'fairway'):
        base = before[region]['median']
        if base <= 0:
            raise ValueError(f'No reference light on {region}')
        changes[region] = 100*(after[region]['median']-base)/base
    return dict(change_percent=changes,
                within_five_percent=all(abs(v) <= 5+1e-10 for v in changes.values()),
                regions=after)


if __name__ == '__main__':
    if len(sys.argv) < 3:
        raise SystemExit('usage: stand_light.py CONTROL CANDIDATE ...')

    def read(name):
        return measure(crop(Path(name), 'tee', (0, 0, 1920, 1080)))

    control = read(sys.argv[1])
    for name in sys.argv[2:]:
        print(json.dumps(dict(candidate=Path(name).name, **compare(control, read(name)))))
