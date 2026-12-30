"""Download, validate and materialize the Andalucía street network by WFS page."""

import argparse
import gzip
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import time
import urllib.parse
import urllib.request
import zipfile

import duckdb

ROOT = Path(".cache/cdau")
BASE = "https://www.callejerodeandalucia.es/servicios/cdau/wfs?"
PAGE = 6000
ROWS = 292151
PIN = Path("models/cdau.json")


def url(start):
    params = dict(
        service="WFS",
        version="2.0.0",
        request="GetFeature",
        typeNames="cdau:v_vial",
        outputFormat="SHAPE-ZIP",
        propertyName="id_vial,ine_via,ine_mun,nom_tip_via,nom_via,geom,fuente",
        sortBy="id_vial",
        count=PAGE,
        startIndex=start,
    )
    return BASE + urllib.parse.urlencode(params)


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def materialize(db, start, expected, folder=ROOT, total=ROWS):
    if shutil.disk_usage(folder).free < 7 * 2**30:
        raise OSError("Insufficient space for CDAU")
    path = folder / f"{start:06}.zip"
    if not path.exists():
        time.sleep(1.2)
        tmp = path.with_suffix(".part")
        request = urllib.request.Request(
            url(start), headers={"Accept-Encoding": "gzip"}
        )
        with (
            urllib.request.urlopen(request, timeout=90) as response,
            tmp.open("wb") as dst,
        ):
            stream = (
                gzip.GzipFile(fileobj=response)
                if response.headers.get("Content-Encoding") == "gzip"
                else response
            )
            shutil.copyfileobj(stream, dst)
        with zipfile.ZipFile(tmp) as z:
            if z.testzip() is not None:
                raise ValueError("Incomplete WFS archive")
        tmp.replace(path)
    sha = digest(path)
    out = path.with_suffix(".parquet")
    mark = path.with_suffix(".json")
    if out.exists() and mark.exists():
        saved = json.loads(mark.read_text())
        if (
            saved["archive"] == sha
            and saved["parquet"] == digest(out)
            and (expected is None or saved["rows_sha256"] == expected)
            and saved["n"] == min(PAGE, total - start)
        ):
            return saved
    csv = path.with_suffix(".csv")
    with csv.open("wb") as f:
        subprocess.run(
            ["/usr/bin/python3", "scripts/cdau_extract.py", path], stdout=f, check=True
        )
    # ZIP timestamps and the DBF header change between identical WFS requests.
    logical = digest(csv)
    if expected is not None and expected != logical:
        raise ValueError(f"Review changed WFS page {start}")
    db.sql(f"""create or replace temp table roads as select id_vial::bigint id_vial,
    ine_via,ine_mun,nom_tip_via,nom_via,fuente,unhex(geometry_hex) geometry_wkb,
    {start} start_index,'{sha}' archive_sha256
    from read_csv('{csv}',header=true,all_varchar=true,delim=',',quote='"',escape='"',max_line_size=16000000)""")
    n, lo, hi, ids = db.sql(
        "select count(*),min(id_vial),max(id_vial),count(distinct id_vial) from roads"
    ).fetchall()[0]
    if n != min(PAGE, total - start) or n != ids:
        raise ValueError("Unexpected WFS page count")
    tmp = out.with_suffix(".tmp")
    db.sql(
        f"copy (from roads order by id_vial) to '{tmp}' (format parquet,compression zstd)"
    )
    tmp.replace(out)
    csv.unlink()
    receipt = dict(
        start=start,
        n=n,
        lo=lo,
        hi=hi,
        archive=sha,
        rows_sha256=logical,
        parquet=digest(out),
    )
    mark.write_text(json.dumps(receipt))
    return receipt


def main(review_rows=None):
    folder = ROOT if review_rows is None else ROOT.with_name("cdau-review")
    total = ROWS if review_rows is None else review_rows
    if total <= 0:
        raise ValueError("Expected a positive row count")
    folder.mkdir(parents=True, exist_ok=True)
    db = duckdb.connect(config={"memory_limit": "3GB", "threads": 2})
    pins = json.loads(PIN.read_text()) if review_rows is None else {}
    previous = -1
    for start in range(0, total, PAGE):
        expected = pins[str(start)] if review_rows is None else None
        page = materialize(db, start, expected, folder, total)
        if page["lo"] <= previous:
            raise ValueError("Overlapping WFS pages")
        previous = page["hi"]
        pins[str(start)] = page["rows_sha256"]
        print(start, page["n"], flush=True)
    if len(list(folder.glob("*.parquet"))) != len(pins):
        raise ValueError("Unexpected page files")
    if review_rows is not None:
        (folder / "candidate.json").write_text(json.dumps(pins, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--review-rows",
        type=int,
        help="Stage a separate unapproved revision with this WFS result count",
    )
    main(parser.parse_args().review_rows)
