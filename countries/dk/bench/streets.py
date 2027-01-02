import os

import duckdb

db = duckdb.connect(config={"threads": 3, "memory_limit": "5GB"})
db.execute(
    """copy (
with h as (
select street,postal_code,postal_town,local_government_code,house_number,
avg(latitude) as lat,avg(longitude) as lon from '.cache/addresses.parquet'
join '.cache/municipalities.parquet' using(source_row)
where ($national or if($save,local_government_code='0751',local_government_code in ('0101','0825'))) group by all)
select street as name,postal_code as postcode,postal_town as city,local_government_code as citycode,
md5(street||postal_code||local_government_code) as id,'street' as type,0 as importance,
avg(lat) as lat,avg(lon) as lon,
json_group_object(house_number,json_object('lat',lat,'lon',lon)) as housenumbers
from h group by street,postal_code,postal_town,local_government_code order by id
) to '.cache/streets.ndjson' (format json)""",
    {"save": os.getenv("SAVE") == "1", "national": os.getenv("NATIONAL") == "1"},
)
