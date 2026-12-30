"""Count possible causes on development rows. Never merge into the Worker build."""

from pathlib import Path

import duckdb

db = duckdb.connect(config={"threads": 3, "memory_limit": "4GB"})
db.execute(Path("models/entries.sql").read_text().split(";")[0])
db.execute("""
create view labels as select * from '.cache/geofa/labels.parquet';
create view assessments as select * from '.cache/geofa/assessments.parquet';
""")
for field in ["bfe", "building", "footprint", "address_key"]:
    groups = db.sql(f"""
    with joined as (
    select panel,a.bfe,a.building,a.footprint, l.postal_code||'/'||fold(l.street)||'/'||lower(l.house_number) as address_key
    from labels l join assessments a using(id))
    select count(*) from (select {field} from joined group by 1 having count(distinct panel)>1)
    """).fetchall()[0][0]
    print(field, "shared groups", groups)
    if groups:
        raise ValueError("Split overlap")
print(
    "dates present, malformed",
    db.sql("""
select count(recorded),count(*) filter(where recorded is not null and try_cast(recorded as date) is null)
from assessments
""").fetchall(),
)
db.execute("""
create table dev as select id,pattern,fold(street) road,lower(house_number) num, postal_code zip,
latitude y, longitude x,local_government_code code from labels where panel='dev';
create table entrances as
select split_part(k,'/',2) road,split_part(k,'/',3) num,v->>2 zip,v->>5 code,
(v->>6)::double y,(v->>7)::double x from '.cache/entries.parquet' where starts_with(k,'h/');
create table exact_evidence as
select a.id,count(*) n,bool_or(a.code=b.code) same_municipality,
min(12742000*asin(sqrt(pow(sin(radians(a.y-b.y)/2),2)+cos(radians(a.y))*cos(radians(b.y))*
pow(sin(radians(a.x-b.x)/2),2)))) d
from dev a join entrances b using(road,num,zip) group by a.id;
create table residuals as
select a.id,
case when bool_or(a.zip=b.zip and regexp_extract(a.num,'[0-9]+')=regexp_extract(b.num,'[0-9]+')) then 'suffix'
when bool_or(a.zip=b.zip) then 'missing number'
when bool_or(a.num=b.num) then 'postal conflict'
when count(b.road)>0 then 'other postal street' else 'no street' end as cause
from (select * from dev anti join exact_evidence using(id)) a left join entrances b using(road) group by a.id;
""")
print(
    "no exact key",
    db.sql(
        "select cause,count(*) from residuals group by cause order by cause"
    ).fetchall(),
)
print(
    "exact sites, multiple, no same municipality, closest beyond 100m, closest beyond 1km",
    db.sql(
        "select count(*),sum(n>1),sum(not same_municipality),sum(d>100),sum(d>1000) from exact_evidence"
    ).fetchall(),
)
print(
    "Copenhagen missing keys",
    db.sql("""
select cause,count(*) from residuals join dev using(id)
where code='0101' group by cause order by cause
""").fetchall(),
)
# Compare normalized street variants on the training partition only.
db.execute("""
create macro short_name(r) as
regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
r,'^sankt','skt'),'^noerre','nr'),'^soendre','sdr'),'^oestre','oe'),'^vestre','v');
create table rescued as
select a.id, count(*) n,min(12742000*asin(sqrt(pow(sin(radians(a.y-b.y)/2),2)+cos(radians(a.y))*cos(radians(b.y))*
pow(sin(radians(a.x-b.x)/2),2)))) d
from (select * from dev join residuals using(id)) a join entrances b
on a.zip=b.zip and a.num=b.num and short_name(a.road)=short_name(b.road)
group by a.id;
""")
print(
    "abbreviation candidates, unique, closest within 100m, beyond 1km",
    db.sql("""
select count(*),sum(n=1),sum(d<=100),sum(d>1000) from rescued
""").fetchall(),
)
