"""Summarize within-review changes for a shared reference set and prompt."""
import argparse
import csv
from decimal import Decimal
import json
from pathlib import Path
import re
from statistics import median
import sys


def scores(text):
    for line in text.splitlines():
        cells = [s.strip().strip("*") for s in line.strip("|").split("|")]
        if len(cells) >= 3 and cells[0].lower() == "overall":
            return Decimal(cells[1]), Decimal(cells[2])
    match = re.search(r"Previous build:? +([0-9.]+)/10 · Candidate:? +([0-9.]+)/10", text)
    if not match:
        raise ValueError("Missing overall scores, inspect original report")
    return tuple(map(Decimal, match.groups()))


VIEWS = ("Tee", "Flyover", "Ball in rough", "Green")


def view_deltas(report):
    """Read paired camera scores only, failing closed on unknown layouts."""
    rows = {}
    for line in report.splitlines():
        if not line.startswith("|"):
            continue
        name, *values = [c.strip().strip("*") for c in line.strip("|").split("|")]
        rows.setdefault(name, values)
    if all(k in rows for k in VIEWS):
        pairs = [rows[k][:2] for k in VIEWS]
    elif rows.get("Category") == ["Tee", "Flyover", "Rough", "Green"]:
        if "View score" in rows:
            pairs = [cell.split("→") for cell in rows["View score"]]
        else:
            pairs = list(zip(rows.get("Previous, frames 7–10", []),
                             rows.get("Candidate, frames 11–14", []), strict=True))
    else:
        raise ValueError("Unknown camera labels")
    if len(pairs) != 4 or any(len(pair) != 2 for pair in pairs):
        raise ValueError("Incomplete camera comparison")
    result = []
    for old, new in pairs:
        a, b = Decimal(old), Decimal(new)
        if not (0 <= a <= 10 and 0 <= b <= 10):
            raise ValueError("Invalid camera score")
        result.append(b-a)
    return result


def group(meta):
    paths = meta["images"]
    if len(paths) != 15:
        raise ValueError("Expected 6 references, 4 control, 4 candidate and a concept")
    return (meta["backend"], meta["requested_model"], meta["prompt"],
            paths[:10], paths[14], [Path(p).name for p in paths[10:14]])


def collect(directory, anchor, stop):
    def read(path):
        return json.loads(path.read_text())
    key = group(read(directory / (anchor + "review.json")))
    rows = []
    for path in directory.glob("*review.json"):
        data = read(path)
        if len(data.get("images", [])) != 15 or group(data) != key or data["time"] > stop:
            continue
        control, candidate = scores(path.with_suffix(".txt").read_text())
        if not (0 <= control <= 10 and 0 <= candidate <= 10):
            raise ValueError(path.name)
        rows.append((data["time"], path.name[:-11], control, candidate, candidate-control))
    return sorted(rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("anchor")
    parser.add_argument("--through", help="Last review name, inclusive")
    parser.add_argument("--views", action="store_true", help="Append per-view changes")
    args = parser.parse_args()
    stop = "9999" if not args.through else json.loads(
        (args.directory / (args.through+"review.json")).read_text())["time"]
    rows = collect(args.directory, args.anchor, stop)
    if not rows:
        raise ValueError("No matching data")
    base = [v[2] for v in rows]
    changes = [v[4] for v in rows]
    print(f"n={len(rows)} control={min(base)}..{max(base)} median={median(changes)} "
          f"gains={sum(d>0 for d in changes)} ties={changes.count(0)} "
          f"losses={sum(d<0 for d in changes)} best={max(changes)}", file=sys.stderr)
    writer = csv.writer(sys.stdout)
    header = ["time", "trial", "control", "candidate", "delta"]
    if args.views:
        header.extend(VIEWS)
        rows = [(*r, *view_deltas((args.directory / (r[1]+"review.txt")).read_text())) for r in rows]
    writer.writerow(header)
    writer.writerows(rows)


if __name__ == "__main__":
    main()
