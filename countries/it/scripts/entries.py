"""Transform ISTAT localities and generate SDB inputs without the reference files."""
import csv, os
from pathlib import Path
import duckdb
from pyproj import Transformer

db=duckdb.connect(config={'memory_limit':'5GB','threads':3,'temp_directory':'.cache/tmp'})
db.execute("set preserve_insertion_order=false")
db.execute("create view cities as from '.cache/cities.parquet'")
db.execute("create view points as from '.cache/points.parquet'")
db.execute("create view loc as from '.cache/localita.parquet'")
xy=Transformer.from_crs(32632,4326,always_xy=True).transform
with open('.cache/places.csv','w') as f:
    out=csv.writer(f)
    out.writerow(['code','id','name','seat','x','y'])
    for c,id,name,seat,x,y in db.sql("""select code,loc_id,nome,centro_cl,point_x,point_y
    from loc join cities on lpad(pro_com,6,'0')=code and region=cod_reg
    where tipo_loc in (1,2) and nome is not null""").fetchall():
        out.writerow([c,id,name,seat,*xy(x,y)])
db.execute("set variable omit=?", [int(os.getenv('OMIT','0'))])
db.execute(Path('models/entries.sql').read_text())
with open('.cache/indexed.csv') as f:
    regions=[int(r['region']) for r in csv.DictReader(f)]
Path('src/regions.generated.ts').write_text('export const civicRegions = new Set('+str(regions)+');\n')
