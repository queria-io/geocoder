"""Synthetic linkage tests. No municipal download or SDB output required."""

from pathlib import Path
import duckdb

db = duckdb.connect(config={"threads": 1, "memory_limit": "256MB"})
db.execute("""
create table raw as
select 'BE-WAL' region_code,'current' status,'Verviers' municipality_name_fr,
'99999' municipality_id, '9999' postcode, 'Rue Fictive' streetname_fr,
null streetname_de, null streetname_nl, null municipality_name_nl, null municipality_name_de,
null postname_fr, null postname_nl, n::varchar house_number, ref address_id,
t street_id,b box_number, y latitude, x longitude
from (values
(1,'base','1',null,null,null),
(1,'unit','1','A',null,null),
(2,'present','1',null,50.0,5.0),
(2,'missing','1','A',null,null),
(3,'first','1',null,null,null),
(3,'second','2',null,null,null),
(4,'duplicate','1',null,null,null),
(5,'wrong_post','1',null,null,null),
(6,'invalid','1',null,null,null)
) f(n,ref,t,b,y,x);
create table verviers as
select row_number() over() source_row, repeat('a',64) source_sha256,
case when n=5 then '9998' else '9999' end code_posta,
'Rue Fictive '||n adresse, case when n=6 then '0,0' else '50.1,5.3' end geo_point_2d
from (values (1),(2),(3),(4),(4),(5),(6)) v(n);
""")
db.execute(Path("models/verviers.sql").read_text())
assert db.execute("select h,split_part(a,':',4),y,x from additions").fetchall() == [
    ("1", "base", 5010000, 530000)
]
