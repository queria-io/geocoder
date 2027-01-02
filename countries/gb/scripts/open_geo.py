"""Pin a GB-only Open Postcode Geo snapshot and checkpoint by postcode area."""
import hashlib
import json
import shutil
import sys
import time
import urllib.request
import zipfile
from pathlib import Path

import duckdb

URL = "https://www.getthedata.com/downloads/open_postcode_geo.csv.zip"
SHA = "db8cddd0a4cb26462969322fd856fc0160b6dff6e1881614ad714f859cacdb19"
MEMBER = "open_postcode_geo.csv"
ROOT = Path(".cache") / SHA


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def acquire():
    archive = ROOT / "source.zip"
    if not archive.exists():
        temp = ROOT / "source.part"
        if len(sys.argv) > 1:
            shutil.copyfile(sys.argv[1], temp)
        else:
            stop = Path(".cache/download-paused")
            if stop.exists():
                raise RuntimeError("Download paused after access refusal")
            time.sleep(1.1)
            try:
                with urllib.request.urlopen(URL, timeout=120) as src, temp.open("wb") as dst:
                    shutil.copyfileobj(src, dst)
            except urllib.error.HTTPError as e:
                if e.code in (403, 429):
                    stop.touch()
                raise
        if digest(temp) != SHA:
            raise ValueError("Changed snapshot. Review archive, license and counts before repinning.")
        temp.replace(archive)
    if digest(archive) != SHA:
        raise ValueError("Corrupt source")
    with zipfile.ZipFile(archive) as z:
        z.extract(MEMBER, ROOT)
    return ROOT / MEMBER


def main():
    ROOT.mkdir(parents=True, exist_ok=True)
    if shutil.disk_usage(ROOT).free < 10 * 1024**3:
        raise RuntimeError("Reserve 5 GiB plus working space")
    csv = acquire()
    db = duckdb.connect(config={"memory_limit": "1800MB", "threads": 1})
    db.execute("""
        create table units as
        select column00 postcode, column01 status, column02 user_type,
          column03::int easting, column04::int northing, column05::int quality,
          column06 country, column07::double latitude, column08::double longitude,
          column12 postcode_area, column13 postcode_district, column14 postcode_sector,
          ? as archive_sha256, ? as member, ordinality as record
        from read_csv(?, header=false, all_varchar=true, parallel=false, nullstr=chr(92)||'N') with ordinality
        where column06 in ('England','Scotland','Wales')
    """, [SHA, MEMBER, str(csv)])
    csv.unlink()
    counts = db.execute("""
        select count(*), count(distinct postcode),
        count(*) filter(where not regexp_full_match(postcode_area,'[A-Z]{1,2}')
          or postcode_area in ('BT','GY','IM','JE','BF') or not starts_with(postcode,postcode_area)
          or (quality in (1,2,3) and coalesce(latitude between 49 and 61.5
          and longitude between -9 and 3,false)=false))
        from units
    """).fetchone()
    print(counts, file=sys.stderr)
    if counts != (2655278, 2655278, 0):
        raise ValueError("Invalid coverage")
    rows = {}
    for area, n in db.execute("select postcode_area,count(*) from units group by 1 order by 1").fetchall():
        area = area or "UNASSIGNED"
        path = ROOT / (area + ".parquet")
        check = path.with_suffix(".sha256")
        if not (path.exists() and check.exists() and digest(path) == check.read_text() and db.execute("select count(*) from read_parquet(?)", [str(path)]).fetchone()[0] == n):
            tmp = path.with_suffix(".part")
            db.execute(f"copy (select * from units where coalesce(postcode_area,'UNASSIGNED')='{area}' order by record) to '{tmp}' (format parquet, compression zstd)")
            tmp.replace(path)
            check.write_text(digest(path))
        rows[path.name] = n
    receipt = dict(url=URL, source="Open Postcode Geo", sha256=SHA, rows=rows,
                   release="2026-12-21", member=MEMBER)
    (ROOT / "receipt.json").write_text(json.dumps(receipt, indent=2))
    print(ROOT)


if __name__ == "__main__":
    main()
