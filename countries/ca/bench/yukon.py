"""Source round trips before and after adding active GeoYukon addresses."""
import sys
from pathlib import Path
import duckdb
from prepare import sha,write

db=duckdb.connect(config={"threads":1,"memory_limit":"512MB"})
db.read_parquet(str(Path(sys.argv[1])/"yukon/Civic_Address_Point.parquet")).create_view("civic")
db.execute("create view sites as "+Path("models/yukon.sql").read_text())
print(db.sql("select count(*),count(distinct (street_no,street,csdname)) from sites where csdname is not null").fetchall())
sample=db.sql("""select id,street_no,street,csdname,latitude,longitude from sites
 where csdname is not null and regexp_full_match(street_no,'[1-9][0-9]*')
 order by md5('ca1'||id) limit 500""").fetchall()
write(Path(".cache"),"yukon",{sha(k):dict(id=k,region="YT",city=t,address=f"{n} {s}, {t}, YT",
 source="GeoYukon",kind="civic",lat=y,lng=x) for k,n,s,t,y,x in sample})
