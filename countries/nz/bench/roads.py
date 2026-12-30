"""Address-free control. Use only independent road geometry for coordinates."""

from pyproj import Transformer
from shapely.geometry import MultiLineString
import duckdb, json, sys, unicodedata, re

transform = Transformer.from_crs(2193, 4326, always_xy=True)
db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
rows = db.execute(
    "select road_id,full_road_name,paths_nztm from read_parquet(?) where full_road_name is not null",
    [sys.argv[1]],
)
with open(".cache/lines.ndjson", "w") as f:
    while batch := rows.fetchmany(500):
        for road, name, lines in batch:
            g = MultiLineString(lines)
            p = g.interpolate(0.5, normalized=True)
            lon, lat = transform.transform(p.x, p.y)
            key = re.sub("[^a-z0-9]", "", unicodedata.normalize("NFD", name.lower()))
            print(json.dumps(dict(k=key, v=json.dumps([road, lat, lon]))), file=f)
db.execute("""copy (select * from read_ndjson('.cache/lines.ndjson',columns={k:'varchar',v:'varchar'})
qualify count(*) over (partition by k)=1) to '.cache/roads.parquet' (format parquet)""")
