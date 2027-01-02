"""Fetch one pinned, country-sized GeoNames snapshot for both consumers."""

import hashlib
import shutil
import urllib.request
import zipfile
from pathlib import Path

import duckdb

URL = "https://download.geonames.org/export/zip/BR.zip"
SHA = "b869f2d498c85759d188ec165818a10e509e4fe585a36387411c01a65af7efe4"
cache = Path(".cache")
cache.mkdir(exist_ok=True)
archive = cache / "BR.zip"
if shutil.disk_usage(cache).free < 5_100_000_000:
    raise SystemExit("Reserve five GB of free space")
if not archive.exists():
    with urllib.request.urlopen(URL, timeout=60) as response:
        data = response.read(2_000_000)
    actual = hashlib.sha256(data).hexdigest()
    if actual != SHA:
        raise SystemExit(f"Release changed. Review before updating SHA: {actual}")
    archive.write_bytes(data)
if hashlib.sha256(archive.read_bytes()).hexdigest() != SHA:
    raise SystemExit("Invalid cached archive")
with zipfile.ZipFile(archive) as z:
    z.extract("BR.txt", cache)
db = duckdb.connect(config={"memory_limit": "512MB", "threads": 1})
db.execute(f"""
create table postal as
select replace(column01,'-','') as postal_code, column02 as place_name,
column03 as state_name, column04 as state_code, column05 as municipality,
column06 as municipality_code, column09::double as latitude,
column10::double as longitude, column11::int as accuracy,
ordinality as source_line, '{SHA}' as source_sha256
from read_csv('.cache/BR.txt', delim='\t', header=false, all_varchar=true,
              quote='', parallel=false) with ordinality
where column00='BR'
""")
quality = db.execute("""
select count(*), count(distinct postal_code), count(distinct state_code),
count(*) filter(where regexp_full_match(postal_code,'[0-9]{8}')
and latitude between -34 and 6 and longitude between -74 and -28
and place_name is not null and (municipality_code is null or
regexp_full_match(municipality_code,'[0-9]{7}'))) from postal
""").fetchone()
if quality != (5525, 5525, 27, 5525):
    raise SystemExit(f"Unexpected coverage {quality}")
db.execute("copy postal to '.cache/postal.parquet' (format parquet)")
db.execute("""copy (select state_name, count(*) postal_rows,
 count(distinct municipality_code) municipality_codes,
 count(*)-count(municipality_code) missing_codes, 0 indexed_house_points
 from postal group by 1 order by 1) to '.cache/coverage.csv' (header)""")
print(quality)
