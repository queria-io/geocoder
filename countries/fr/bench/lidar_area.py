"""Shared CRAIG department selection for plot planning and roof extraction."""

import sys
from pathlib import Path

areas = {"ain": "01", "allier": "03", "loire": "42", "puy": "63"}
flags = {"--" + name for name in areas}
selected = flags.intersection(sys.argv)
if len(selected) > 1:
    raise SystemExit("Select one department")
area = next(iter(selected), "--lidar")[2:]
craig = area in areas
dep = areas.get(area, "69")
folder = Path(".cache") / area
