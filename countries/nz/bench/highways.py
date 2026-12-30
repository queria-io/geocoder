"""National dependent spelling probes. One variant per current register ID."""

import hashlib, json, sys
from pathlib import Path
from collections import Counter
import duckdb

styles = ("SH", "SH ", "S.H. ", "State Hwy ")
if len(sys.argv) == 2:
    db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
    data = db.execute(
        """select address_id,full_address_number,full_road_name,suburb_locality,town_city,territorial_authority,latitude,longitude
        from read_parquet(?) where address_lifecycle='Current'
        and regexp_full_match(full_road_name,'State Highway [0-9]+[A-Z]?')
        order by address_id""",
        [sys.argv[1]],
    ).fetchall()
    rows = []
    for i, num, road, suburb, town, ta, lat, lon in data:
        h = hashlib.sha256(f"nz-route-v1:{i}".encode()).digest()
        style = styles[h[0] % 4]
        name = style + road.removeprefix("State Highway ")
        text = ", ".join(x for x in (num + " " + name, suburb, town) if x)
        rows.append(
            dict(
                id=i,
                address=text,
                kind=repr(style),
                area=ta,
                lat=lat,
                lon=lon,
                source="AIMS",
            )
        )
    raw = json.dumps(rows, ensure_ascii=False).encode()
    Path("highways.json").write_bytes(raw)
    print(len(rows), len(set(t["area"] for t in rows)), hashlib.sha256(raw).hexdigest())
else:
    rows, pred = [json.loads(Path(f).read_bytes()) for f in sys.argv[1:]]
    if len(rows) != len(pred):
        raise ValueError("Unpaired data")
    result = {}
    for r, hits in zip(rows, pred):
        for label in ("all", r["kind"]):
            c = result.setdefault(label, Counter())
            c["n"] += 1
            c["answered"] += bool(hits)
            for k in (1, 3, 5):
                c[f"id_top{k}"] += any(h.get("source_id") == r["id"] for h in hits[:k])
    print(json.dumps(result, indent=2))
