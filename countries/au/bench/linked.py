"""Audit exact and alias-linked identity on the private spelling panel."""
import json
import sys
from collections import Counter
from pathlib import Path

import duckdb


def audit(samples, results, links):
    totals = Counter()
    for sample, row in zip(samples, results, strict=True):
        if sample["suite"] != "spelling" or sample["input"] != row["address"]:
            raise ValueError("Expected ordered spelling predictions")
        if not row["results"]:
            totals["unanswered"] += 1
            continue
        evidence = row["results"][0]["evidence"]
        if row["results"][0].get("method") == "interpolation":
            totals["interpolation"] += 1
            continue
        pid = evidence["address_detail_pid"]
        if row["results"][0].get("match_level") == "parent_site":
            totals["parent_site"] += 1
        elif evidence["alias"]:
            if pid not in links:
                raise ValueError("Alias missing from relationship data")
            totals["linked" if links[pid] == sample["id"] else "other_alias"] += 1
        else:
            totals["exact" if pid == sample["id"] else "other_principal"] += 1
    return dict(totals)


if __name__ == "__main__":
    panel, log, folder = map(Path, sys.argv[1:])
    predictions = [json.loads(line) for line in log.read_text().splitlines()]
    ids = [r["results"][0]["evidence"]["address_detail_pid"]
           for r in predictions if r["results"] and r["results"][0]["evidence"].get("alias")]
    records = duckdb.execute("""
        select alias_pid, principal_pid from read_parquet(?)
        where alias_pid in (select unnest(?::varchar[]))
    """, [str(folder / "part-*.parquet"), ids]).fetchall()
    if len(records) != len(dict(records)) or any(not pid for _, pid in records):
        raise ValueError("Invalid alias mapping")
    print(json.dumps(audit(json.loads(panel.read_text()), predictions, dict(records)), indent=2))
