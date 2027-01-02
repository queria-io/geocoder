"""Select numbered Puerto Rico facility centroids from the USGS NSD snapshot."""

import csv
import hashlib
import re
import subprocess

from download import get, root

URL = "https://prd-tnm.s3.amazonaws.com/StagedProducts/Struct/GDB/STRUCT_Puerto_Rico_State_GDB.zip"
SHA256 = "b4040b7d7ad5f6e44c833cebdf24ac97cb5ace15ac3e3b7371c645491828f3ea"


def project(row):
    # Keep a literal civic number and named street. Route distances and
    # mail delivery labels cannot identify a building by house number.
    address = row["address"].strip()
    match = re.fullmatch(
        r"([1-9][0-9]*)\s+((?:Calle|Avenida|Paseo|Boulevard|Camino)\s+[^,]+)",
        address,
        re.IGNORECASE,
    )
    postal = re.fullmatch(r"(00[679]\d\d)(?:-?\d{4})?", row["zipcode"])
    if (
        not match
        or not postal
        or not row["city"].strip()
        or row["state"] != "PR"
        or row["pointlocationtype"] != "1"
        or not row["permanent_identifier"]
        or re.search(
            r"\b(?:KM|HM|BOX|APT|STE|SUITE|URB)\b|[#&]", address, re.IGNORECASE
        )
    ):
        return
    lon, lat = float(row["X"]), float(row["Y"])
    if not (-68 < lon < -65 and 17 < lat < 19):
        return
    return (
        "USGS-NSD-20260227:" + row["permanent_identifier"],
        match[1],
        match[2],
        row["city"].strip(),
        postal[1],
        lat,
        lon,
    )


def stage(db):
    path = get("pr-structures-20260227.zip", URL)
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != SHA256:
            raise ValueError("Review the USGS Puerto Rico dataset and terms")
    gdb = "/vsizip/" + str(path.resolve()) + "/STRUCT_Puerto_Rico_State_GDB.gdb"
    cmd = [
        "ogr2ogr",
        "-f",
        "CSV",
        "/vsistdout/",
        gdb,
        "Struct_Point",
        "-lco",
        "GEOMETRY=AS_XY",
        "-t_srs",
        "EPSG:4326",
        "-select",
        "permanent_identifier,pointlocationtype,address,city,state,zipcode",
    ]
    with subprocess.Popen(cmd, stdout=subprocess.PIPE, text=True) as proc:
        rows = [p for r in csv.DictReader(proc.stdout) if (p := project(r))]
        if proc.wait() or not rows:
            raise RuntimeError("Missing USGS facility points")
    db.execute("""create temp table facilities(
      id varchar primary key, house varchar, street varchar, city varchar,
      zip varchar, lat double, lng double)""")
    db.executemany("insert into facilities values (?,?,?,?,?,?,?)", rows)
    target = root / "pr-facilities.parquet"
    db.execute("""copy (
        select *, null::varchar as postal, null::varchar as urb, null::varchar as county,
          'Facility centroid' as placement, 'USGS National Structures Dataset 2026-02-27' as provider,
          null::varchar as lifecycle
        from facilities
        qualify count(*) over (partition by house, upper(strip_accents(street)), zip) = 1
    ) to '.cache/pr-facilities.parquet' (format parquet)""")
    return target
