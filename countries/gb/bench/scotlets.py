"""Synthetic format checks, run from countries/gb after installing build dependencies."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from housing import clean
from scotlets import FIELDS, label_for


def parse(line, second="NA", third="NA", town="Sampleton"):
    return label_for(dict(zip(FIELDS, [line, second, third, town])), "XX11AA", clean)


assert parse("1F1", "12 Example Lane", "North Sample") == (
    "1F1 12 EXAMPLE LANE NORTH SAMPLE SAMPLETON",
    True,
)
assert parse("Flat 2", "12 Example Lane")[0].startswith("FLAT 2 12 ")
assert parse("NA", "12A", "Example Lane")[0] == "12A EXAMPLE LANE SAMPLETON"
assert parse("12/3 Example Lane")[0].startswith("12/3 ")
assert parse("12, Example Lane, Sampleton, XX1 1AA", town="NA") == (
    "12 EXAMPLE LANE SAMPLETON",
    False,
)
assert not parse("12 Example Lane, XX1 2BB")
assert not parse("12", "NA", "NA")[1]
assert not parse("Adjacent to 12 Example Lane")
assert not parse("NA")
