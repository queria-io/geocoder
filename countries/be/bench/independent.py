"""Prepare a reviewed independent panel. Never pass its output to the index build."""

import hashlib, json, sys
from pathlib import Path


def prepare(receipt):
    meta = json.loads(receipt.read_text())
    if meta["method"] not in {"survey", "aerial", "building_polygon", "parcel_polygon"}:
        raise ValueError("Unsupported coordinate lineage")
    for field in [
        "source",
        "source_url",
        "license_url",
        "coordinate_evidence_url",
        "independence_review",
        "location_definition",
    ]:
        if not meta.get(field):
            raise ValueError("Missing provenance field " + field)
    if not all(
        meta.get(k) is True
        for k in (
            "independent",
            "rights_reviewed",
            "not_geocoded",
            "no_register_overlap",
        )
    ):
        raise ValueError("Reference not reviewed")
    raw = (receipt.parent / meta["file"]).read_bytes()
    if hashlib.sha256(raw).hexdigest() != meta["sha256"]:
        raise ValueError("Reference digest mismatch")
    rows = json.loads(raw)
    parents = {}

    def root(k):
        parents.setdefault(k, k)
        while parents[k] != k:
            parents[k] = parents[parents[k]]
            k = parents[k]
        return k

    def keys(r):
        if not r.get("building") and not r.get("parcel"):
            raise ValueError("Need a stable building or parcel reference")
        yield "address:" + "".join(c for c in r["address"].casefold() if c.isalnum())
        yield "xy:" + str((r["latitude"], r["longitude"]))
        for k in ["building", "parcel"]:
            if r.get(k):
                yield k + ":" + str(r[k])

    for r in rows:
        if not (49 <= r["latitude"] <= 52 and 2 <= r["longitude"] <= 7):
            raise ValueError("Invalid Belgian position")
        a, *others = keys(r)
        for b in others:
            x, y = root(a), root(b)
            parents[max(x, y)] = min(x, y)
    panels = {"dev": [], "check": []}
    for r in rows:
        h = hashlib.sha256(("be2026/" + root(next(keys(r)))).encode()).digest()
        item = {
            k: r[k]
            for k in [
                "address",
                "latitude",
                "longitude",
                "region",
                "municipality",
                "kind",
            ]
        }
        panels["check" if h[0] < 64 else "dev"].append(
            dict(item, source=meta["source"])
        )
    return panels


if __name__ == "__main__":
    for split, rows in prepare(Path(sys.argv[1])).items():
        data = json.dumps(rows, ensure_ascii=False, sort_keys=True).encode()
        Path(".cache/independent-" + split + ".json").write_bytes(data)
        print(split, len(rows), hashlib.sha256(data).hexdigest())
