"""Extract the municipal DBGT distributions independently of the civic index."""
import csv
import json
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import duckdb
import shapely

from sources import cache, fetch

ROOT = "https://www.geoportale.regione.lombardia.it/rlregis_download/service/package?dbId=514&cod="
CODES = ("015002","015146","108033")
FIELDS = {
    "acc_pc_acc_pc_pos": "select cast(p.OBJECTID as text) as orig_id,p.CLASSREF,p.Shape from ACC_PC_ACC_PC_POS p",
    "edifc_cr_edf_is": """
        select cast(p.OBJECTID as text) as orig_id,p.CLASSREF,p.Shape,p.COD_CONS,
               b.variants,b.EDIFC_TY,b.EDIFC_STAT,b.SCALA,u.uses
        from EDIFC_CR_EDF_IS p left join (
            select CLASSID,COD_CONS,count(*) as variants,
                   case when count(*)=1 then min(EDIFC_TY) end as EDIFC_TY,
                   case when count(*)=1 then min(EDIFC_STAT) end as EDIFC_STAT,
                   case when count(*)=1 then min(SCALA) end as SCALA
            from (select distinct CLASSID,COD_CONS,EDIFC_TY,EDIFC_STAT,SCALA from EDIFC)
            group by CLASSID,COD_CONS
        ) b on p.CLASSREF=b.CLASSID and p.COD_CONS is b.COD_CONS
        left join (
            select CLASSREF,COD_CONS,group_concat(EDIFC_USO) as uses
            from (select distinct CLASSREF,COD_CONS,EDIFC_USO from EDIFC_EDIFC_USO order by CLASSREF,COD_CONS,EDIFC_USO)
            group by CLASSREF,COD_CONS
        ) u on p.CLASSREF=u.CLASSREF and p.COD_CONS is u.COD_CONS
    """
}


def extract(db,code,sha,folder,table):
    csv_path = folder / (table+".csv")
    query = FIELDS[table]
    if table.startswith("edifc"):
        with sqlite3.connect(folder/"dbgt.gpkg") as source:
            cols = {r[1] for r in source.execute("pragma table_info(EDIFC)")}
        source.close()
        # Earlier packages carry a date in place of the newer code.
        field = "COD_CONS" if "COD_CONS" in cols else "DATA_CONS"
        query = query.replace("COD_CONS",field)
    subprocess.run(["ogr2ogr","-f","CSV","-lco","GEOMETRY=AS_WKT","-dim","XY",
                    "-t_srs","EPSG:4326","-dialect","SQLite","-sql",query,
                    str(csv_path),str(folder/"dbgt.gpkg")],check=True)
    # Keep original shapes. Flag invalid polygons rather than silently repairing them.
    csv.field_size_limit(16*1024*1024)
    with csv_path.open() as f, (folder/"quality.csv").open("w") as quality:
        out = csv.writer(quality)
        out.writerow(["orig_id","valid"])
        for row in csv.DictReader(f):
            geom = shapely.from_wkt(row["Shape"])
            if geom.is_empty or geom.geom_type not in (("Point",) if table.startswith("acc") else ("Polygon","MultiPolygon")):
                raise ValueError("Unexpected DBGT geometry")
            x0,y0,x1,y1 = geom.bounds
            if not (8 < x0 <= x1 < 12 and 44 < y0 <= y1 < 47):
                raise ValueError("Coordinate outside bounds")
            out.writerow([row["orig_id"],geom.is_valid])
    more = f",'{field}' as cons_field,{field} as cons_value,variants::integer as variants,edifc_ty,edifc_stat,scala,uses" if table.startswith("edifc") else ""
    db.execute(f"""create or replace temp table projected as
        select 'dbgt' as source, ? as code, ? as source_sha256,
               code||':'||orig_id as id,orig_id,classref{more},
               valid::boolean as is_valid,shape::geometry as geometry
        from read_csv(?,all_varchar=true, max_line_size=16777216) as g
        left join read_csv(?,all_varchar=true) as q using(orig_id)
        """,[code,sha,str(csv_path),str(folder/"quality.csv")])
    n,unique,checked,valid = db.execute("""
        select count(*),count(distinct id),count(is_valid),countif(is_valid) from projected
    """).fetchone()
    with sqlite3.connect(folder/"dbgt.gpkg") as source:
        expected = source.execute(f"select count(*) from {table}").fetchone()[0]
        crs = source.execute(
            "select srs_id from gpkg_geometry_columns where lower(table_name)=?", [table]
        ).fetchall()
    source.close()
    if crs != [(7791,)] or not n or n != expected or n != unique or checked != n:
        raise ValueError("Incomplete DBGT projection")
    tmp = folder/(table+".parquet")
    db.execute("copy projected to ? (format parquet, compression zstd)",[str(tmp)])
    tmp.replace(cache/f"{table}-{code}.parquet")
    print(code,table,n,valid,flush=True)


def build(code,pin):
    sha = pin['sha256']
    key = f"dbgt{code}.zip"
    fetch(key,ROOT+str(int(code)),sha)
    db = duckdb.connect(config={"memory_limit":"2GB","threads":2})
    with TemporaryDirectory(dir=cache) as work:
        folder = Path(work)
        with ZipFile(cache/key) as z:
            if shutil.disk_usage(cache).free < 5*1024**3 + z.getinfo("dbgt.gpkg").file_size*2:
                raise OSError("Insufficient disk reserve")
            with z.open("dbgt.gpkg") as raw, (folder/"dbgt.gpkg").open("wb") as out:
                shutil.copyfileobj(raw,out,1024**2)
        with sqlite3.connect(folder/"dbgt.gpkg") as source:
            present = {name.lower() for name, in source.execute("select name from sqlite_master where type='table'")}
        source.close()
        if set(FIELDS) & present != set(pin["tables"]):
            raise ValueError("Unexpected DBGT layer coverage")
        for table in pin["tables"]:
            extract(db,code,sha,folder,table)
    db.close()


if __name__ == "__main__":
    pins = json.loads(Path("dbgt.json").read_text())
    if set(pins) != set(CODES):
        raise ValueError("Incomplete DBGT lock")
    for code in sys.argv[1:] or CODES:
        build(code,pins[code])
