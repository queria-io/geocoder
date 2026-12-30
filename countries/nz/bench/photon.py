"""Local Photon only. Keep predictions in comparator storage."""

import json, requests, sys
from pathlib import Path

data = json.loads(Path(sys.argv[1]).read_bytes())
out = Path(sys.argv[2])
session = requests.Session()
with out.open("a") as f:
    for t in data[len(out.read_text().splitlines()) :]:
        r = session.get(
            "http://127.0.0.1:2322/api",
            params={"q": t["address"], "limit": 5},
            timeout=45,
        )
        r.raise_for_status()
        rows = []
        for x in r.json()["features"]:
            p = x["properties"]
            lon, lat = x["geometry"]["coordinates"]
            area = next(
                (
                    v
                    for k, v in p.items()
                    if k in ["district", "county", "city"] and isinstance(v, str) and v.endswith((" District", " City"))
                ),
                None,
            )
            rows.append(
                dict(
                    latitude=lat,
                    longitude=lon,
                    area=area,
                    match_level="residence_number" if p.get("housenumber") else "other",
                )
            )
        print(json.dumps(rows), file=f, flush=True)
out.with_suffix(".json").write_text("[" + ",".join(out.read_text().splitlines()) + "]")
