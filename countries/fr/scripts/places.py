"""Index locality labels separately from roads. A locality has no house number."""

import csv
import hashlib
import json
import os
import time
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlretrieve

import duckdb
from ign_access import fetch

db = duckdb.connect(config={"memory_limit": "3GB", "threads": 2})
db.execute(Path("macros/keys.sql").read_text())
files = []
folder = Path(".cache/places")
folder.mkdir(exist_ok=True)
for p in sorted(Path(".cache/points").glob("*.parquet")):
    dest = folder / p.name
    files.append(str(dest))
    if dest.exists() and dest.stat().st_mtime > max(
        p.stat().st_mtime, Path(__file__).stat().st_mtime
    ):
        continue
    tmp = dest.with_suffix(".part")
    db.execute(f"""copy (
      with places as (
        select code_postal z,code_insee c,nom_commune town,min(updated) stamp,
        nom_ancienne_commune old,department dep,trim(label) place,
        median(latitude) a,median(longitude) b,count(*) n
        from (select *, unnest(string_split(nom_ld,';')) label from read_parquet('{p}')
        where code_postal is not null and nom_ld is not null)
        where norm(label)<>'' group by all
      )
      select 'l/'||z||'/'||norm(place) k,
      to_json(struct_pack(z:=z,c:=c,town:=town,old:=old,dep:=dep,stamp:=stamp,place:=place,a:=a,b:=b,n:=n))::varchar v
      from places
    ) to '{tmp}' (format parquet)""")
    tmp.replace(dest)

if os.environ.get("PRE_SURVEY") == "1":
    db.execute(
        "copy (select * from read_parquet(?)) to '.cache/places.parquet' (format parquet)",
        [files],
    )
    raise SystemExit(0)

cache = Path(".cache/research")
cache.mkdir(exist_ok=True)
postal = cache / "postal"
if not postal.exists():
    urlretrieve(
        "https://data.laposte.fr/data-fair/api/v1/datasets/laposte-hexasmal/raw", postal
    )
if (
    hashlib.sha256(postal.read_bytes()).hexdigest()
    != "f921ac020ca3b9efebd8f0d01782555fb70d63d1ae36535109c67e4a74bd6e22"
):
    raise ValueError("Check updated La Poste release before changing the pinned digest")
seats = {}
receipts = []
for i in range(0, 40000, 5000):
    path = cache / ("seat" + str(i))
    url = "https://data.geopf.fr/wfs/ows?" + urlencode(
        dict(
            SERVICE="WFS",
            VERSION="2.0.0",
            REQUEST="GetFeature",
            TYPENAMES="LIMITES_ADMINISTRATIVES_EXPRESS.LATEST:chef_lieu_de_commune",
            OUTPUTFORMAT="application/json",
            SRSNAME="EPSG:4326",
            COUNT=5000,
            STARTINDEX=i,
        )
    )
    if not path.exists():
        time.sleep(1.2)
        path.write_bytes(fetch(url, timeout=90).read())
    j = json.loads(path.read_text())
    receipts.append(
        dict(
            url=url,
            date=j["timeStamp"],
            sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
            rows=len(j["features"]),
        )
    )
    for record in j["features"]:
        prop = record["properties"]
        c = prop["code_insee_de_la_commune"]
        b, a = record["geometry"]["coordinates"][:2]
        seats[c] = dict(
            c=c,
            town=prop["nom_officiel"],
            id=prop["cleabs"],
            a=a,
            b=b,
            stamp=j["timeStamp"][:10],
        )
    if i + len(j["features"]) >= j["numberMatched"]:
        break
if len(seats) != j["numberMatched"]:
    raise ValueError("Incomplete seat directory")
(cache / "seats.json").write_text(json.dumps(receipts))
seen = set()
with (cache / "municipalities.csv").open("w") as f:
    w = csv.writer(f)
    w.writerow(["k", "v"])
    for c, _, z, _, _ in list(
        csv.reader(postal.read_text(encoding="latin1").splitlines(), delimiter=";")
    )[1:]:
        if c in seats and (c, z) not in seen:
            seen.add((c, z))
            w.writerow(["m/" + z, json.dumps(seats[c], ensure_ascii=False)])
cog = cache / "cog.csv"
if not cog.exists():
    urlretrieve(
        "https://www.insee.fr/fr/statistiques/fichier/8740222/v_commune_depuis_1943.csv",
        cog,
    )
if (
    hashlib.sha256(cog.read_bytes()).hexdigest()
    != "08c532ed8dade0a048aa4e1d72b8a25852a3aa05ce79c7911276031235d6eeee"
):
    raise ValueError("Review changed COG file")
db.execute("""
create temp table names as select * from read_csv('.cache/research/cog.csv',all_varchar=true) where typecom='COM';
create temp table postal as select right(k,5) z,v::json->>'c' c from read_csv('.cache/research/municipalities.csv',all_varchar=true);
create temp table fiscal as
 select distinct 'f/'||z||'/'||norm(t.libelle) k,
 to_json(struct_pack(c:=c,town:=n.libelle,stamp:=t.updated,row_number:=t.source_row))::varchar v
 from read_parquet('.cache/topo/*/*.parquet',hive_partitioning=false) t
 join postal on t.code_dep||t.code_commune=c
 join names n on n.com=c and n.date_fin is null
 where t.code_type_topo='13' and t.annulation is null and norm(t.libelle)<>norm(n.libelle);
create temp table historical as
 select distinct 'h/'||z||'/'||norm(a.libelle) k, to_json(struct_pack(c:=c,town:=b.libelle))::varchar v
 from names a join names b on a.com=b.com and a.date_fin=b.date_debut join postal on a.com=c
 where b.date_fin is null and a.date_fin>='2010-01-01' and norm(a.libelle)<>norm(b.libelle);
""")
print(len(seats), len(seen), db.execute("from historical select count(*)").fetchone())
db.execute(
    "copy (select * from read_parquet(?) union all select * from read_csv('.cache/research/municipalities.csv',all_varchar=true) union all from historical union all from fiscal union all from read_parquet('.cache/aliases.parquet')) to '.cache/places.parquet' (format parquet)",
    [files],
)
