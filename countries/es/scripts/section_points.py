"""Use the system GDAL bindings for the official UTM zone 30 shapefile."""

import csv
import math
import sys
from osgeo import ogr, osr

ogr.UseExceptions()
dataset = ogr.Open(sys.argv[1])
layer = dataset.GetLayer()
crs = layer.GetSpatialRef()
if crs.GetAuthorityCode(None) != "25830":
    raise ValueError("Unexpected INE projection")
target = osr.SpatialReference()
target.ImportFromEPSG(4326)
target.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
transform = osr.CoordinateTransformation(crs, target)
out = csv.writer(sys.stdout)
out.writerow(["row_id", "cusec", "cumun", "nmun", "longitude", "latitude", "radius_m"])
for f in layer:
    geom = f.GetGeometryRef()
    p = geom.PointOnSurface()
    if not geom.Contains(p):
        raise ValueError("Exterior representative point")
    xmin, xmax, ymin, ymax = geom.GetEnvelope()
    x, y = p.GetX(), p.GetY()
    radius = math.ceil(math.hypot(max(x - xmin, xmax - x), max(y - ymin, ymax - y)))
    lon, lat, _ = transform.TransformPoint(x, y)
    if not (27 < lat < 44 and -19 < lon < 5):
        raise ValueError("Unexpected extent")
    out.writerow([f.GetFID() + 1, f["CUSEC"], f["CUMUN"], f["NMUN"], lon, lat, radius])
