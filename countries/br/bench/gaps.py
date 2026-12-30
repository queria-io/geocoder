"""Describe coverage gaps on Rio development inputs only."""

import duckdb

db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
print(
    db.execute("""
with streets as (
select trim(regexp_replace(strip_accents(upper(logradouro)), '[^A-Z0-9]+',' ','g')) street,
       count(*) c,count(distinct cep) p,
       (max(lat)-min(lat))*111000 y,(max(lon)-min(lon))*102000 x,
       avg(lat) la,avg(lon) lo
from '.cache/ipea/municipio_logradouro_numero_cep.parquet'
where code_muni=3304557 group by 1
), classified as (
select case when g.street is null then 'parse'
            when c is null then 'absent'
            when c=1 then 'singleton'
            when p>1 then 'multiple postal codes'
            when x*x+y*y<40000 then 'compact'
            else 'other' end category,
       sqrt(((lat-la)*111000)^2+((lon-lo)*102000)^2) d
from '.cache/gaps.jsonl' g left join streets using(street)
)
select category,count(*),countif(d<=100),countif(d>1000)
from classified group by 1 order by 1
""").fetchall()
)
