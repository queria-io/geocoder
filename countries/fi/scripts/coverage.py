import os
from source import db, fetch, prepare

fetch(
    "paavo.csv",
    "https://geo.stat.fi/geoserver/postialue/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=postialue:pno_tilasto_2026&outputFormat=csv&propertyName=postinumeroalue,kunta,he_vakiy,ra_asunn,ra_raky",
    "adab693c1135052b4f1fc452812e68516d09d99c93db499b4261c95624430798",
)
if os.getenv("RYHTI_DIRECT") == "1":
    db.read_parquet(
        ".cache/ryhti-direct/addresses/*/*.parquet", hive_partitioning=False
    ).create_view("points")
    target = ".cache/ryhti-direct/coverage.csv"
else:
    prepare()
    target = ".cache/coverage.csv"
db.execute(f"""copy (
with counts as (select postal_code, count(*) n, count(distinct building_key) buildings,
 count(distinct (coalesce(address_name_fin,address_name_swe),number_part_of_address_number,subdivision_letter_of_address_number,number_part_of_address_number2,subdivision_letter_of_address_number2)) filter(number_part_of_address_number is not null) numbered
 from points group by 1),
 stats as (select postinumeroalue postal_code, nullif(he_vakiy::int,-1) population,nullif(ra_asunn::int,-1) dwellings, nullif(ra_raky::int,-1) structures
 from read_csv('.cache/paavo.csv',all_varchar=true))
select *,coalesce(n,0)/nullif(dwellings,0) per_dwelling, coalesce(n,0)/nullif(structures,0) per_structure
from stats full join counts using(postal_code) order by population desc,postal_code)
to '{target}' (header)""")
