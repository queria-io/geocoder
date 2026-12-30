"""Count missing and foreign survey candidates for repeated civic labels."""
from collections import Counter, defaultdict
import json
from pathlib import Path

from score import distance


def report(rows,limit=5):
    references = defaultdict(dict)
    for row in rows:
        references[row["address"]][row["input_id"]]=row
    groups = defaultdict(Counter)
    orders = {}
    for row in rows:
        expected = references[row["address"]]
        stats = groups[len(expected)]
        answers = row["answers"]
        ids = tuple(a["source"]["id"] for a in answers if a["match_level"]=="address"
                    and a["codes"]["municipality"]==row["code"])
        stats["rows"] += 1
        stats["first_correct"] += bool(ids) and ids[0]==row["input_id"]
        stats["within_limit"] += row["input_id"] in ids
        stats["missing_below_limit"] += len(set(ids)&expected.keys())<min(limit,len(expected))
        stats["extra_candidates"] += len(set(ids)-expected.keys())
        stats["multiple"] += len(answers)>1
        stats["inconsistent_order"] += ids!=orders.setdefault(row["address"],ids)
        if answers:
            stats["over100"] += distance(row,answers[0])>100
    return groups


if __name__=="__main__":
    print(json.dumps(report(json.loads(Path(".cache/it-messina.json").read_bytes())),indent=2))
