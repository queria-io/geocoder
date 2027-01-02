import os
from paavo import prepare_paavo
from source import db, prepare

prepare_paavo()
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
 stats as (select postinumeroalue postal_code, he_vakiy population,ra_asunn dwellings,ra_raky structures
 from '.cache/paavo.parquet')
select *,coalesce(n,0)/nullif(dwellings,0) per_dwelling, coalesce(n,0)/nullif(structures,0) per_structure
from stats full join counts using(postal_code) order by population desc,postal_code)
to '{target}' (header)""")
