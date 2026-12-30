"""Project selected municipal attributes and validate source identifiers."""
import csv
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from romagna import integer
from sources import cache, digest


def shape(path, columns, encoding, crs):
    with ZipFile(path) as archive:
        prj, = [n for n in archive.namelist() if n.endswith(".prj")]
        if crs not in archive.read(prj).decode() or sum(f.file_size for f in archive.infolist()) > 512*1024**2:
            raise ValueError("Review municipal archive or projection")
    with TemporaryDirectory(dir=cache) as work:
        target = Path(work)/"selected.csv"
        subprocess.run(["ogr2ogr","-f","CSV","-lco","GEOMETRY=AS_XY","-oo","ENCODING="+encoding,
                        "-select",columns,str(target),"/vsizip/"+str(path.resolve())],check=True)
        with target.open(newline="") as f:
            yield from csv.DictReader(f)


def reggio_rows(path):
    for row in shape(path,"ID_CIVICO,ID_VIA,TOPONIMO,NUMESP_CIV,CAP","ISO-8859-1","WGS 84"):
        number, _, suffix = row["NUMESP_CIV"].partition("/")
        cap = integer(row["CAP"])
        if not re.fullmatch(r"[0-9]{5}",cap):
            raise ValueError("Review Reggio CAP")
        yield (integer(row["ID_CIVICO"]),row["TOPONIMO"],number,suffix,cap,
               row["X"],row["Y"],integer(row["ID_VIA"]))


def project_reggio(raw):
    # GeoServer regenerates the ZIP metadata even for an unchanged register.
    print("SIT_CIVICI archive SHA256",digest(raw))
    with TemporaryDirectory(dir=raw.parent) as work:
        path = Path(work)/"source.zip"
        raw.replace(path)
        with raw.open("w",newline="") as f:
            writer = csv.writer(f,lineterminator="\n")
            writer.writerow(["id","street","num","suffix","cap","lon","lat","road_id"])
            writer.writerows(sorted(reggio_rows(path)))


def padova_rows():
    for i,r in enumerate(shape(cache/"padova.zip","CODVIA,NUMCIVN,NUMCIVL,NOME_VIA",
                               "CP1252","GCS_WGS_1984"),1):
        suffix = r["NUMCIVL"].strip()
        yield (str(i),r["NOME_VIA"],integer(r["NUMCIVN"]),"" if suffix=="-" else suffix,"",
               r["X"],r["Y"],integer(r["CODVIA"]))


def rimini_rows():
    data = json.loads((cache/"rn-geo").read_bytes())
    if data["crs"]["properties"]["name"]!="urn:ogc:def:crs:OGC:1.3:CRS84" or data.get("exceededTransferLimit"):
        raise ValueError("Review Rimini CRS or transfer limit")
    for feature in data["features"]:
        p,g = feature["properties"],feature["geometry"]
        if g["type"]!="Point":
            raise ValueError("Expected Rimini point")
        x,y = g["coordinates"][:2]
        yield (integer(str(p["ID_CIVICO"])),p["DENOMINAZI"],integer(str(p["CIVICO"])),
               p["SUBCIV"].strip(),"",x,y,integer(str(p["CODVIA"])))


def genova_rows():
    with (cache/"genova.csv").open(encoding="cp1252",newline="") as f:
        rows = csv.reader(f,delimiter=";")
        header = [v.strip() for v in next(rows)]
        if header[:2]!=["CODVIA","DESVIA"] or header[11:]!=["COL","P/D","DA_CIV","LET","A_CIV","LET"]:
            raise ValueError("Review Genova columns")
        for i,row in enumerate(rows,1):
            if len(row)!=17 or not row[1].strip() or not row[0].strip():
                raise ValueError("Incomplete Genova record")
            yield [i,*[row[j].strip() for j in (0,1,11,12,13,14,15,16)]]


def project(db):
    for name,rows in [("padova",padova_rows()),("rimini",rimini_rows()),("genova",genova_rows())]:
        tmp = cache/(name+".tmp.csv")
        with tmp.open("w",newline="") as f:
            writer = csv.writer(f)
            writer.writerow(["id","road_id","street","col","parity","da_civ","da_let","a_civ","a_let"]
                            if name=="genova" else ["id","street","num","suffix","cap","lon","lat","road_id"])
            writer.writerows(rows)
        tmp.replace(cache/(name+"-selected.csv"))
    db.execute(Path("models/registers.sql").read_text()).fetchall()


if __name__=="__main__":
    import duckdb
    project(duckdb.connect(config={"memory_limit":"2GB","threads":2}))
