"""Select predictions by rating ID without sending coordinates to the engines."""

import json
from pathlib import Path
import sys

sample, prefix = sys.argv[1:3]


def read(name):
    return json.loads(Path(name + ".json").read_bytes())


plots, roofs = read(sample), read(sample + "-roofs")
results = read(prefix + "-" + sample)
if len(results) != len(plots):
    raise ValueError("Unpaired predictions")
index = {x["id"]: (x["address"], p) for x, p in zip(plots, results)}
if len(index) != len(plots) or any(index[x["id"]][0] != x["address"] for x in roofs):
    raise ValueError("Rating unit mismatch")
Path(prefix + "-" + sample + "-roofs.json").write_text(
    json.dumps([index[x["id"]][1] for x in roofs])
)
