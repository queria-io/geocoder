"""Generate parser and lookup checks. No independent labels."""
import duckdb

db = duckdb.connect(config={"memory_limit": "1200MB", "threads": 1})
db.execute("""
    create view points as
    from read_parquet('.cache/entries.parquet') where k like 'P:%';
    copy (select pc,district from points order by pc) to '.cache/units.csv' (header false);
    copy (select pc,latitude,longitude,district,record from points
        qualify row_number() over(partition by district order by sha256('gb-v1'||pc))<=1000
        order by district,pc) to '.cache/panel.json' (format json, array);
    copy (select left(k,1) kind, sum(n) as rows, count(*) as keys, max(n) as largest
        from (select k,count(*) n from '.cache/entries.parquet' group by k)
        group by 1 order by 1) to '.cache/groups.csv' (header);
""")
db.execute("""
    copy (select avg(latitude) latitude, avg(longitude) longitude, count(*) n
        from '.cache/entries.parquet' where k like 'G:%' group by k
        order by n desc,k limit 10) to '.cache/dense.json' (format json,array)
""")
