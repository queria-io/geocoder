"""Exercise parity, direction, duplicate ranges and long roads without real data."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from roads import estimate


def project(h, start=6, end=2, x=4.003, duplicates=1):
    source = (start, end, [(4, 50), (x, 50)], 7, "digest", "left")
    return estimate(
        {("t", "z", "example"): [source] * duplicates}, "t", "z", "Example", h
    )


assert project("6")["line"] == [50, 4.0005]
assert project("2")["line"] == [50, 4.0025]
assert project("6", 2, 6)["line"] == [50, 4.0025]
assert project("4", 4, 4)["line"] == [50, 4.0015]
assert project("6", x=4.03)["fallback"]
assert project("6", x=4.03)["line"] == [50, 4.015]
assert not project("3") and not project("8") and not project("4", duplicates=2)
assert not project("4", x=4)
