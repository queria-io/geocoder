"""Aggregate paired differences from two offline runs of an identical panel."""
from collections import Counter
import json
from pathlib import Path
import sys

from score import distance, score


def error(row):
    return distance(row, row["answers"][0]) if row["answers"] else float("inf")


def compare(before, after):
    change = Counter()
    for a, b in zip(before, after, strict=True):
        if {k:v for k,v in a.items() if k != "answers"} != {k:v for k,v in b.items() if k != "answers"}:
            raise ValueError("Input mismatch")
        x, y = error(a), error(b)
        change["closer" if y < x else "farther" if y > x else "unchanged"] += 1
    return dict(before=score(before), after=score(after), paired=change)


if __name__ == "__main__":
    old, new = [json.loads(Path(p).read_bytes()) for p in sys.argv[1:]]
    result = {"all": compare(old, new)}
    for kind in sorted({r["kind"] for r in old}):
        result[kind] = compare(*[[r for r in rows if r["kind"] == kind] for rows in (old,new)])
    print(json.dumps(result, indent=2))
