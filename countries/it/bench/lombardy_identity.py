"""Distinguish civic resolution from recovery of an individual source door."""
from collections import Counter, defaultdict
import argparse
import json
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("panel", choices=["lombardy","valley","additions"], default="lombardy", nargs="?")
rows = json.loads(Path(f".cache/it-{parser.parse_args().panel}.json").read_bytes())
summary = defaultdict(Counter)
for row in rows:
    answers = row["answers"]
    for group in ("all",row["source"],row["kind"]):
        counts = summary[group]
        counts["n"] += 1
        if not answers:
            counts["unanswered"] += 1
            continue
        top = answers[0]
        if top["codes"]["municipality"] != row["code"]:
            counts["wrong_town"] += 1
        counts[top["match_level"]] += 1
        if len(answers)>1:
            counts["multiple"] += 1
        for k in [1,3,5]:
            counts[f"id_at_{k}"] += int(any(
                a["match_level"] == "address" and a["codes"]["municipality"] == row["code"]
                and a["source"]["id"] == row["input_id"] for a in answers[:k]))
print(json.dumps(summary,indent=2))
