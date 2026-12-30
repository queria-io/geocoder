"""Keep geometry and official endpoint numbers separate from search keys."""

import hashlib
import json
import urllib.request
import zipfile
from pathlib import Path
import duckdb
import shapefile
from pyproj import Transformer

URL = (
    "https://dadosabertos.poa.br/dataset/8d105f7c-db5a-4cf9-a7ed-0b9d0264b009/"
    "resource/2ce973f0-7138-433e-8d44-d18fa1de61a6/download/eixoslogradouros.zip"
)
SHA = "5e688ead6b7f291b839e95574f67f2c850862e3bee84487caba02d2dad14360a"
archive = Path(".cache/roads.zip")
if not archive.exists():
    with urllib.request.urlopen(URL, timeout=120) as response:
        data = response.read(15_000_000)
    if hashlib.sha256(data).hexdigest() != SHA:
        raise SystemExit("Review changed municipal release")
    archive.write_bytes(data)
if hashlib.sha256(archive.read_bytes()).hexdigest() != SHA:
    raise SystemExit("Invalid cached road file")
with zipfile.ZipFile(archive) as z:
    tr = Transformer.from_crs(
        z.read("EixosLogradouros.prj").decode(), 4326, always_xy=True
    )
fields = "OBJECTID CDLOG CDSEG NRIMPINI NRIMPFIN NRPARINI NRPARFIN NMIDELOG CDIDECAT NMIDEPRE".split()
with (
    shapefile.Reader(str(archive)) as reader,
    open(".cache/segments.jsonl", "w") as out,
):
    for i, record in enumerate(reader.iterRecords(fields=fields)):
        try:
            shape = reader.shape(i)
            parts = [
                shape.points[a:b]
                for a, b in zip(
                    shape.parts, list(shape.parts[1:]) + [len(shape.points)]
                )
            ]
        except shapefile.ShapefileException as error:
            if "requires non-empty points" not in str(error):
                raise
            parts = []
        row = {k.lower(): record[k] for k in fields}
        row["source_sha256"] = SHA
        row["geometry"] = [[list(tr.transform(*p)) for p in part] for part in parts]
        print(json.dumps(row), file=out)
db = duckdb.connect(config={"memory_limit": "1GB", "threads": 1})
db.execute("""create table roads as select * from read_json_auto('.cache/segments.jsonl',
 sample_size=-1, format='newline_delimited')""")
audit = db.execute("""select count(*),count(distinct objectid),count(distinct cdlog),
 countif(len(geometry)=1),countif(nrimpini>0 and nrimpfin>0),
 countif(nrparini>0 and nrparfin>0) from roads""").fetchone()
print(audit)
if audit[:2] != (31393, 31393):
    raise SystemExit("Unexpected road coverage")
db.execute("copy roads to '.cache/roads.parquet' (format parquet)")
