"""Build optional Twin Cities parcel locations from the reviewed publisher release."""

import hashlib
import json
import subprocess
import tempfile
import zipfile
from pathlib import Path

import duckdb

URL = "https://gisdata.metc.state.mn.us/gisdata/Parcels/regional_parcels.zip"
SHA = "89223271c8bef050fa7ffa5571408c8b87dad12d4bf032d94bdf155f0334c546"
LAYERS = {
    "27003": "Anoka",
    "27019": "Carver",
    "27037": "Dakota",
    "27053": "Hennepin",
    "27123": "Ramsey",
    "27139": "Scott",
    "27163": "Washington",
}
# Fail closed on incomplete exports even when GDAL returns success.
EXPECTED = {
    "27003": 127229,
    "27019": 41920,
    "27037": 135027,
    "27053": 443889,
    "27123": 159856,
    "27139": 54981,
    "27163": 102006,
}
DEST = Path(".cache/metro.parquet")


def digest(p):
    with p.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def project(gdb, dest):
    db = duckdb.connect(config={"memory_limit": "1GB", "threads": 2})
    counts = {}
    with tempfile.TemporaryDirectory(dir=gdb.parent) as tmp:
        for code, name in LAYERS.items():
            path = Path(tmp) / (code + ".csv")
            query = f"""select rowid as rec, ANUMBER,ANUMBERPRE,ANUMBERSUF,ST_PRE_MOD,
            ST_PRE_DIR,ST_PRE_TYP,ST_PRE_SEP,ST_NAME,ST_POS_TYP,ST_POS_DIR,ST_POS_MOD,
            ZIP,CTU_NAME,POSTCOMM,
            case when ST_Contains(Shape,ST_Centroid(Shape)) then ST_Centroid(Shape)
            else ST_PointOnSurface(Shape) end as geom
            from Parcels{name} where ANUMBER>0 and ST_NAME is not null and ZIP is not null
            and ST_NumGeometries(Shape)=1 and ST_IsValid(Shape)=1"""
            subprocess.run(
                [
                    "ogr2ogr",
                    "-f",
                    "CSV",
                    str(path),
                    str(gdb),
                    "-nlt",
                    "POINT",
                    "-dialect",
                    "SQLite",
                    "-sql",
                    query,
                    "-s_srs",
                    "EPSG:26915",
                    "-t_srs",
                    "EPSG:4326",
                    "-lco",
                    "GEOMETRY=AS_XY",
                ],
                check=True,
                stderr=subprocess.PIPE,
            )
            db.execute(
                f"""create or replace temp table projected as
            select 'METRO:{SHA[:12]}:{code}:'||rec id,concat(ANUMBERPRE,ANUMBER,ANUMBERSUF) house,
            trim(concat_ws(' ',ST_PRE_MOD,ST_PRE_DIR,ST_PRE_TYP,ST_PRE_SEP,ST_NAME,ST_POS_TYP,ST_POS_DIR,ST_POS_MOD)) street,
            '{name}' county,CTU_NAME city,POSTCOMM postal,null::varchar urb,ZIP zip,
            X::double lng,Y::double lat,'Parcel center' placement,
            'Metropolitan Council / {name} County' provider,null::varchar lifecycle
            from read_csv(?,all_varchar=true,header=true)
            where regexp_full_match(ZIP,'[0-9]{{5}}') and trim(ST_NAME)<>''
            and X::double between -95 and -92 and Y::double between 43 and 46""",
                [str(path)],
            )
            counts[code] = db.execute("select count(*) from projected").fetchone()[0]
            if counts[code] != EXPECTED[code]:
                raise ValueError("Unexpected projected county count")
            print(code, counts[code], flush=True)
            db.execute(
                "copy projected to ? (format parquet)",
                [str(path.with_suffix(".parquet"))],
            )
        db.execute(
            "copy (select * from read_parquet(?)) to ? (format parquet)",
            [str(Path(tmp) / "*.parquet"), str(dest)],
        )
    db.close()
    dest.with_suffix(".json").write_text(
        json.dumps(
            {"url": URL, "archive": SHA, "sha256": digest(dest), "rows": counts},
            indent=2,
        )
        + "\n"
    )


def verified(roads):
    receipt = json.loads(DEST.with_suffix(".json").read_bytes())
    if (
        receipt["url"] != URL
        or receipt["archive"] != SHA
        or receipt["sha256"] != digest(DEST)
        or receipt["rows"] != EXPECTED
        or not set(LAYERS) <= {p.stem for p in roads}
    ):
        raise ValueError("Incomplete or mismatched metro inputs")
    return DEST


if __name__ == "__main__":
    import shutil

    import download

    root = download.root
    with tempfile.TemporaryDirectory(dir="/dev/shm") as td:
        download.root = Path(td)
        try:
            if (root / "stop-gisdata.metc.state.mn.us").exists():
                raise RuntimeError("Source paused")
            archive = download.get("regional_parcels.zip", URL)
            if digest(archive) != SHA:
                raise ValueError("Review the new parcel vintage first")
            with zipfile.ZipFile(archive) as z:
                z.extractall(td)
            project(
                Path(td) / "regional_parcels/fgdb/regional_parcels.gdb",
                Path(td) / DEST.name,
            )
            for suffix in (".parquet", ".json"):
                shutil.copyfile(
                    (Path(td) / DEST.name).with_suffix(suffix), DEST.with_suffix(suffix)
                )
        finally:
            for stop in Path(td).glob("stop-*"):
                (root / stop.name).touch()
            download.root = root
