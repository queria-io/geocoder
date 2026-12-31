"""Calibrate existing HPMS positions between labeled bridges at build time."""

import csv
import hashlib
import re
from bisect import bisect_left
from collections import defaultdict

from download import get, root

URL = "https://www.fhwa.dot.gov/bridge/nbi/2025/delimited/PR25.txt"
DIGEST = "5558477fb69596c4e7d988d4670334877854ebdb0df4bf87069be9293fbdceb7"


def degrees(value):
    # NBI coordinates have two implied decimals in the seconds field.
    n = int(value)
    return n // 1000000 + (n // 10000 % 100) / 60 + (n % 10000) / 360000


def label(row):
    match = re.fullmatch(
        r"PR[ -]*(\d+)\s+(\d+(?:\.\d+)?)\s*KM\.?",
        row["FACILITY_CARRIED_007"].strip("' ").upper(),
    )
    if (
        row["RECORD_TYPE_005A"] != "1"
        or not match
        or not row["ROUTE_NUMBER_005D"].isdigit()
        or int(match[1]) != int(row["ROUTE_NUMBER_005D"])
    ):
        return
    return "PR-" + str(int(match[1])), round(float(match[2]) * 10, 6)


def corrected(points, anchors, ticks, target):
    """Never extrapolate, choose among duplicate labels or switch municipios."""
    i = bisect_left(ticks, target)
    if not i or i == len(ticks) or ticks[i] == target:
        return
    lo, hi = ticks[i - 1], ticks[i]
    if len(anchors[lo]) != 1 or len(anchors[hi]) != 1:
        return
    a, first = anchors[lo][0]
    b, last = anchors[hi][0]
    if a >= b or first == last:
        return
    # Extend the original correction by at most one more 100 m sample.
    # Both bridges must support every step in the same direction.
    current = points[target]
    direction = 1 if a > lo else -1
    agreed = min((a - lo) * direction, (b - hi) * direction)
    new = current
    for step in (1, 2):
        if agreed < step:
            break
        candidate = points.get(target + direction * step)
        if not candidate or candidate["county"] != current["county"]:
            break
        new = candidate
    if new is current:
        return
    return dict(
        current,
        lat=new["lat"],
        lng=new["lng"],
        section=current["section"]
        + "|"
        + new["section"]
        + "|NBI2025:"
        + first
        + ":"
        + last,
    )


def main():
    path = get("pr-bridges-2025.csv", URL)
    if hashlib.sha256(path.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Review the NBI Puerto Rico snapshot")
    measures = root / "measures.csv"
    lines = defaultdict(dict)
    with measures.open() as f:
        for row in csv.DictReader(f):
            line = lines[row["route"]]
            k = int(row["tenth"])
            if k in line:
                raise ValueError("Overlapping HPMS measures")
            line[k] = row
    anchors = defaultdict(lambda: defaultdict(list))
    with path.open() as f:
        for row in csv.DictReader(f):
            key = label(row)
            if not key or key[0] not in lines:
                continue
            route, tick = key
            x, y = -degrees(row["LONG_017"]), degrees(row["LAT_016"])

            # Approximate local distance in metres at Puerto Rico's latitude.
            def distance(k, route=route, x=x, y=y):
                point = lines[route][k]
                return ((float(point["lng"]) - x) * 105800) ** 2 + (
                    (float(point["lat"]) - y) * 111200
                ) ** 2

            k = min(lines[route], key=distance)
            anchors[route][tick].append((k, row["STRUCTURE_NUMBER_008"].strip("' ")))
    with measures.open("w", newline="") as f:
        writer = csv.DictWriter(
            f, fieldnames=["route", "tenth", "city", "county", "lng", "lat", "section"]
        )
        writer.writeheader()
        for route, points in lines.items():
            ticks = sorted(anchors[route])
            for target, original in points.items():
                writer.writerow(
                    corrected(points, anchors[route], ticks, target) or original
                )


if __name__ == "__main__":
    main()
