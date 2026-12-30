"""Attribute first-result errors to observable categories without exporting addresses."""
from collections import Counter
import json
from pathlib import Path
import re
import sys
import unicodedata

from score import distance

cache = Path(".cache")


def norm(text):
    decomposed = unicodedata.normalize("NFD",text.lower())
    return re.sub("[^a-z0-9]+"," ","".join(c for c in decomposed
                  if not unicodedata.combining(c))).strip()


def classify(name):
    rows = json.loads((cache/f"it-{name}.json").read_bytes())
    exact = Counter(r["address"] for r in rows)
    folded = Counter(norm(r["address"]) for r in rows)
    categories = Counter()
    outliers = Counter()
    for r in rows:
        answers = r["answers"]
        q = r["address"]
        if not answers:
            reason = "unanswered"
        elif answers[0]["codes"]["municipality"]!=r["code"]:
            reason = "wrong_municipality"
        elif answers[0]["match_level"]!="address":
            reason = "fallback_" + answers[0]["match_level"]
        elif answers[0]["source"]["id"]==r["input_id"]:
            continue
        elif exact[q]>1:
            reason = "duplicate_input"
        elif folded[norm(q)]>1:
            reason = "normalized_collision"
        else:
            reason = "other_civic"
        categories[reason] += 1
        if answers and distance(r,answers[0])>1000:
            outliers[reason] += 1
    return dict(mismatches=categories,over_1km=outliers)


if __name__=="__main__":
    print(json.dumps({p:classify(p) for p in sys.argv[1:] or ("parma","parma_order","palermo")},indent=2))
