"""Flag implausible GPU counters without filtering any frame from wall timing."""
import json
import math
from pathlib import Path
import sys


def audit(rows):
    if not rows or any(len(row) < 3 or row[-1] != 1 for row in rows):
        raise ValueError('Missing or unfocused frames')
    wall = [row[0] for row in rows]
    gpu = [row[1] for row in rows]
    if not all(math.isfinite(x) and x > 0 for x in wall + gpu):
        raise ValueError('Expected positive finite timings')
    duration = math.fsum(wall)
    gpu_total = math.fsum(gpu)
    # This is a conservative warning about GPU attribution only. Allow
    # asynchronous readings to cross the beginning and end of the window.
    suspect = gpu_total > 2 * duration
    return dict(frames=len(rows), wall_ms=round(duration, 3), gpu_ms=round(gpu_total, 3),
                late=sum(t > 1000 / 60 for t in wall), suspect_gpu=suspect)


def main(paths):
    if not paths:
        raise ValueError('Supply motion.json or fixed-view .png.json files')
    failed = False
    for path in paths:
        rows = json.loads(Path(path).read_text())['rows']
        if isinstance(rows, dict):
            rows = rows['continuous']
        result = audit(rows)
        print(json.dumps(dict(file=Path(path).name, **result)))
        failed |= result['suspect_gpu']
    return int(failed)


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
