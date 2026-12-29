from project import db
db.execute("""create view hk as select * from read_parquet('.cache/B[EW].parquet')""")
print(db.sql("""select state, quality, count(*), count(oid), count(distinct oid), count(plz), count(street),count(house),count(municipality) from hk group by all""").fetchall())
db.execute("""copy (
with postal as (select state,count(*) places,count(distinct plz) codes from '.cache/DE.parquet' where state is not null group by state),
points as (select state,count(*) records,count(distinct (municipality,street,house,suffix,plz)) addresses from hk where quality in ('A','B') group by state)
select * from postal left join points using(state) order by state
) to '.cache/coverage.csv' (header)""")
