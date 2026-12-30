"""Create no-CAP matching controls and report original point recovery."""
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path
import sys

cache = Path(".cache")
if "--verify" in sys.argv:
    summary = defaultdict(Counter)
    panel = "abbr" if "--abbreviated" in sys.argv else "romagna"
    for row in json.loads((cache/f"it-{panel}.json").read_bytes()):
        for group in ("all",row["code"],row["source"]):
            stats = summary[group]
            stats["n"] += 1
            answers = row["answers"]
            if not answers:
                stats["miss"] += 1
                continue
            stats[answers[0]["match_level"]] += 1
            stats["multiple"] += len(answers)>1
            for k in (1,3,5):
                stats[f"id_at_{k}"] += any(
                    a["match_level"]=="address" and a["codes"]["municipality"]==row["code"]
                    and a["source"]["id"]==row["input_id"] for a in answers[:k])
    print(json.dumps(summary,indent=2))
else:
    with (cache/"cities.csv").open() as f:
        names = {r["code"]:r["city"]+" "+r["province"] for r in csv.DictReader(f)}
    rows = []
    for view in ("uvs","faentina"):
        with (cache/(view+".csv")).open(newline="") as f:
            for r in csv.DictReader(f):
                civic = r["num"]+("/"+r["suffix"] if r["suffix"] else "")
                rows.append(dict(address=r["street"]+" "+civic+", "+names[r["code"]],
                                 input_id=r["id"],code=r["code"],source=view,
                                 kind="suffix" if r["suffix"] else "simple",
                                 lon=float(r["lon"]),lat=float(r["lat"])))
    (cache/"romagna.json").write_text(json.dumps(rows))
