"""Partition generalized ISTAT municipalities into SDB lookup rows."""
import csv
import json
from math import floor
from pathlib import Path

from pyproj import Transformer
import shapely

from data import boundaries


def polygons(g):
    if g.is_empty:
        return
    if g.geom_type == "Polygon":
        yield g
    elif g.geom_type in ("MultiPolygon","GeometryCollection"):
        for part in g.geoms:
            yield from polygons(part)


def build():
    xy = Transformer.from_crs(32632,4326,always_xy=True).transform
    dest = Path(".cache/boundaries.csv")
    tmp = dest.with_suffix(".tmp")
    seen = set()
    largest = 0
    with tmp.open("w") as f:
        out = csv.writer(f)
        out.writerow(["k","v"])
        for code,city,province,region,shape in boundaries():
            interior = shape.representative_point()
            lon,lat = xy(interior.x,interior.y)
            base = ["municipality",code,city,province,region,"istat",code,
                    round(lon,7),round(lat,7),"","",None]
            geom = shapely.transform(shape,xy,interleaved=False)
            if not geom.is_valid:
                geom = shapely.make_valid(geom)
            west,south,east,north = (floor(x*20) for x in geom.bounds)
            for x in range(west,east+1):
                for y in range(south,north+1):
                    box = shapely.box(x/20,y/20,(x+1)/20,(y+1)/20)
                    for part in polygons(geom.intersection(box)):
                        rings = [[[round(a,7),round(b,7)] for a,b in ring.coords]
                                 for ring in (part.exterior,*part.interiors)]
                        row = json.dumps([*base,rings],separators=(",",":"))
                        out.writerow([f"b:{x}:{y}",row])
                        largest = max(largest,len(row))
                        seen.add(code)
    if len(seen) != 7896:
        raise ValueError("Incomplete municipality partition")
    tmp.replace(dest)
    print("Boundary municipalities and largest row",len(seen),largest)


if __name__ == "__main__":
    build()
