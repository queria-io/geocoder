"""Build an isolated Photon input from MB source records without reading truth."""
from pathlib import Path
import json
import os
import sys
import duckdb

root=Path(sys.argv[1]).resolve()
out=Path(sys.argv[2]).resolve()
c=duckdb.connect(config={"threads":2,"memory_limit":"2GB","extension_directory":os.getenv("EXT_DIR",str(root/"ext"))})
c.execute("load spatial")
c.execute(f"create view roads as from '{root}/nrn/MB.parquet'")
c.execute(f"create view points as from '{root}/oda/MB.parquet'")
# The import format does not model number ranges. Expand short blocks and keep
# the bound on expansion explicit. Long rural ranges can span 648,985 numbers.
c.execute("""create temp table candidates as
with sides as (
 select fid,unnest(['L','R']) side,unnest([l_stname_c,r_stname_c]) street,
 unnest([l_placenam,r_placenam]) city,unnest([l_hnumf,r_hnumf])::int a,
 unnest([l_hnuml,r_hnuml])::int b,st_transform(st_geomfromwkb(wkb),'EPSG:4617','EPSG:4326',always_xy:=true) line
 from roads
), numbers as (
 select *, unnest(range(least(a,b),greatest(a,b)+1,if((a-b)%2=0,2,1))) n
 from sides where a>0 and b>0 and abs(b-a)<1000
 and lower(street) not in ('none','unknown','not applicable')
 and lower(city) not in ('none','unknown','not applicable') and st_geometrytype(line)='LINESTRING'
), located as (
 select *,st_lineinterpolatepoint(line,if(a=b,0.5,(n-a)/(b-a))) pos from numbers
)
select 'ODA' src,'p'||id pid,street_no num,street,csdname city,latitude y,longitude x
from points where regexp_full_match(street_no,'[0-9]+[a-zA-Z]?') and street is not null and csdname is not null
union all
select 'NRN','r'||fid||side||n,n::varchar,street,city,st_y(pos),st_x(pos) from located""")
if "--register" in sys.argv[3:]:
    c.read_parquet(str(root / "nar/MB.parquet")).create_view("civic")
    c.execute("create view locations as " + Path("models/nar.sql").read_text())
    c.execute("""insert into candidates
        select 'NAR', 'n'||id, street_no, street, csdname, latitude, longitude
        from locations where regexp_full_match(street_no, '[0-9]+[a-zA-Z]?')
        and street is not null and csdname is not null""")
if "--blockface" in sys.argv[3:]:
    c.read_parquet(str(root / "nar/MB.parquet")).create_view("raw_register")
    c.execute("""create or replace view civic as select * replace
          (bf_reppoint_latitude as bg_latitude,bf_reppoint_longitude as bg_longitude)
          from raw_register where bg_latitude is null and bf_reppoint_latitude between 40 and 85
          and bf_reppoint_longitude between -142 and -50""")
    c.execute("create view blocks as " + Path("models/nar.sql").read_text())
    c.execute("""insert into candidates
        select 'BF', 'b'||id, street_no, street, csdname, latitude, longitude
        from blocks where regexp_full_match(street_no, '[1-9][0-9]*[a-zA-Z]?')
        and street is not null and csdname is not null""")
print(c.sql("select src,count(*) from candidates group by all").fetchall())
with out.open("w") as f:
    print(json.dumps(dict(type="NominatimDumpFile",content=dict(version="0.1.0",generator="canada-reference",features=dict(has_addresslines=False)))),file=f)
    print(json.dumps(dict(type="CountryInfo",content=[dict(country_code="ca",name=dict(name="Canada"))])),file=f)
    c.execute("""select json_object('type','Place','content',json_object(
      'place_id',pid,'object_type',src,'osm_key','place','osm_value','house',
      'address_type','house','rank_address',30,'housenumber',num,'country_code','ca',
      'address',json_object('street',street,'city',city,'state',['Manitoba','MB']),'centroid',[x,y]))
      from candidates order by pid""")
    while rows:=c.fetchmany(4096):
        f.writelines(s+'\n' for s, in rows)
