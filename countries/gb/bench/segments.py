"""Run from countries/gb with python bench/segments.py."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from segments import centre


def part(a, b):
    return ((a + b) // 2, 0, a, b, 0, 0, "LOC/a/" + str(a + 1))


left = part(0, 200)
right = part(200, 600)
assert centre([left, right]) == (300, 0, 600, "SEG/a/1+a/201")
assert centre([right, left]) == centre([left, right])
assert centre([right, part(601, 800)]) is None
assert centre([left, right, part(600, 1201)]) is None
assert centre([left]) is None
assert centre([left] * 13) is None
assert centre([left, part(600, 800), right])[:3] == (400, 0, 800)
