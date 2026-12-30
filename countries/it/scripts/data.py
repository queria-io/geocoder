import lombardy
import municipal
import registers
import entrances
import csv, io, shutil, zipfile
from pathlib import Path
import duckdb, shapefile, shapely
from pyproj import Transformer
from sources import cache
from regions import convert

def boundaries():
    with zipfile.ZipFile(cache/'lim') as z:
        def layer(name):
            stem=next(p[:-4] for p in z.namelist() if p.startswith(name) and p.endswith('.shp'))
            return shapefile.Reader(**{e:io.BytesIO(z.read(stem+'.'+e)) for e in ('shp','shx','dbf')})
        provinces={r.COD_UTS:r.SIGLA for r in layer('Prov').iterRecords()}
        for item in layer('Com').iterShapeRecords():
            r=item.record
            yield r.PRO_COM_T,r.COMUNE,provinces[r.COD_UTS],r.COD_REG,shapely.geometry.shape(item.shape.__geo_interface__)

if __name__=='__main__':
    convert()
    transform=Transformer.from_crs(32632,4326,always_xy=True).transform
    with (cache/'cities.csv').open('w') as f:
        out=csv.writer(f)
        out.writerow(['code','city','province','region','lon','lat'])
        for *row,geom in boundaries():
            pt=geom.representative_point()
            out.writerow([*row,*transform(pt.x,pt.y)])
    with zipfile.ZipFile(cache/'loc') as z, (cache/'loc.tsv').open('w') as f:
        with z.open(next(x for x in z.namelist() if x.endswith('.csv'))) as raw:
            shutil.copyfileobj(io.TextIOWrapper(raw,encoding='cp1252'),f)
    db=duckdb.connect(config={'memory_limit':'3GB','threads':3})
    entrances.project(db)
    registers.project(db)
    municipal.project(db)
    lombardy.project(db)
    lombardy.roads(db)
    db.execute(Path('models/data.sql').read_text())
    for name in ('cities','points','localita'):
        print(name, db.execute(f'select count(*) from {name}').fetchone()[0])
        db.execute(f"copy {name} to '.cache/{name}.parquet' (format parquet,compression zstd)")
