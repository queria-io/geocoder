"""Evaluation-only municipal district labels. No coordinate-based inference."""

import json
from urllib.parse import urlencode
from rio_fetch import S, SIZE, CACHE, fetch


def pairs():
    seen = set()
    for i in range(100):
        params = dict(
            where="cl IS NOT NULL",
            outFields="cl,bairro",
            returnDistinctValues="true",
            orderByFields="cl,bairro",
            returnGeometry="false",
            resultRecordCount=SIZE,
            resultOffset=i * SIZE,
            f="json",
        )
        page = fetch(f"bairro-{i:03d}", S + "/query?" + urlencode(params))
        for f in page["features"]:
            a = f["attributes"]
            pair = (a["cl"], a["bairro"])
            if pair in seen:
                raise ValueError("Repeated district pair")
            seen.add(pair)
            yield pair
        if not page.get("exceededTransferLimit") and len(page["features"]) < SIZE:
            return
    raise ValueError("District page limit")


def districts():
    from collections import defaultdict

    mapping = defaultdict(set)
    for code, name in pairs():
        mapping[code].add((name or "").strip())
    return {
        code: next(iter(names))
        for code, names in mapping.items()
        if len(names) == 1 and "" not in names
    }


def development():
    from rio_fetch import buildings
    from reference import digest

    source = (CACHE / "dev.jsonl").read_bytes()
    if (
        digest(source)
        != "6c17d7bea31b7a994166c89b1402a75c0f6c3719ecf0bd2d2c6a244ab47867c5"
    ):
        raise ValueError("Development sample changed")
    lookup = districts()
    ids = {
        str(a["FID"]): lookup.get((a["CLNP"] or "")[:6])
        for page in buildings()
        for f in page["features"]
        for a in [f["attributes"]]
    }
    rows = [
        dict(r, district=ids[r["record"]])
        for r in map(json.loads, source.splitlines())
        if ids[r["record"]]
    ]
    output = "".join(json.dumps(r, sort_keys=True) + "\n" for r in rows).encode()
    print(len(rows), digest(output))
    (CACHE / "bairro-dev.jsonl").write_bytes(output)


if __name__ == "__main__":
    development()
