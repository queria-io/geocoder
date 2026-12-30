"""Preserve municipal entrances and the publisher's distinction between entrances."""
import csv
import json
from pathlib import Path
from zipfile import ZipFile

from pyproj import Transformer
from sources import cache, digest


def unpack_trento(path):
    # The ZIP timestamps change per request. Pin the payload including feature order.
    print("Trento archive SHA256",digest(path))
    with ZipFile(path) as archive:
        item = archive.getinfo("civici_web.geojson")
        if item.file_size > 256*1024**2:
            raise ValueError("Review Trento export size")
        payload = archive.read(item)
    path.write_bytes(payload)


def trento_rows(data):
    if data["crs"]["properties"]["name"]!="urn:ogc:def:crs:EPSG::25832":
        raise ValueError("Unexpected Trento projection")
    project = Transformer.from_crs(25832,4326,always_xy=True).transform
    for i,f in enumerate(data["features"],1):
        p,g = f["properties"],f["geometry"]
        if g["type"]!="Point" or p["tipo_num"] not in ("principale","secondario"):
            raise ValueError("Review entrance types")
        num = str(p["civico_num"])
        suffix = p["civico_let"]
        if p["civico_alf"]!=num+("/"+suffix if suffix else ""):
            raise ValueError("Inconsistent civic label")
        lon,lat = project(*g["coordinates"][:2],errcheck=True)
        yield [i,p["strada"],p["desvia"],num,suffix,p["cap"],lon,lat,
               p["tipo_num"],p["ingresso"],p["sobborgo"]]


def project(db):
    tmp = cache/"trento-selected.part"
    with tmp.open("w",newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["id","road_id","street","num","suffix","cap","lon","lat",
                         "tipo_num","ingresso","sobborgo"])
        writer.writerows(trento_rows(json.loads((cache/"trento.geojson").read_bytes())))
    tmp.replace(cache/"trento-selected.csv")
    db.execute(Path("models/entrances.sql").read_text()).fetchall()


if __name__=="__main__":
    import duckdb
    project(duckdb.connect(config={"memory_limit":"1GB","threads":2}))
