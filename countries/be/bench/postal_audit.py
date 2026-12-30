"""Verify street identity and each alias against the exact addressed postal record."""

import os
from pathlib import Path
import duckdb

db = duckdb.connect(config={"threads": 2, "memory_limit": "3GB"})
db.read_parquet(str(Path(os.environ["BE_DATA"]) / "postal-BE-*.parquet")).create_view(
    "postal"
)
db.execute("""
create macro fold(s) as regexp_replace(replace(lower(strip_accents(s)),'ß','ss'),'[^a-z0-9]','','g');
create temp table entries as
select distinct p.id as id,p.sr as sr,p.aliases as aliases from (
 select unnest(from_json(v,'[{"id":"VARCHAR","sr":"BIGINT","aliases":["VARCHAR"]}]')) p
 from '.cache/entries.parquet' where starts_with(k,'n'));
create temp table issued as
select region_code||':'||city_no||':'||street_no||':'||postal_id id,source_row,
list_transform(case when region_code='BE-VLG' then string_split(postal_nl,'/')
 when region_code='BE-WAL' then [citypart_fr,citypart_de] else [] end, lambda x: fold(x)) allowed
from postal where not without_addresses;
""")
counts = db.execute("""
select left(e.id,6),count(distinct e.id),count(distinct e.id) filter(e.sr is not null),
sum(coalesce(len(e.aliases),0)),
count(*) filter(e.sr is not null and (i.id is null or not coalesce(list_has_all(i.allowed,e.aliases),false)))
from entries e left join issued i on i.id=e.id and i.source_row=e.sr
group by 1 order by 1
""").fetchall()
print(counts)
if not counts or any(row[-1] for row in counts):
    raise ValueError("Unknown postal label or source row")
