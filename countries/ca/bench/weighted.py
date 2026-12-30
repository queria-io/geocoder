"""Post-stratify diagnostic round trips. Never estimate residential accuracy here."""
import csv
import json
import sys
from pathlib import Path

pop = {row["region"]: int(row["population"]) for row in csv.DictReader(open(sys.argv[1]))}
for tag in sys.argv[2:]:
    data = json.loads((Path(".cache") / (tag + ".json")).read_text())
    for suffix in ["", "/civic", "/mail"]:
        groups = [data[r + suffix] for r in pop]
        print(tag, suffix or "both", sum(x["n"] for x in groups))
        for metric in ["answered", "city", "number", "within100", "over1000"]:
            def rate(row):
                return row[metric] / row["n"] if metric == "answered" else row[metric]["all"]

            print(metric, sum(rate(x) for x in groups) / len(groups),
                  sum(n * rate(x) for n, x in zip(pop.values(), groups)) / sum(pop.values()))
