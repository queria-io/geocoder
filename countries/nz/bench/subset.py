"""Project paired predictions onto a roof cohort and its Photon panel."""
import json
import sys
from pathlib import Path


def read(path):
    return json.loads(Path(path).read_bytes())


sample, results, prefix = sys.argv[1:]
rows = read(sample + ".json")
predictions = read(results)
indices = read(sample + "-indices.json")
roofs = read(sample + "-roofs.json")
plots = read(sample + "-plots.json")
if len(predictions) != len(rows) or len(indices) != len(roofs) or len(roofs) != len(plots):
    raise ValueError("Unpaired inputs")
selected = []
eligible = []
for i, roof, plot in zip(indices, roofs, plots):
    if plot != rows[i] or (roof["id"], roof["address"]) != (plot["id"], plot["address"]):
        raise ValueError("Selection drift")
    selected.append(predictions[i])
    if -40 < roof["lat"] < -39 and 173 <= roof["lon"] < 175:
        eligible.append(roof)
Path(prefix + "-selected.json").write_text(json.dumps(selected))
Path(prefix + "-eligible.json").write_text(json.dumps(eligible))
