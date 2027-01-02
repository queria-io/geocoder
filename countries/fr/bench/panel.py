"""Closed parcel diagnostic. Never export transaction rows or index them."""

import hashlib
from pathlib import Path
from urllib.request import urlretrieve

import duckdb

path = Path(".cache/dvf.csv.gz")
if not path.exists():
    urlretrieve(
        "https://static.data.gouv.fr/resources/demandes-de-valeurs-foncieres-geolocalisees/20261020-114825/full-2026-s1.csv.gz",
        path,
    )
assert (
    hashlib.sha256(path.read_bytes()).hexdigest()
    == "18f4c6a2e7cfe333e3561a6415389099b20d274a7cce5522227f2c9ab8c8afd9"
)
db = duckdb.connect(config={"memory_limit": "4GB", "threads": 3})
db.execute("""
create temp table homes as
select code_departement as dep,code_commune as city,type_local as kind,
concat_ws(' ',adresse_numero,adresse_suffixe,adresse_nom_voie,code_postal,nom_commune) as address,
id_parcelle as parcel, latitude::double as lat, longitude::double as lon
from read_csv('.cache/dvf.csv.gz',all_varchar=true)
where type_local in ('Maison','Appartement') and adresse_numero is not null and adresse_nom_voie is not null
and code_postal is not null and id_parcelle is not null and latitude is not null and longitude is not null;
create temp table samples as
with clean as (
 select distinct * from homes
 qualify min(address) over(partition by parcel)=max(address) over(partition by parcel)
 and min(parcel) over(partition by city,address)=max(parcel) over(partition by city,address))
select dep,city,kind,address,lat,lon,sha256('fr1/'||city) as split,sha256('fr1/'||parcel) as seed
from clean qualify row_number() over(partition by parcel order by kind,address,lat,lon)=1
""")
print(db.execute("select count(*),count(distinct dep) from samples").fetchall())
for name, op in [("dev", ">="), ("check", "<")]:
    file = Path(".cache/" + name + ".json")
    db.execute(f"""copy (select * exclude(split,seed) from samples where left(split,1) {op} '3'
    order by dep,seed) to '{file}' (format json,array)""")
    print(
        name,
        hashlib.sha256(file.read_bytes()).hexdigest(),
        db.execute(
            f"select count(*) from samples where left(split,1) {op} '3'"
        ).fetchone(),
    )
