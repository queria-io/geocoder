"""Resume a nationwide sweep. Run sections.py to verify all cached pages offline."""

import csv
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import roads
from ign_access import blocked


def page(pair):
    dep, offset, total = pair
    path = roads.root / f"{dep}-{offset}.json"
    if blocked.exists():
        return False
    if path.exists() and path.with_suffix(".meta").exists():
        return True
    try:
        result = roads.get(dep, offset, 5000)
        if int(result["numberMatched"]) != total or len(result["features"]) != min(
            5000, total - offset
        ):
            raise ValueError("Changed release")
        print(dep, offset, total, flush=True)
        return True
    except Exception as exc:
        print(
            "error", dep, offset, getattr(exc, "code", type(exc).__name__), flush=True
        )
        return False


def pending():
    for row in csv.DictReader(Path(".cache/sources.csv").read_text().splitlines()):
        dep = row["department"]
        meta = roads.root / f"{dep}-0.meta"
        if blocked.exists():
            return
        if not meta.exists():
            roads.get(dep, 0, 5000)
        total = int(json.loads(meta.read_text())["matched"])
        for offset in range(5000, total, 5000):
            yield (dep, offset, total)


if __name__ == "__main__":
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(page, pending()))
    if blocked.exists() or not all(results):
        raise SystemExit(1)
