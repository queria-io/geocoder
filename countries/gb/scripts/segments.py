"""Resolve split OS Locator street names without assuming a numbering direction."""
from math import hypot, ceil


def centre(parts):
    # x, y, west, east, south, north, record
    if not 2 <= len(parts) <= 12:
        return
    west = min(p[2] for p in parts)
    east = max(p[3] for p in parts)
    south = min(p[4] for p in parts)
    north = max(p[5] for p in parts)
    span = ceil(hypot(east - west, north - south))
    if span > 1200:
        return
    # Require a connected chain of touching extents, not just nearby names.
    pending = list(parts)
    seen = [pending.pop()]
    for a in seen:
        for b in pending[:]:
            if max(a[2], b[2]) <= min(a[3], b[3]) and max(a[4], b[4]) <= min(a[5], b[5]):
                pending.remove(b)
                seen.append(b)
    if pending:
        return
    weights = [max(1, hypot(p[3] - p[2], p[5] - p[4])) for p in parts]
    x, y = (round(sum(w * p[i] for w, p in zip(weights, parts)) / sum(weights)) for i in (0, 1))
    return x, y, span, "SEG/" + "+".join(sorted(p[6][4:] for p in parts))
