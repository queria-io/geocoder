"""Stream INE polygons in the projected source CRS to the local build."""

from osgeo import ogr
import sys

ogr.UseExceptions()
source = ogr.Open(sys.argv[1])
layer = source.GetLayer()
if layer.GetSpatialRef().GetAuthorityCode(None) != "25830":
    raise ValueError("Unexpected INE projection")
for f in layer:
    print(f["CUSEC"], bytes(f.GetGeometryRef().ExportToWkb(ogr.wkbNDR)).hex())
