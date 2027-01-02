"""Extract named WFS road axes from one pinned-shape page with system GDAL."""

import csv
from pathlib import Path
import sys
from osgeo import gdal, ogr

ogr.UseExceptions()
gdal.SetConfigOption("SHAPE_ENCODING", "ISO-8859-1")
page = Path(sys.argv[1])
ds = ogr.Open("/vsizip/" + str(page.resolve()))
layer = ds.GetLayerByName("v_vialLine")
if layer.GetSpatialRef().GetAuthorityCode(None) != "4258":
    raise ValueError("Unexpected road projection")
out = csv.writer(sys.stdout)
out.writerow(
    [
        "id_vial",
        "ine_via",
        "ine_mun",
        "nom_tip_via",
        "nom_via",
        "fuente",
        "geometry_hex",
    ]
)
for f in layer:
    geom = f.GetGeometryRef()
    if (
        not geom
        or geom.IsEmpty()
        or geom.GetGeometryName() not in ("MULTILINESTRING", "LINESTRING")
    ):
        raise ValueError("Expected road lines")
    # WFS 2.0 SHAPE-ZIP writes latitude first for this EPSG:4258 layer.
    geom.SwapXY()
    west, east, south, north = geom.GetEnvelope()
    if not (-8 < west <= east < 0 and 35 < south <= north < 39):
        raise ValueError("Check WFS axes")
    out.writerow(
        [
            f["id_vial"],
            f["ine_via"],
            f["ine_mun"],
            f["nom_tip_vi"],
            f["nom_via"],
            f["fuente"],
            bytes(geom.ExportToWkb(ogr.wkbNDR)).hex(),
        ]
    )
missing = ds.GetLayerByName("v_vial_NULL")
if missing is not None:
    for f in missing:
        if f.GetGeometryRef() is not None:
            raise ValueError("Unexpected WFS layer geometry")
        out.writerow(
            [
                f["id_vial"],
                f["ine_via"],
                f["ine_mun"],
                f["nom_tip_vi"],
                f["nom_via"],
                f["fuente"],
                None,
            ]
        )
