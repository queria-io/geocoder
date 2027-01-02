"""Private assessment controls. See bench/README.md for lineage limits."""
from pathlib import Path
import csv
import hashlib
import json
import os
import sys
import zipfile
import shutil

import duckdb

root = Path(sys.argv[1]).resolve()
cache = Path(".cache")
db = duckdb.connect(config={"threads": 2, "memory_limit": "3GB",
                             "extension_directory": os.environ.get("EXT_DIR", str(root / "ext"))})
db.execute("load spatial; set preserve_insertion_order=false")
def qc():
    path = root / "qc.gpkg"
    if not path.exists():
        with zipfile.ZipFile(root / "qc.zip") as z:
            member, = [n for n in z.namelist() if n.endswith(".gpkg")]
            with z.open(member) as src, path.with_suffix(".part").open("wb") as out:
                shutil.copyfileobj(src, out, 1 << 20)
            path.with_suffix(".part").replace(path)
    for tag in ("LIEN_ADRESSE", "GENERIQUE_ADRESSE", "ORIENTATION_ADRESSE"):
        db.execute(f"""create temp table {tag} as select code, descriptio label from
          st_read('/vsizip/{root}/qc.zip/Role2026_geopackage/Domaines de valeurs/CODE_{tag}.dbf')""")
    db.execute(f"""create temp table towns as select mcode, munnom from
        read_csv('{root}/mun.csv', header=true, all_varchar=true)""")
    for name, layer, cols, where in [
        ("geo", "rol_unite_p", "id_provinc, identifiant, code_mun, st_x(st_centroid(geom)) x, st_y(st_centroid(geom)) y", "rejet=0 and st_numgeometries(geom)=1"),
        ("housing", "b05v_unite_evaln", "id_provinc, identifiant, rl0311a units", "try_cast(rl0311a as int)>0"),
        ("street", "b05v_adr_unite_evaln", """id_provinc, identifiant, try_cast(rl0101a as int) num,
            rl0101e typ, rl0101f link, rl0101g streetname, rl0101h direction""",
         "try_cast(rl0101a as int)>0 and rl0101b is null and rl0101c is null and rl0101g is not null")]:
        db.execute(f"""create temp table {name} as select {cols}
            from st_read('{path}',layer='{layer}_2026') where {where}""")
        print(name,db.sql(f"select count(*) from {name}").fetchall(), flush=True)
    return """select g.id_provinc as id, cast(s.num as varchar) as num,
      concat_ws(' ',t.label,l.label,s.streetname,d.label) as street, m.munnom as city,
      g.y as lat,g.x as lng,if(try_cast(h.units as int)>1,'multi','single') as kind
      from geo g join housing h using(id_provinc)
      join street s using(id_provinc) join towns m on g.code_mun=m.mcode
      left join GENERIQUE_ADRESSE t on s.typ=t.code
      left join LIEN_ADRESSE l on s.link=l.code
      left join ORIENTATION_ADRESSE d on s.direction=d.code
      where (s.typ is null or t.label is not null) and (s.link is null or l.label is not null)
      and (s.direction is null or d.label is not null)
      and m.munnom not in ('Gatineau','Laval','Longueuil','Montréal','Québec',
        'Repentigny','Rimouski','Rouyn-Noranda')"""


def ab():
    return f"""with parcels as (
      select roll_number id, split_part(address,' ',1) as num,
        regexp_replace(address,'^[0-9]+ +','') as street,
        st_geomfromtext(multipolygon) as shape
      from read_csv('{root}/ab.csv',header=true, all_varchar=true, delim=',', quote='"')
      where property_type='LI' and regexp_matches(address,'^[1-9][0-9]* +[^0-9 ]|^[1-9][0-9]* +[0-9]+ +[A-Z]')
    ), locations as (
      select *,st_pointonsurface(shape) pt from parcels where st_isvalid(shape)
    )
    select id,num,street,'Calgary' as city,st_y(pt) lat,st_x(pt) lng,
      'residential_assessment' as kind from locations"""

def bc():
    return f"""with residential as (
      select land_coordinate from read_csv('{root}/zoning.csv',delim=';',all_varchar=true)
      group by 1 having bool_and(zoning_classification in ('Residential','Residential Inclusive'))
    ), lookup as (
      select site_id, tax_coord from read_csv('{root}/tax.csv',delim=';',all_varchar=true)
      join residential on tax_coord=land_coordinate
      qualify count(*) over(partition by site_id)=1
    ), parcels as (
      select site_id as id, civic_number as num, streetname as street, st_geomfromgeojson(geom) shape
      from read_csv('{root}/bc.csv',delim=';',quote='"',all_varchar=true)
      join lookup using(site_id)
    ), locations as (
      select *,st_pointonsurface(shape) pt from parcels where st_isvalid(shape)
    )
    select id,num,street,'Vancouver' as city,st_y(pt) lat,st_x(pt) lng,
      'residential_zoning' as kind from locations"""

def export(region, sql):
    target = cache / (region + "-controls.parquet")
    db.execute(f"""copy (with raw as ({sql}),
        clean as (select *, regexp_replace(lower(strip_accents(city || ' ' || num || ' ' || street)),
            '[^a-z0-9]','','g') as label from raw where lat between 40 and 85
            and lng between -142 and -50 and regexp_full_match(num,'[1-9][0-9]*')
            and length(trim(street))>0 and id is not null)
        select * from clean qualify count(*) over(partition by label)=1
            and count(*) over(partition by id)=1
            and count(*) over(partition by lat,lng)=1)
        to '{target}' (format parquet,compression zstd)""")
    print(region,db.sql(f"select kind,count(*) from '{target}' group by kind").fetchall(),flush=True)

if __name__ == "__main__":
    for region in sys.argv[2:]:
        export(region, globals()[region.lower()]())
