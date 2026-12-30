"""Freeze selected WFS columns instead of volatile GeoServer ZIP timestamps."""
import csv
import hashlib
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

# Agency codes checked against the six municipal catalog entries per union
# and the ISTAT geometry of each municipality.
VIEWS = {
    "uvs": (
        "OBJECTID,ENTE,DENOMINAZI,CIVICO,SUBCIV",
        {"01":"040007","02":"040001","03":"040020","04":"040028","05":"040050","06":"040044"},
        "ETRS89 / UTM zone 32N",
    ),
    "faentina": (
        "ID_STD_CIV,ID_ENTE,VIA_NOME_U,NUMERO,ESPONENTE",
        {"D458":"039010","B188":"039004","C065":"039006","B982":"039005","H302":"039015","I787":"039018"},
        "Monte Mario / Italy zone 1",
    ),
}


def integer(text):
    whole, _, fraction = text.partition(".")
    if not whole.isdigit() or fraction.strip("0"):
        raise ValueError("Review civic identifiers and numbers")
    return whole


def project(source, raw):
    fields, towns, crs = VIEWS[source]
    with ZipFile(raw) as z:
        prj, = [n for n in z.namelist() if n.endswith(".prj")]
        if crs not in z.read(prj).decode() or sum(i.file_size for i in z.infolist()) > 512*1024**2:
            raise ValueError("Review WFS projection or archive size")
    print(source, "archive SHA256", hashlib.sha256(raw.read_bytes()).hexdigest())
    with TemporaryDirectory(dir=raw.parent) as tmp:
        archive = Path(tmp)/"source.zip"
        raw.replace(archive)
        selected = Path(tmp)/"selected.csv"
        subprocess.run(["ogr2ogr","-f","CSV","-select",fields,"-lco","GEOMETRY=AS_XY",
                        "-t_srs","EPSG:4326",str(selected),"/vsizip/"+str(archive.resolve())],check=True)
        records = {}
        with selected.open(newline="") as f:
            for row in csv.DictReader(f):
                rid, town, street, number, suffix = [row[k].strip() for k in fields.split(",")]
                code = towns[town]
                record = (code,street,integer(number),suffix,row["X"],row["Y"])
                if not street or not (11 < float(row["X"]) < 13 and 43 < float(row["Y"]) < 45):
                    raise ValueError("Unexpected Romagna point")
                if records.setdefault(integer(rid), record) != record:
                    raise ValueError("Conflicting source identifier")
        if {r[0] for r in records.values()} != set(towns.values()):
            raise ValueError("Missing municipality")
        with raw.open("w",newline="") as f:
            writer = csv.writer(f,lineterminator="\n")
            writer.writerow(["source","id","code","street","num","suffix","lon","lat"])
            for rid, record in sorted(records.items()):
                writer.writerow([source,rid,*record])
