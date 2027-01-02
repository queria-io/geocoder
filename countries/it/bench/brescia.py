"""Street recognition only. No distance credit for the municipal seat."""
import csv
import json
from pathlib import Path
import sys

cache = Path(".cache")
with (cache/"k2xa-yjg3.csv").open(newline="") as f:
    inputs = [dict(address=r["classe_toponimo"]+" "+r["nome_toponimo"]+", Brescia BS",
                   expected=r["codice_toponimo"]) for r in csv.DictReader(f)]
if len(sys.argv)==1:
    (cache/"brescia.json").write_text(json.dumps(inputs))
else:
    report = dict(n=len(inputs),municipality=0,street=0,top_id=0,wrong_level=0,changed_position=0)
    old = json.loads((cache/"before-brescia.json").read_bytes())
    new = json.loads((cache/"it-brescia.json").read_bytes())
    for query,a,b in zip(inputs,old,new,strict=True):
        assert a["address"] == b["address"] == query["address"]
        original,hit = a["answers"][0],b["answers"][0]
        report["municipality"] += hit["codes"]["municipality"]=="017029"
        report["street"] += hit["match_level"]=="street"
        report["top_id"] += hit["source"]["id"].split(":")[0]==query["expected"]
        report["wrong_level"] += hit["coordinates_level"]!=original["coordinates_level"]
        report["changed_position"] += any(hit[k]!=original[k] for k in ("latitude","longitude"))
    print(json.dumps(report,indent=2))
