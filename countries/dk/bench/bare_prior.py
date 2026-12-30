"""Compare priors on exact development keys. No new SDB values or input hints."""

from pathlib import Path

import duckdb

db = duckdb.connect(config={"memory_limit": "4GB", "threads": 3})
db.execute(Path("models/entries.sql").read_text().split(";")[0])
db.execute("""
create table inputs as select split_part(filename,'/',2) panel,row_number()over() id,
'h/'||fold(street)||'/'||lower(house_number) k, latitude y,longitude x, street,pattern
from read_json_auto(['.cache/geofa-dev.json','.cache/save-dev-bare.json','.cache/lists-dev.json','.cache/dk2-train.json'],filename=true,union_by_name=true)
where pattern!='standard';
create table candidates as
select panel,id,pattern,street=(v->>0) literal, (v->>4) is null plain,
(v->>9)::int n,(v->>8)::int src,(v->>6)::double lat,(v->>7)::double lon,
coalesce(json_array_length(v,'$[10]'),0) units,
12742000*asin(sqrt(pow(sin(radians(y-lat)/2),2)+cos(radians(y))*cos(radians(lat))*pow(sin(radians(x-lon)/2),2))) d
from inputs join '.cache/entries.parquet' using(k);
create table points as select *,
abs(lat-avg(lat) over(partition by id)) + 0.56*abs(lon-avg(lon) over(partition by id)) as centre
from candidates
""")

if __name__ == "__main__":
    for order in [
        "n desc",
        "n desc, plain desc",
        "plain desc,n desc",
        "n desc,centre",
        "n desc,units",
        "units=0 desc,n desc",
        "n desc,src desc",
        "n asc",
    ]:
        print(
            order,
            db.sql(f"""select panel,count(*),sum(d<=100),sum(d>1000),round(sum(least(1000,d))) from
     (select * from points qualify row_number() over(partition by id order by literal desc,{order},src)=1)
     group by panel order by panel""").fetchall(),
            flush=True,
        )
