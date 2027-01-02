"""Stage the two municipal address directories without inferring postal codes."""

import csv
import hashlib
from pathlib import Path
import shutil
import tempfile
import time
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

import duckdb
from pyproj import Transformer

ROOT = Path(".cache/directories")
PINS = {
    "espoo": (
        "m-espoo.xml",
        "https://kartat.espoo.fi/teklaogcweb/wfs.ashx?service=WFS&version=1.1.0&request=GetFeature&typeName=GIS:Osoitteet&propertyName=Osoite_suomeksi,Osoite_ruotsiksi,Osoitenumero,Geometry",
        "e553ad594d9e3ba2676d95d3d11521e892b2d2306a8d796c1f002425e70c25f7",
        37595,
        "049",
    ),
    "vantaa": (
        "m-vantaa.zip",
        "https://datastore.hri.fi/Vantaa/paikkatiedot/vantaa_osoiteluettelo_gk25.zip",
        "1827fc9e1efa769b94fe952fdd67b84f40ffbd4506f65786966abcf703d24add",
        43972,
        "092",
    ),
}
project = Transformer.from_crs(3879, 4326, always_xy=True)


class Direct(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch(name, url, sha):
    path = Path(".cache") / name
    src = path
    if not path.exists():
        src = path.with_suffix(".part")
        time.sleep(1.2)
        with (
            urllib.request.build_opener(Direct).open(url, timeout=120) as r,
            src.open("wb") as f,
        ):
            shutil.copyfileobj(r, f)
    if hashlib.sha256(src.read_bytes()).hexdigest() != sha:
        raise ValueError("Changed directory. Review before replacing " + name)
    if src != path:
        src.replace(path)
    return path


def espoo(path):
    doc = ET.parse(path).getroot()
    if not doc.find(".//{*}Envelope").get("srsName", "").endswith("#3879"):
        raise ValueError("Unexpected Espoo CRS")
    for i, row in enumerate(doc.findall(".//{*}Osoitteet"), 1):
        east, north, *_ = row.findtext(".//{*}pos").split()
        yield (
            str(i),
            row.findtext("{*}Osoite_suomeksi"),
            row.findtext("{*}Osoite_ruotsiksi"),
            row.findtext("{*}Osoitenumero"),
            east,
            north,
        )
    if i != int(doc.get("numberOfFeatures")):
        raise ValueError("Incomplete WFS response")


def vantaa(path):
    with zipfile.ZipFile(path) as z:
        for line in (
            z.read("osoitehaku_fi_sv_3879_kosa.txt").decode("utf-8-sig").splitlines()
        ):
            key, fi, sv, _, _, number, north, east, _, _ = [
                s.strip() for s in line.split("|")
            ]
            yield key, fi, sv, number, east, north


def main():
    ROOT.mkdir(exist_ok=True, parents=True)
    if shutil.disk_usage(ROOT).free < 5600000000:
        raise RuntimeError("Insufficient space")
    db = duckdb.connect(config={"threads": 2, "memory_limit": "1GB"})
    with tempfile.TemporaryDirectory(dir=ROOT) as temp:
        for agency, reader in (("espoo", espoo), ("vantaa", vantaa)):
            name, url, sha, n, code = PINS[agency]
            path = fetch(name, url, sha)
            file = Path(temp) / (agency + ".csv")
            with file.open("w", newline="") as out:
                w = csv.writer(out)
                w.writerow(
                    "agency municipality source_key source_row street_fi street_sv house easting northing longitude latitude source_sha256".split()
                )
                for i, (key, fi, sv, house, x, y) in enumerate(reader(path), 1):
                    lon, lat = project.transform(float(x), float(y), errcheck=True)
                    if not (23 < lon < 26 and 59 < lat < 61):
                        raise ValueError(f"Out of bounds at {agency} row {i}")
                    w.writerow(
                        [
                            agency,
                            code,
                            key,
                            i,
                            fi,
                            sv,
                            house,
                            x,
                            y,
                            round(lon, 7),
                            round(lat, 7),
                            sha,
                        ]
                    )
            dest = Path(temp) / (agency + ".parquet")
            db.execute(f"""copy (select * replace(source_row::int as source_row,easting::double as easting,northing::double as northing,longitude::double as longitude,latitude::double as latitude)
               from read_csv('{file}',header=true,all_varchar=true,delim=',',quote='"',escape='"'))
               to '{dest}' (format parquet,compression zstd)""")
            counts = db.sql(
                f"""select count(*),count(distinct source_key),count(house) from '{dest}'"""
            ).fetchall()[0]
            if counts[:2] != (n, n):
                raise ValueError((agency, counts))
            print(agency, counts, flush=True)
            dest.replace(ROOT / dest.name)
        db.execute(Path("models/normalize.sql").read_text())
        db.execute(Path("models/directories.sql").read_text())
        print(
            db.sql(
                "select count(*),count(distinct k) from '.cache/directories/entries.parquet'"
            ).fetchall()[0]
        )


if __name__ == "__main__":
    main()
