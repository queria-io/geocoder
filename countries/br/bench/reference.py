"""Split a reviewed private panel. Never infer provenance from coordinates."""

import hashlib
import json
import re
import sys
from pathlib import Path


def digest(data):
    return hashlib.sha256(data).hexdigest()


def split(data, review):
    if (
        digest(data) != review["sha256"]
        or review["independent"] is not True
        or review["rights_checked"] is not True
        or not review["evidence_url"]
        or not review["lineage"]
        or not review["source"]
    ):
        raise ValueError("Incomplete or stale review")
    if set(review["lineage"]) & {
        "geonames-postal",
        "poa-eixos",
        "osm",
        "vendor-geocoder",
    }:
        raise ValueError("Ineligible lineage")
    groups = {}

    def root(x):
        while x != groups.setdefault(x, x):
            groups[x] = groups[groups[x]]
            x = groups[x]
        return x

    rows = []
    for line in data.splitlines():
        row = json.loads(line)
        if row["method"] not in {"field_gps", "survey", "orthophoto", "cadastre"}:
            raise ValueError("Unverified positioning")
        if (
            not row["record"]
            or not row["reference_point"]
            or not row["address"].strip()
            or not re.fullmatch("[0-9]{7}", row["code"])
            or not -34 <= row["latitude"] <= 6
            or not -74 <= row["longitude"] <= -28
        ):
            raise ValueError("Missing identity or invalid location")
        keys = [
            k + ":" + row[k]
            for k in ("site", "parcel", "building", "canonical_address")
            if row.get(k)
        ]
        if not row.get("site") or not row.get("canonical_address"):
            raise ValueError("Require stable site and canonical address identifiers")
        for key in keys[1:]:
            a, b = sorted((root(keys[0]), root(key)))
            groups[b] = a
        rows.append(
            (
                keys[0],
                {
                    **{
                        k: row[k]
                        for k in (
                            "record",
                            "address",
                            "kind",
                            "state",
                            "code",
                            "postal_code",
                            "latitude",
                            "longitude",
                            "method",
                            "reference_point",
                        )
                    },
                    "source": review["source"],
                },
            )
        )
    if not rows:
        raise ValueError("Empty reference panel")
    panels = {"dev": [], "check": []}
    for key, row in rows:
        val = digest(("br1:" + root(key)).encode())
        panels["check" if int(val[:2], 16) < 51 else "dev"].append(row)
    return panels


if __name__ == "__main__":
    panels = split(
        Path(sys.argv[1]).read_bytes(), json.loads(Path(sys.argv[2]).read_bytes())
    )
    for name, rows in panels.items():
        path = Path(".cache/reference-" + name + ".jsonl")
        body = "".join(json.dumps(r, sort_keys=True) + "\n" for r in rows).encode()
        path.write_bytes(body)
        print(name, len(rows), digest(body))
