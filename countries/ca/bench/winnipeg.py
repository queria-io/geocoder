"""Contains information licensed under the Open Government Licence – Winnipeg."""

import hashlib
import json
import shutil
import sys
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = "https://data.winnipeg.ca/"
META = ROOT + "api/views/d4mq-wa44.json"
DATA = ROOT + "resource/d4mq-wa44.json?"
WHERE = "property_class_1 like 'RESIDENTIAL %' AND dwelling_units IS NOT NULL AND dwelling_units != '0' AND geometry IS NOT NULL AND street_number IS NOT NULL AND street_name IS NOT NULL"
FIELDS = "roll_number,street_number,street_suffix,street_name,street_type,street_direction,dwelling_units,geometry"


def fetch(root):
    root.mkdir(parents=True, exist_ok=True)
    stop = root / "STOP"

    def request(url):
        if stop.exists() or shutil.disk_usage(root).free < 5_500_000_000:
            raise RuntimeError("Check provider restrictions and free space")
        time.sleep(1.25)
        try:
            with urlopen(url, timeout=150) as f:
                return f.read()
        except HTTPError as exc:
            if exc.code in (403, 429):
                stop.touch()
            raise

    def version():
        return json.loads(request(META))["rowsUpdatedAt"]

    stamp = version()
    folder = root / str(stamp)
    folder.mkdir(exist_ok=True)

    def query(select, **kwargs):
        args = {"select": select, "where": WHERE, **kwargs}
        return request(DATA + urlencode({"$" + k: v for k, v in args.items()}))

    total = int(json.loads(query("count(*) as n"))[0]["n"])
    digest = hashlib.sha256()
    page_size = 20000
    for offset in range(0, total, page_size):
        page = folder / f"{offset:08}.json"
        raw = (
            page.read_bytes()
            if page.exists()
            else query(FIELDS, order="roll_number,:id", limit=page_size, offset=offset)
        )
        if len(json.loads(raw)) != min(page_size, total - offset):
            raise ValueError("Unexpected page length")
        if not page.exists():
            tmp = page.with_suffix(".part")
            tmp.write_bytes(raw)
            tmp.replace(page)
        digest.update(raw)
        print(offset, total, flush=True)
    if version() != stamp:
        raise ValueError("Snapshot changed during download")
    manifest = {"version": stamp, "rows": total, "sha256": digest.hexdigest()}
    (root / "snapshot.json").write_text(json.dumps(manifest))
    print(manifest)


if __name__ == "__main__" and sys.argv[1] == "fetch":
    fetch(Path(sys.argv[2]))


def prepare(root):
    import re
    from collections import Counter

    from shapely.geometry import shape

    manifest = json.loads((root / "snapshot.json").read_text())
    digest = hashlib.sha256()
    counts = Counter()
    records = []
    total = 0
    for path in sorted((root / str(manifest["version"])).glob("*.json")):
        raw = path.read_bytes()
        digest.update(raw)
        for rec in json.loads(raw):
            total += 1
            units = rec.get("dwelling_units", "")
            number = rec["street_number"] + rec.get("street_suffix", "")
            if (
                not re.fullmatch("[1-9][0-9]*[A-Za-z]?", number)
                or not units.isdecimal()
                or int(units) < 1
            ):
                continue
            street = (
                " ".join(
                    rec[k]
                    for k in ["street_name", "street_type", "street_direction"]
                    if rec.get(k)
                )
                .strip()
                .upper()
            )
            if not street or not rec.get("roll_number"):
                continue
            label = number.upper() + " " + street
            key = re.sub("[^A-Z0-9]", "", label)
            counts["address", key] += 1
            counts["roll", rec["roll_number"]] += 1
            poly = shape(rec["geometry"])
            if poly.geom_type == "MultiPolygon" and len(poly.geoms) == 1:
                poly = poly.geoms[0]
            if poly.geom_type != "Polygon" or not poly.is_valid or poly.is_empty:
                continue
            point = poly.representative_point()
            if not (-98 < point.x < -96 and 49 < point.y < 51):
                raise ValueError("Unexpected CRS")
            coords = (round(point.x, 6), round(point.y, 6))
            counts["point", coords] += 1
            row = {
                "id": rec["roll_number"],
                "address": label + ", Winnipeg, MB",
                "city": "Winnipeg",
                "region": "MB",
                "kind": "single" if int(units) == 1 else "multi",
                "lat": point.y,
                "lng": point.x,
                "source": "Winnipeg assessment",
            }
            records.append((row, key, coords, street))
    if digest.hexdigest() != manifest["sha256"] or total != manifest["rows"]:
        raise ValueError("Incomplete snapshot")

    def rank(value):
        return hashlib.sha256(("wpg1|" + value).encode()).hexdigest()

    splits = {"wpgDev": [], "wpgTest": []}
    for row, key, coords, street in records:
        if (
            counts["roll", row["id"]] != 1
            or counts["point", coords] != 1
            or counts["address", key] != 1
        ):
            continue
        split = (
            "wpgTest"
            if int(rank(re.sub("[^A-Z0-9]", "", street)), 16) % 5 == 0
            else "wpgDev"
        )
        splits[split].append(row)
    for name, rows in splits.items():
        if not rows:
            raise ValueError("Empty assessment sample")
        out = Path(".cache", name + ".jsonl")
        with out.open("w") as stream:
            for row in sorted(rows, key=lambda r: rank(r["id"])):
                print(json.dumps(row, sort_keys=True), file=stream)
        manifest[name] = {
            "n": len(rows),
            "kind": Counter(r["kind"] for r in rows),
            "sha256": hashlib.sha256(out.read_bytes()).hexdigest(),
        }
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__" and sys.argv[1] == "prepare":
    prepare(Path(sys.argv[2]))
