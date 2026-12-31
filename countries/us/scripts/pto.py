"""Project a verified Florida PTO archive using GDAL or the existing parcel reader."""

import hashlib
import json
import re
import subprocess
import tempfile
import zipfile
from pathlib import Path

import duckdb
from florida import pto_url


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def write_sites(archive, path, number):
    # Computed geometry columns can lack a declared type in GDAL.
    import csv

    from florida import read_parcels

    with path.open("w") as f:
        w = csv.writer(f)
        w.writerow(["X", "Y", "rec", "CO_NO", "PHY_ADDR1", "PHY_CITY", "PHY_ZIPCD"])
        for row, point in read_parcels(archive, number, {}):
            w.writerow(
                [
                    point["x"],
                    point["y"],
                    row["OBJECTID"],
                    number,
                    row["PHY_ADDR1"],
                    row["PHY_CITY"],
                    row["PHY_ZIPCD"],
                ]
            )


def project_archive(code, entry, archive, dest):
    number, name, filename, size, expected = entry
    if archive.stat().st_size != size or digest(archive) != expected:
        raise ValueError("Review changed PTO release")
    with zipfile.ZipFile(archive) as z:
        (layer,) = [n for n in z.namelist() if n.lower().endswith(".shp")]
        if not re.fullmatch(r"[a-zA-Z0-9_ .-]+", layer):
            raise ValueError("Unexpected layer name")
        with z.open(next(n for n in z.namelist() if n.lower().endswith(".dbf"))) as dbf:
            count = int.from_bytes(dbf.read(8)[4:8], "little")
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        path = Path(tmp) / "sites.csv"
        query = f'''select rowid as rec, CO_NO,PHY_ADDR1,PHY_CITY,PHY_ZIPCD,
         case when ST_Contains(geometry,ST_Centroid(geometry)) then ST_Centroid(geometry)
         else ST_PointOnSurface(geometry) end as geom
         from "{Path(layer).stem}" where PHY_ADDR1 is not null and PHY_ZIPCD is not null
         and GeometryType(geometry)='POLYGON' and ST_IsValid(geometry)=1'''
        projection = subprocess.run(
            [
                "ogr2ogr",
                "-f",
                "CSV",
                str(path),
                "/vsizip/" + str(archive.resolve()) + "/" + layer,
                "-nlt",
                "POINT",
                "-dialect",
                "SQLite",
                "-sql",
                query,
                "-t_srs",
                "EPSG:4326",
                "-lco",
                "GEOMETRY=AS_XY",
            ],
            check=False,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
        )
        if projection.returncode:
            if (
                b"Geometry type None is not compatible with GEOMETRY=AS_XY"
                not in projection.stderr
            ):
                projection.check_returncode()
            fallback = True
        else:
            with path.open() as f:
                fallback = f.readline().strip().endswith(",geom") or not f.readline()
        if fallback:
            write_sites(archive, path, number)
        with duckdb.connect(
            config={"threads": 1, "memory_limit": "2GB", "temp_directory": tmp}
        ) as db:
            db.execute(rf"""create view sites as select *,regexp_replace(upper(trim(PHY_ADDR1)),'\s+',' ','g') as addr
             from read_csv('{path}',all_varchar=true,header=true,delim=',',quote='"',escape='"',null_padding=false)""")
            bad = db.execute(
                "select count(*) from sites where CO_NO::int is distinct from ? or rec::bigint not between 0 and ?",
                [number, count - 1],
            ).fetchone()[0]
            if bad:
                raise ValueError("Wrong county or feature index")
            db.execute(f"""copy (with cleaned as (
             select 'FLDOR:2026Ppar:{number}:'||rec as id, split_part(addr,' ',1) as house,
               substr(addr,strpos(addr,' ')+1) as street,'{name}' as county,
               nullif(trim(PHY_CITY),'') as city,null::varchar postal,null::varchar urb,
               left(PHY_ZIPCD,5) as zip,X::double lng,Y::double lat,'Parcel center' as placement,
               'Florida Department of Revenue / {name} County Property Appraiser' as provider,
               null::varchar lifecycle
             from sites where regexp_full_match(addr,'[1-9][0-9]*[A-Z]? .+')
             and regexp_full_match(PHY_ZIPCD,'3[0-4][0-9]{{3}}([0-9]{{4}})?')
             and X::double between -88 and -79 and Y::double between 24 and 32)
             select * from cleaned qualify count(distinct (lng,lat)) over(partition by house,street,zip)=1
             order by id) to '{tmp}/out.parquet' (format parquet,compression zstd)""")
            n = db.execute(f"select count(*) from '{tmp}/out.parquet'").fetchone()[0]
            if not n:
                raise ValueError("No usable sites")
        (Path(tmp) / "out.parquet").replace(dest)
    meta = {
        "county": code,
        "revision": "2026Ppar",
        "rows": n,
        "sha256": digest(dest),
        "pages": [
            {
                "url": pto_url + filename,
                "bytes": size,
                "rows": count,
                "sha256": expected,
            }
        ],
    }
    dest.with_suffix(".json").write_text(json.dumps(meta))
    return meta


catalog = json.loads(Path(__file__).with_name("pto.json").read_text())


def verify_release(code, meta):
    _, _, filename, size, expected = catalog[code]
    (page,) = meta["pages"]
    if (
        not expected
        or meta["county"] != code
        or meta["revision"] != "2026Ppar"
        or page["url"] != pto_url + filename
        or page["sha256"] != expected
        or page["bytes"] != size
        or not 0 < meta["rows"] <= page["rows"]
    ):
        raise ValueError("PTO release mismatch: " + code)


def stage(code):
    from download import get, root
    from storage import connect, save

    entry = catalog[code]
    _, _, filename, _, expected = entry
    if not expected:
        raise ValueError("Unreviewed PTO release")
    dest = root / f"florida-{code}.parquet"
    info = dest.with_suffix(".json")
    if dest.exists() or info.exists():
        meta = json.loads(info.read_bytes())
        verify_release(code, meta)
        if digest(dest) != meta["sha256"]:
            raise ValueError("PTO cache mismatch")
    else:
        with tempfile.TemporaryDirectory(dir=root) as tmp:
            z = get(str(Path(tmp).resolve() / filename), pto_url + filename)
            project_archive(code, entry, z, dest)
        verify_release(code, json.loads(info.read_bytes()))
    client = connect()
    if client:
        key = f"county/{code}/fdor/{digest(dest)}/"
        for p in (dest, info):
            save(client, p, key + p.name)


def selected(mode):
    if mode == "pinned":
        return [c for c, entry in catalog.items() if entry[-1]]
    codes = list(catalog) if mode == "all" else mode.split(",")
    if (
        not codes
        or len(set(codes)) != len(codes)
        or any(c not in catalog or not catalog[c][-1] for c in codes)
    ):
        raise ValueError(
            "Select distinct reviewed counties; statewide builds require all 67 hashes"
        )
    return codes


if __name__ == "__main__":
    import sys

    codes = selected(sys.argv[1])
    from contextlib import redirect_stdout

    with redirect_stdout(sys.stderr):
        for code in codes:
            stage(code)
    print(",".join(codes))
