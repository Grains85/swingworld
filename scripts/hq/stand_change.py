"""Triage changes in the right tee woodland. No quality or release verdict."""
import argparse
import json
from pathlib import Path
import re
import numpy as np
from canopy_report import crop


def area(folder):
    rgb = crop(folder, 'tee', (1248, 0, 672, 476))
    return rgb.reshape(119, 4, 168, 4, 3).mean(axis=(1, 3))


def compare(control, repeat, candidate, log=''):
    def movement(rgb):
        return float((np.abs(rgb.astype(float)-control).mean(axis=2) > 10).mean())

    counts = re.findall(r'\[HQ_STAND\] knoll=\S+ added=(\d+)', log)
    added = sum(map(int, counts)) if counts else None
    noise = movement(repeat)
    effect = movement(candidate)
    reason = None
    if added == 0:
        reason = 'no instances placed'
    elif effect <= max(3*noise, .01):
        reason = 'inspect placement and occlusion'
    return dict(control_fraction=noise, changed_fraction=effect,
                added=added, investigate=reason)


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('control', type=Path)
    args.add_argument('repeat', type=Path)
    args.add_argument('candidate', type=Path)
    args.add_argument('--log', type=Path)
    opts = args.parse_args()
    result = compare(area(opts.control), area(opts.repeat), area(opts.candidate),
                     opts.log.read_text() if opts.log else '')
    print(json.dumps(result))
    if result['investigate']:
        raise SystemExit(1)
