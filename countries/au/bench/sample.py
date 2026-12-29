"""Create private diagnostic panels. Never use these as independent truth."""
import duckdb
import sys
from pathlib import Path

db = duckdb.connect(config={"memory_limit":"2GB","threads":2})
out = Path(".cache")
out.mkdir(exist_ok=True)
source, council = sys.argv[1:]
db.execute("""
create temp table sample as
with candidates as (
  select state as region, gnaf_pid as id, flat_number, number_first, number_last,
    street_name, street_type, street_suffix, locality_name, postcode,
    latitude::double as latitude, longitude::double as longitude,
    if(flat_number is null,'number','unit') as kind
  from read_parquet(?)
  where number_first is not null and postcode is not null
)
select * from candidates
qualify row_number() over(partition by region,kind order by md5('au-1/'||id))<=500
""",[source])
db.execute("""copy (
select id,region,kind,latitude,longitude, 'Minus34' as source, 'spelling' as suite,
  concat_ws(' ',flat_number,concat_ws('-',number_first,number_last),street_name,
            street_type,street_suffix,locality_name,region,postcode) as input
from sample order by id) to '.cache/spelling.json' (format json,array)""")
db.execute("""copy (
select source_index as id, upper(state) as region,
  if(unit_number is null,'number','unit') as kind, latitude,longitude,
  'Brisbane City Council' as source,'practical' as suite,
  concat_ws(' ',concat_ws('/',unit_number,house_number),street_name,street_type,
            street_suffix,suburb,state,postcode) as input
from read_parquet(?) where latitude is not null and house_number is not null
  and address_use_type='Uprn (Official Location)'
order by md5('au-1/'||source_index) limit 10000
) to '.cache/practical.json' (format json,array)""",[council])
