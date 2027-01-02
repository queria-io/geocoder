"""Materialize the official French tax authority road and locality directory by region."""

import gzip
import hashlib
import json
import shutil
import time
from datetime import UTC, datetime
from pathlib import Path
from urllib.request import urlopen

import duckdb

base = "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/topo-fichier-des-entites-topographiques"
url = (
    base
    + "/exports/csv?select=code_dep%2Ccode_commune%2Ccode_voie%2Ccode_type_topo%2Cnature_de_voie%2Clibelle%2Cannulation%2Cdate_derniere_transition&limit=-1"
)
root = Path(".cache/research")
root.mkdir(exist_ok=True, parents=True)
catalog = root / "topoinfo"
if not catalog.exists():
    catalog.write_bytes(urlopen(base, timeout=60).read())
meta = json.loads(catalog.read_text())["metas"]["default"]
if meta["modified"][:10] != "2026-12-09":
    raise ValueError("Review changed source")
path = root / "topo.csv.gz"
if not path.exists():
    if shutil.disk_usage(root).free < 7_000_000_000:
        raise SystemExit("Reserve")
    time.sleep(1.3)
    tmp = path.with_suffix(".part")
    with urlopen(url, timeout=600) as src, gzip.open(tmp, "wb", compresslevel=1) as out:
        shutil.copyfileobj(src, out)
    tmp.replace(path)
with gzip.open(path) as f:
    digest = hashlib.file_digest(f, "sha256").hexdigest()
if digest != "0b7b5b5817be043fd4fc76a5afa401bd1c7bad0a949fdd3f2f83f03233a17eb7":
    raise ValueError("New export requires review")
print(digest, flush=True)
db = duckdb.connect(config={"threads": 1, "memory_limit": "1700MB"})
folder = Path(".cache/topo")
folder.mkdir(exist_ok=True)
db.execute(f"""create temp table topo as select *,row_number() over () as source_row,
date '{meta["modified"][:10]}' updated,'{digest}' source_sha256
from read_csv('{path}',delim=';',header=true,all_varchar=true,parallel=false)""")
count = db.execute("select count(*) from topo").fetchone()[0]
if count != meta["records_count"]:
    raise ValueError("Incomplete export")
print(
    count,
    db.execute(
        "select code_type_topo,length(code_dep),length(code_commune),count(*) from topo group by all order by 4 desc limit 16"
    ).fetchall(),
    flush=True,
)
db.execute(f"""copy (select *,case when code_dep like '9_' and left(code_dep,2) in ('97','98') then code_dep||left(code_commune,1) else code_dep end as department from topo where code_type_topo in ('13','14'))
 to '{folder}' (format parquet,partition_by(department),compression zstd,overwrite_or_ignore true)""")
receipt = dict(
    url=url,
    modified=meta["modified"],
    retrieved=datetime.now(UTC).isoformat(),
    sha256=digest,
    rows=count,
)
(root / "topo-receipt.json").write_text(json.dumps(receipt))
