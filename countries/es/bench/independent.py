"""Group a manually audited external reference. Never read this from the build."""

from pathlib import Path
import csv
import hashlib
import json
import re
import sys


def digest(data):
    return hashlib.sha256(data).hexdigest()


def split(records):
    # Linked components keep alternate spellings, buildings on one parcel and
    # multiple entrances together, even when the relationships are transitive.
    parent = {}

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def join(a, b):
        parent.setdefault(a, a)
        parent.setdefault(b, b)
        x, y = sorted((find(a), find(b)))
        parent[y] = x

    seen = set()
    for r in records:
        uid = r["id"]
        if not uid or uid in seen:
            raise ValueError("Missing or duplicate record identifier")
        seen.add(uid)
        if not r["address_group"] or not (r["parcel"] or r["building"]):
            raise ValueError("Unresolved address or site group")
        for field in ("address_group", "building", "parcel"):
            if r[field]:
                join("record:" + uid, field + ":" + r[field])
    pairs = {"dev": [], "check": []}
    for r in sorted(records, key=lambda x: x["id"]):
        group = find("record:" + r["id"])
        check = int(digest(("es-sites-1/" + group).encode())[:8], 16) % 5 == 0
        pairs["check" if check else "dev"].append(r)
    return pairs


def prepare(manifest, raw):
    if not (
        manifest["independence_reviewed"] is True
        and manifest["reuse_reviewed"] is True
        and manifest["upstream_review"]
        and manifest["attribution"]
        and all(
            manifest[k].startswith("https://")
            for k in ("method_url", "licence_url", "source_url")
        )
        and manifest["method"]
        in ("survey", "field_visit", "orthophoto", "building_footprint")
        and manifest["target"]
        and manifest["crs"] == "EPSG:4326"
    ):
        raise ValueError("Reference has not passed provenance review")
    if digest(raw.read_bytes()) != manifest["sha256"]:
        raise ValueError("Unreviewed reference revision")
    with raw.open(encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))
    for r in rows:
        r["latitude"] = float(r["latitude"])
        r["longitude"] = float(r["longitude"])
        if not (
            27 <= r["latitude"] <= 44
            and -19 <= r["longitude"] <= 5
            and re.fullmatch("[0-9]{5}", r["ine_mun"])
            and r["address"].strip()
            and r["form"]
        ):
            raise ValueError("Invalid reference row")
    return split(rows)


if __name__ == "__main__":
    manifest = json.loads(Path(sys.argv[1]).read_text())
    parts = prepare(manifest, Path(sys.argv[2]))
    if not all(parts.values()):
        raise ValueError("Both splits require distinct sites")
    for name, rows in parts.items():
        panel = [
            {
                **{
                    k: r[k]
                    for k in (
                        "id",
                        "ine_mun",
                        "address",
                        "form",
                        "latitude",
                        "longitude",
                    )
                },
                "source": manifest["source_url"],
            }
            for r in rows
        ]
        data = json.dumps(panel, sort_keys=True, ensure_ascii=False).encode()
        path = Path(".cache") / ("external-" + name + ".json")
        path.write_bytes(data)
        print(name, len(rows), digest(data))
