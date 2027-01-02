"""Pair scored runs and emit counts only."""

import json, math, sys


def read(f):
    return json.load(open(f))


def metres(t, r):
    if not r:
        return float("inf")
    x = r[0]
    return math.floor(
        0.5
        + 6371000
        * math.pi
        / 180
        * math.hypot(
            (x["longitude"] - t["lon"])
            * math.cos(math.radians((t["lat"] + x["latitude"]) / 2)),
            x["latitude"] - t["lat"],
        )
    )


if __name__ == "__main__":
    truth, a, b = map(read, sys.argv[1:])
    assert len(truth) == len(a) == len(b)
    pairs = [(metres(t, x), metres(t, y)) for t, x, y in zip(truth, a, b)]
    print(
        dict(
            closer=sum(x > y for x, y in pairs),
            farther=sum(x < y for x, y in pairs),
            gained100=sum(x > 100 >= y for x, y in pairs),
            lost100=sum(y > 100 >= x for x, y in pairs),
        )
    )
