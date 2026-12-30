"""Geometric checks without reference addresses. Run with PYTHONPATH=scripts."""

import numpy as np
import shapely as sh
from lines import samples, to_grid

line = sh.LineString([(500000, 4100000), (500200, 4100000), (500200, 4100200)])
far = sh.LineString([(500000, 4100000), (503000, 4100000)])
mixed = sh.GeometryCollection([line, sh.Point(500100, 4100100)])
rows = list(
    samples(np.array([line, far, mixed, sh.LineString(), sh.Point(500100, 4100100)]))
)
assert [row[0] for row in rows] == [0, 2]
for _, lat, lon, radius in rows:
    assert 0 < radius <= 1000
    x, y = to_grid.transform(lon / 1e6, lat / 1e6)
    assert line.distance(sh.Point(x, y)) < 0.1
