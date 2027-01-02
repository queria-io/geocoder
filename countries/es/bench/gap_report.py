"""Summarize changes and residual errors without exposing individual queries."""

import json
from collections import Counter
from pathlib import Path
from score import distance


def report(panel, baseline):
    stats = Counter()
    refs, before, after = (
        json.loads(Path(f".cache/{panel}{suffix}.json").read_text())
        for suffix in ("", "-" + baseline, "-output")
    )
    for ref, a, b in zip(refs, before, after, strict=True):
        assert ref["id"] == a["id"] == b["id"]
        old, new = a["results"], b["results"]
        stats["changed_rows"] += a != b
        stats["changed_first"] += old[:1] != new[:1]
        if not new:
            stats["unanswered"] += 1
            continue
        error = distance(ref, new[0])
        previous = distance(ref, old[0]) if old else None
        for k in (1, 3, 5):

            def hit(results):
                return any(
                    r["codes"]["ine_mun"] == ref["ine_mun"] and distance(ref, r) <= 100
                    for r in results[:k]
                )

            stats[f"gain_top{k}"] += hit(new) and not hit(old)
            stats[f"loss_top{k}"] += hit(old) and not hit(new)
        if error > 1000:
            stats["far_" + new[0]["coordinates_level"]] += 1
            stats["far_changed"] += new[0] != old[0] if old else 1
        if previous is not None and previous <= 100 < error:
            stats["regressed_" + ref["ine_mun"][:2]] += 1
            stats["regressed_over250"] += error > 250
            stats["regressed_over1000"] += error > 1000
    return stats


if __name__ == "__main__":
    import sys

    print(json.dumps({p: report(p, sys.argv[1]) for p in sys.argv[2:]}, indent=2))
