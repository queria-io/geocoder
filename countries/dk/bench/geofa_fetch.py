"""Fetch only public GeoFA assessment fields. No names, notes or contact fields."""

import hashlib
import json
import shutil
import time
from datetime import UTC, datetime
from pathlib import Path

import requests

root = Path(".cache/geofa")
root.mkdir(parents=True, exist_ok=True)
url = "https://geofa.geodanmark.dk/api/v4/sql/database/fkg"
table = "fkg.t_6205_bygningsvurdering"


def fetch(name, sql):
    path = root / (name + ".json")
    info = root / (name + ".meta")
    if (root / "STOP").exists():
        raise SystemExit("Provider denied access")
    if info.exists():
        raw = path.read_bytes()
        if hashlib.sha256(raw).hexdigest() != json.loads(info.read_text())["sha256"]:
            raise ValueError("Checkpoint checksum mismatch")
        return json.loads(raw)["data"]
    if shutil.disk_usage(root).free < 6 * 1024**3:
        raise SystemExit("Insufficient space")
    time.sleep(1.1)
    r = requests.post(url, json={"q": sql}, timeout=90, allow_redirects=False)
    if r.status_code in (403, 429):
        (root / "STOP").write_text(str(r.status_code))
    r.raise_for_status()
    rows = r.json()["data"]
    raw = r.content
    meta = {
        "name": name,
        "sha256": hashlib.sha256(raw).hexdigest(),
        "bytes": len(raw),
        "rows": len(rows),
        "utc": datetime.now(UTC).isoformat(),
    }
    path.write_bytes(raw)
    info.write_text(json.dumps(meta))
    print(name, len(rows), len(raw), flush=True)
    return rows


if __name__ == "__main__":
    areas = fetch(
        "areas",
        f"select kommunekode as code,count(*) as n,count(bfe_nr) as parcels,count(anvendelse) as uses,count(distinct objekt_id) as ids from {table} group by kommunekode order by count(*) desc",
    )
    for area in sorted(areas, key=lambda r: r["n"]):
        c = int(area["code"])
        data = fetch(
            f"{c:04}",
            f"""select objekt_id as id, kommunekode as authority, beliggenhedskommune as municipality,
        vejnavn as street, husnr as house, postnr as zip, bfe_nr as bfe, bbr_uuid as building,
        anvendelse as usage_code, registreringsdato as recorded, st_astext(geometri,2) as footprint
        from {table} where kommunekode={c} order by objekt_id""",
        )
        if len(data) != area["n"] or len({r["id"] for r in data}) != len(data):
            raise ValueError(f"Check page size or snapshot change for {c}")
    manifest = [json.loads(p.read_text()) for p in sorted(root.glob("*.meta"))]
    (root / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
