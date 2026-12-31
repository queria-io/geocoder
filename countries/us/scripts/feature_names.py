"""Project road names for an isolated TIGER/Line 2026 address alias trial."""

import csv
import hashlib
import json
import zipfile
from pathlib import Path

import shapefile
from download import get, root


def stage(files):
    pins = json.loads(Path(__file__).with_suffix(".json").read_bytes())
    if not files or any(p.stem not in pins for p in files):
        raise ValueError("Select reviewed FEATNAMES counties with ROAD_CODES")
    with (root / "names.csv").open("w") as out:
        writer = csv.writer(out)
        writer.writerow(["geoid", "tlid", "linearid", "street"])
        for p in files:
            code = p.stem
            archive = get(
                f"names-{code}.zip",
                f"https://www2.census.gov/geo/tiger/TIGER2026/FEATNAMES/tl_2026_{code}_featnames.zip",
            )
            if hashlib.sha256(archive.read_bytes()).hexdigest() != pins[code]:
                raise ValueError("Review the FEATNAMES release")
            with zipfile.ZipFile(archive) as z:
                (dbf,) = [s for s in z.namelist() if s.lower().endswith(".dbf")]
                with shapefile.Reader(dbf=z.open(dbf)) as reader:
                    for r in reader.iterRecords(
                        fields=["TLID", "LINEARID", "FULLNAME", "MTFCC"]
                    ):
                        if r.FULLNAME and r.LINEARID and r.MTFCC.startswith("S"):
                            writer.writerow([code, r.TLID, r.LINEARID, r.FULLNAME])
