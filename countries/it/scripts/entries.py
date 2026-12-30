"""Transform ISTAT localities and generate SDB inputs without the reference files."""
import csv, io, os, zipfile
from pathlib import Path
import duckdb
from pyproj import Transformer
from data import boundaries, shapely
from sources import sources
from boundary import build as build_boundaries

build_boundaries()
db=duckdb.connect(config={'memory_limit':'5GB','threads':3,'temp_directory':'.cache/tmp'})
db.execute("set preserve_insertion_order=false")
db.execute("create view cities as from '.cache/cities.parquet'")
db.execute("create view points as from '.cache/points.parquet'")
db.execute("create view loc as from '.cache/localita.parquet'")
# ISTAT changed all Sardinian municipality codes on 2026-01-01.
db.execute("create table sard(old_code varchar primary key, new_code varchar unique not null)")
with zipfile.ZipFile(".cache/sard.zip") as archive:
    member, = [n for n in archive.namelist() if n.endswith(".csv")]
    with archive.open(member) as raw:
        rows = csv.reader(io.TextIOWrapper(raw, encoding="cp1252"), delimiter=";")
        next(rows)
        next(rows)
        db.executemany("insert into sard values (?,?)", [(r[4], r[2]) for r in rows])
db.execute("""
    select if(count(*)=377 and count(new_code)=377 and count(code)=377
              and count(previous)=377, true, error('Incomplete Sardinia crosswalk'))
    from sard full join (select code from cities where region=20) on new_code=code
    full join (select distinct lpad(pro_com,6,'0') as previous from loc where cod_reg=20)
    on previous=old_code
""").fetchall()
xy=Transformer.from_crs(32632,4326,always_xy=True).transform
with open('.cache/places.csv','w') as f:
    out=csv.writer(f)
    out.writerow(['code','id','name','seat','x','y'])
    for c,id,name,seat,x,y in db.sql("""select code,loc_id,nome,centro_cl,point_x,point_y
    from loc left join sard on cod_reg=20 and old_code=lpad(pro_com,6,'0')
    join cities on coalesce(new_code,lpad(pro_com,6,'0'))=code and region=cod_reg
    where tipo_loc in (1,2) and nome is not null""").fetchall():
        out.writerow([c,id,name,seat,*xy(x,y)])
# Resolve retired ASCOT codes only when both the local name and geometry agree.
db.execute("create table reassigned(id varchar primary key, current_code varchar)")
former = db.execute("""
    select p.id,p.code,lon,lat from points p anti join cities using(code)
    where source='ascot'
""").fetchall()
if former:
    files = [str(Path(".cache")/key) for key in sources if key.startswith("fvg")]
    names = dict(db.execute("""
        select istat_comu, min(denominazi) from read_csv(?,all_varchar=true)
        anti join cities on istat_comu=code
        group by istat_comu having count(distinct denominazi)=1
    """,[files]).fetchall())
    current = [(c,n.casefold(),g) for c,n,_,region,g in boundaries() if region==6]
    project = Transformer.from_crs(4326,32632,always_xy=True).transform
    updates = []
    for identifier,old,x,y in former:
        label = names.get(old,"").strip().casefold()
        point = shapely.Point(*project(x,y))
        matches = [c for c,n,g in current if label and n.startswith(label+" ") and g.contains(point)]
        if len(matches)==1:
            updates.append((identifier,matches[0]))
    if updates:
        db.executemany("insert into reassigned values (?,?)",updates)
    print("Retired ASCOT codes, reassigned / total",len(updates),len(former))
db.execute("set variable omit=?", [int(os.getenv('OMIT','0'))])
db.execute(Path('models/entries.sql').read_text())
db.execute(Path('models/municipal_coverage.sql').read_text())
with open('.cache/indexed.csv') as f:
    regions=sorted({int(r['region']) for r in csv.DictReader(f)})
Path('src/regions.generated.ts').write_text('export const civicRegions = new Set('+str(regions)+');\n')
