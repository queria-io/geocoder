import duckdb

d = duckdb.connect(config={"memory_limit": "3GB", "threads": 2})
print(
    d.sql("""with pairs as (
select x.oid,split_part(y.id,':',2) pred from read_json_auto('.cache/dev.json') with ordinality x
join read_json('.cache/dev-plain.ids',columns={id:'varchar'},records=false) with ordinality y using(ordinality)
), hk as (select * from '.cache/BW.parquet')
select a.street=b.street same_street, a.district is distinct from b.district district_diff, count(*) from pairs p join hk a using(oid) join hk b on b.oid=p.pred where p.pred<>a.oid group by all""").fetchall()
)
