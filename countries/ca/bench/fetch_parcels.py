"""Download public assessment controls only. Never pass this directory to a build."""
from pathlib import Path
import hashlib
import shutil
import sys
import time
from urllib.request import urlopen

VAN = "https://opendata.vancouver.ca/api/explore/v2.1/catalog/datasets/"
URL = {
    "qc.zip": "https://donneesouvertes.affmunqc.net/role/ROLE2026_GEOPACKAGE.zip",
    "mun.csv": "https://donneesouvertes.affmunqc.net/repertoire/MUN.csv",
    "ab.csv": "https://data.calgary.ca/resource/4bsw-nn7w.csv?$select=roll_number,address,multipolygon,property_type,land_use_designation&$where=roll_year=2026%20AND%20assessment_class=%27RE%27%20AND%20multipolygon%20IS%20NOT%20NULL&$order=roll_number&$limit=600000",
    "bc.csv": VAN+"property-parcel-polygons/exports/csv?select=site_id%2Ccivic_number%2Cstreetname%2Cgeom",
    "tax.csv": VAN+"property-parcel-polygons/exports/csv?select=site_id%2Ctax_coord",
    "zoning.csv": VAN+"property-tax-report/exports/csv?select=land_coordinate%2Czoning_classification%2Creport_year&where=report_year%3D%272026%27",
}

def verify(path, sha):
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != sha:
            raise ValueError(f"Source revision changed for {path.name}. Recheck schema, licence and splits.")

root = Path(sys.argv[1]).resolve()
root.mkdir(exist_ok=True, parents=True)
for line in Path(__file__).with_name("parcels.sha256").read_text().splitlines():
    sha, name = line.split()
    out = root/name
    if not out.exists():
        if shutil.disk_usage(root).free < 10_000_000_000:
            raise RuntimeError("Insufficient working space")
        tmp = root/(name+".partial")
        time.sleep(1.2)
        with urlopen(URL[name],timeout=180) as response, tmp.open("wb") as f:
            shutil.copyfileobj(response,f,1<<20)
        verify(tmp,sha)
        tmp.replace(out)
    verify(out,sha)
    print(name,"verified",flush=True)
