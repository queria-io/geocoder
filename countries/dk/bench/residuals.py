"""Aggregate only. Keep municipal labels out of the build."""

from pathlib import Path

import duckdb

db = duckdb.connect(config={"threads": 1, "memory_limit": "1GB"})
db.execute(Path("models/entries.sql").read_text().split(";")[0])
# These rows are the same municipal projection used in the restricted SDB.
print(
    db.execute("""
with sites as (
 select distinct fold(street) as road, lower(house_number) as num, postal_code as postal
 from '.cache/save-local/.cache/entries.parquet',
 lateral (select v->>0 as street,v->>1 as house_number,v->>2 as postal_code)
 where starts_with(k,'h/')
), labels as (
 select fold(street) as road, lower(house_number) as num, postal_code as postal,id
 from read_json_auto('.cache/save-check.json',columns={
 'id':'varchar','street':'varchar','house_number':'varchar','postal_code':'varchar'})
), evidence as (
 select id,
 case when bool_or(s.num=l.num and s.postal=l.postal) then 'exact key'
      when bool_or(s.num=l.num) then 'postal conflict'
      when bool_or(s.postal=l.postal and regexp_extract(s.num,'[0-9]+')=regexp_extract(l.num,'[0-9]+')) then 'suffix conflict'
      when bool_or(s.postal=l.postal) then 'number absent on street'
      when count(s.road)>0 then 'street in another postcode'
      else 'street unavailable' end as cause
 from labels l left join sites s using(road) group by id
)
select cause,count(*) from evidence group by cause order by cause
""").fetchall()
)
