"""Compare polygon disagreements for the same points at two ISTAT resolutions."""
import io
import json
from pathlib import Path
import sys
from zipfile import ZipFile

import duckdb
from pyproj import CRS, Transformer
import shapefile
import shapely

sys.path.insert(0,"scripts")
from sources import fetch

URL = "https://www.istat.it/storage/cartografia/confini_amministrativi/non_generalizzati/2026/Limiti01012026.zip"
LOCK = "a9075f8d839dcb2b409099703da7bdd37cc214f8967fa7372b32305875ad046f"
cities = {"028060":"padova","035033":"reggio","099014":"rimini"}
cache = Path(".cache")


def areas(path,selected=cities):
    with ZipFile(path) as archive:
        stem, = [n[:-4] for n in archive.namelist()
                 if n.lower().startswith("com") and n.lower().endswith(".shp")]
        if CRS.from_wkt(archive.read(stem+".prj").decode()).to_epsg()!=32632:
            raise ValueError("Expected ISTAT UTM zone 32N")
        with shapefile.Reader(**{
            ext:io.BytesIO(archive.read(stem+"."+ext)) for ext in ("dbf","shp","shx")
        }) as layer:
            return {r.PRO_COM_T:shapely.geometry.shape(layer.shape(r.oid).__geo_interface__)
                    for r in layer.iterRecords() if r.PRO_COM_T in selected}


def main():
    selected = dict(cities)
    if "--entrances" in sys.argv:
        selected = {"022205":"trento","083048":"messina"}
    fetch("istat-detail.zip",URL,LOCK)
    general = areas(cache/"lim",selected)
    detail = areas(cache/"istat-detail.zip",selected)
    db = duckdb.connect(config={"memory_limit":"1GB","threads":1})
    project = Transformer.from_crs(4326,32632,always_xy=True).transform
    report = {}
    for code,name in selected.items():
        x,y = db.execute("select lon,lat from '.cache/points.parquet' where code=? and source=?",[code,name]).fetchnumpy().values()
        points = shapely.points(*project(x,y))
        a,b = general[code],detail[code]
        shapely.prepare(a)
        shapely.prepare(b)
        old = ~shapely.covers(a,points)
        new = ~shapely.covers(b,points)
        distances = shapely.distance(points[new],b)
        report[name] = dict(n=len(points),general=int(old.sum()),detail=int(new.sum()),
                            outside_both=int((old & new).sum()),only_general=int((old & ~new).sum()),
                            only_detail=int((new & ~old).sum()),detail_over100=int(sum(distances>100)),
                            detail_max_m=round(float(max(distances,default=0)),2))
    print(json.dumps(report,indent=2))


if __name__=="__main__":
    main()
