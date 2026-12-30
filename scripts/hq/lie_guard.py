"""Flag material or ball visibility regressions in the fixed summer rough view."""
import json
from pathlib import Path
import re
import argparse

from canopy_report import crop


DEFAULT_MATERIAL = 'MID_M_PressedSod'


def active(log, mesh, material=DEFAULT_MATERIAL, families=()):
    shots = list(re.finditer(r'^roughball \{', log, re.M))
    if len(shots) != 1:
        raise ValueError('Need one roughball view')
    prefix = log[:shots[0].start()]
    earlier = prefix.rsplit('Captured:', 1)[-1]
    if families:
        # Meshes load once at startup, patch counts change at each camera.
        expected = [family + letter for family in families for letter in 'ABCD']
        loaded = re.findall(r'\[HQ_STAND\] rooted=(\S+)', prefix)
        if sorted(loaded) != sorted(expected):
            raise ValueError(f'Unexpected local grass meshes: {loaded}')
        if len(families) > 2:
            raise ValueError('Only one or two local tiers supported')
    fps = re.findall(r'\[HQ_FPS\] hole=(\S+)', earlier)
    if not fps or fps[-1] != 'autumn-ridge/1/summer/day/yellow':
        raise ValueError('Wrong hole or season')
    match = list(re.finditer(
        r'\[HQ_STAND\] bending patches=(\d+) material=(\S+)|'
        r'\[HQ_GRASS_COUNT\] mesh=(\S+) total=(\d+) a=(\d+) b=(\d+) c=(\d+) '
        r'far=(\d+) center=\(([^,]+),([^)]+)\)', earlier))
    if len(match) < 2 or match[-2][1] is None or match[-1][3] != mesh:
        raise ValueError('Missing paired grass records for expected mesh')
    bending, field = match[-2:]
    if not re.fullmatch(re.escape(material) + '_[0-9]+', bending[2]) or int(bending[1]) < 1:
        raise ValueError('Missing bending patches or wrong material')
    if len(families) == 2:
        dense = re.findall(r'\[HQ_STAND\] dense=(\d+)', earlier[:bending.start()])
        if not dense or not 0 < int(dense[-1]) < int(bending[1]):
            raise ValueError('Both local tiers must have active patches')
    counts = [int(field[i]) for i in range(5, 9)]
    if not min(counts) or sum(counts) != int(field[4]):
        raise ValueError('Missing grass variants')
    if not (abs(float(field[9]) + 85.65) <= .051 and abs(float(field[10]) + 428.5) <= .051):
        raise ValueError('Wrong grass centre')
    return [int(bending[1]), *counts]


def ball(rgb):
    if rgb.shape != (80, 80, 3):
        raise ValueError('Unexpected crop')
    hi = rgb.max(2)
    lo = rgb.min(2)
    mask = (lo > 120) & ((hi - lo) < 42)
    seen = set()
    todo = [(40, 40)]
    while todo:
        y, x = todo.pop()
        if not (0 <= y < 80 and 0 <= x < 80 and mask[y, x]) or (y, x) in seen:
            continue
        seen.add((y, x))
        todo.extend(((y, x + 1), (y, x - 1), (y + 1, x), (y - 1, x)))
    if not seen:
        raise ValueError('Ball centre obscured')
    return len(seen)


def check(control, trial, mesh, material=DEFAULT_MATERIAL, families=()):
    result = []
    for folder, label in [(control, 'SM_SodA'), (trial, mesh)]:
        args = (material, families) if folder == trial else ()
        counts = active(folder.with_suffix('.log').read_text(), label, *args)
        n = ball(crop(folder, 'roughball', (920, 500, 80, 80)))
        result.append(dict(run=folder.name, patches=counts, connected_pixels=n))
    if result[0]['patches'] != result[1]['patches']:
        raise ValueError('Grass placement count changed')
    print(json.dumps(result))
    if result[1]['connected_pixels'] < result[0]['connected_pixels']:
        raise ValueError('Fewer connected ball pixels. Inspect before review.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('control', type=Path)
    parser.add_argument('trial', type=Path)
    parser.add_argument('mesh')
    parser.add_argument('--material', default=DEFAULT_MATERIAL)
    parser.add_argument('--family', dest='families', action='append', default=[],
                        help='Expected local mesh prefix, with A-D variants. Repeat for two tiers.')
    check(**vars(parser.parse_args()))
