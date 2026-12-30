"""Check street IDs independently of position. Input has no geometry."""
from collections import Counter
import json
from pathlib import Path
import sys


def verify(rows):
    counts = Counter()
    for row in rows:
        answers = row["answers"]
        counts["n"] += 1
        counts["answered"] += bool(answers)
        counts["multiple"] += len(answers)>1
        for a in answers:
            if a["match_level"]=="street" and a["coordinates_level"]!="locality":
                raise ValueError("Street without geometry returned a precise position")
            if a["match_level"]=="address":
                raise ValueError("Unexpected civic match")
        for k in (1,3,5):
            counts[f"id_at_{k}"] += any(
                a["match_level"]=="street" and a["codes"]["municipality"]==row["code"]
                and a["source"]["id"].partition(":")[0]==row["input_id"]
                for a in answers[:k])
    return counts


if __name__=="__main__":
    print(json.dumps([verify(json.loads(Path(p).read_bytes())) for p in sys.argv[1:]],indent=2))
