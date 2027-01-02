"""Measure secondary-to-main distances and exact duplicate label ambiguity."""
import json
import duckdb

db = duckdb.connect(config={"memory_limit":"1GB","threads":1})
db.execute("""
    create view entrances as from '.cache/trento.parquet';
    create view surveyed as from '.cache/messina.parquet';
    create macro metres(x,y,u,v) as 12742000*asin(sqrt(
        sin(radians(y-v)/2)**2 + cos(radians(y))*cos(radians(v))*sin(radians(x-u)/2)**2));
""")
report = {}
for name,query in {
    "trento_secondary":"""
        select metres(a.lon,a.lat,b.lon,b.lat) as d
        from entrances a join entrances b
        on a.street=b.street and a.num=b.num and a.suffix is not distinct from b.suffix
        where a.tipo_num='secondario' and b.tipo_num='principale'
    """,
    "messina_equal_label_pairs":"""
        select metres(a.lon,a.lat,b.lon,b.lat) as d
        from surveyed a join surveyed b
        on a.street=b.street and a.num=b.num and a.suffix is not distinct from b.suffix
        where a.id<b.id
    """,
}.items():
    result = db.sql(f"""
        select count(*) as n,round(quantile_disc(d,0.5),2) as p50_m,
               round(quantile_disc(d,0.95),2) as p95_m,
               round(max(d),2) as max_m,countif(d>100) as over100,
               countif(d>1000) as over1000
        from ({query})
    """)
    report[name]=dict(zip(result.columns,result.fetchall()[0]))
print(json.dumps(report,indent=2))
