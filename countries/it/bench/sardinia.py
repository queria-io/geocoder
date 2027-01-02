"""Same-source locality retrieval controls. No independent test cases."""
import csv
import io
import json
import zipfile
from pathlib import Path

import duckdb
from pyproj import Transformer

root = Path(".cache")
with zipfile.ZipFile(root / "sard.zip") as archive:
    member, = [n for n in archive.namelist() if n.endswith(".csv")]
    with archive.open(member) as raw:
        rows = csv.reader(io.TextIOWrapper(raw, encoding="cp1252"), delimiter=";")
        next(rows)
        next(rows)
        codes = {r[4]: r[2] for r in rows}
cities = {r["code"]: r for r in csv.DictReader((root / "cities.csv").open())}
xy = Transformer.from_crs(32632, 4326, always_xy=True).transform
panel = []
db = duckdb.connect(config={"memory_limit": "1GB"})
for old, label, seat, x, y in db.execute("""
    select lpad(pro_com,6,'0'),nome,centro_cl,point_x,point_y
    from '.cache/localita.parquet' where cod_reg=20 and tipo_loc in (1,2)
    and nome is not null order by loc_id
""").fetchall():
    code = codes[old]
    city = cities[code]
    address = city["city"] + " " + city["province"]
    lon, lat = xy(x, y)
    panel.append(dict(code=code, source="localita", lon=lon, lat=lat,
                      kind="seat" if seat == 1 else "locality",
                      address=address if seat == 1 else f"Località {label}, {address}"))
assert {r["code"] for r in panel if r["kind"] == "seat"} == set(codes.values())
(root / "sardinia.json").write_text(json.dumps(panel))
