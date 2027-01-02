"""Numbered Scottish short-let applications. Never infer a missing unit or UPRN."""

import collections
import csv
import re

import duckdb

# Scottish Government licensing codes -> ONS local authority districts.
DISTRICTS = dict(
    zip(
        "100 110 120 130 150 170 180 190 200 210 220 230 235 240 250 260 270 280 290 300 310 320 330 340 350 355 360 370 380 390 395 400".split(),
        [
            "S120000" + x
            for x in "33 34 41 35 05 06 42 08 45 10 11 36 13 14 47 49 17 18 19 20 21 50 23 48 38 26 27 28 29 30 39 40".split()
        ],
        strict=True,
    )
)
FILE = "scot-lets.csv"
FIELDS = ["AddressLine1", "AddressLine2", "AddressLine3", "AddressTown"]


def label_for(a, pc, clean):
    parts = [clean(a[k]) if a[k].strip().upper() != "NA" else "" for k in FIELDS]
    # Highland supplies a comma-delimited line including the postal unit.
    label = " ".join(filter(None, parts))
    label = re.sub(r" " + pc[:-3] + r" *" + pc[-3:] + "$", "", label)
    if not re.fullmatch(r"[A-Z0-9][A-Z0-9 /()-]{4,222}", label):
        return
    if re.search(
        r"\b(?:NA|UNKNOWN|NOT PROVIDED|NULL|REDACTED|TBC|PLOT|CARAVAN|ROOM|SITE|PO BOX)\b|\b[A-Z]{1,2}\d[A-Z0-9]? *\d[A-Z]{2}\b",
        label,
    ):
        return
    # Preserve Scottish floor/door and flat identifiers, including slashes.
    if not re.fullmatch(
        r"(?:(?:FLAT |APARTMENT )?[0-9]+[A-Z]? |[0-9]+F[0-9]+ )?[0-9]+[A-Z]?(?:/[0-9]+[A-Z]?)? [A-Z][A-Z -]*",
        label,
    ):
        return
    located = bool(
        parts[-1]
        and re.fullmatch("[A-Z][A-Z -]+", parts[-1])
        and any(re.search("[A-Z]{2}", p) for p in parts[:3])
    )
    return label, located


def verify_places(rows, counts):
    # A single exact street + locality split in the independent historical
    # locator can support a missing town field. Never infer or change an ID.
    db = duckdb.connect()
    db.read_parquet(".cache/streets.parquet").create_view("streets")
    import pyarrow as pa

    db.register("applications", pa.Table.from_pylist(rows))
    distances = dict(
        db.execute("""
        with names as (
          select *,replace(substr(k,3),'|',' ') as street from streets
          where starts_with(k,'S:') and starts_with(reference,'LOC/')
          qualify count(*) over (partition by street)=1
        )
        select a.k,sqrt((111200*(a.latitude-b.latitude))**2+
          (111200*cos(radians((a.latitude+b.latitude)/2))*(a.longitude-b.longitude))**2)
        from applications a join names b
          on regexp_replace(a.k,'^[0-9]+[A-Z]? ','')=b.street
        where regexp_matches(a.k,'^[0-9]+[A-Z]? [A-Z]')
    """).fetchall()
    )
    codes = {v: k for k, v in DISTRICTS.items()}
    for row in rows:
        d = distances.get(row["k"])
        if d is not None and not row["located"] and d <= 500:
            row["located"] = True
            counts[codes[row["district"]]]["supported"] += 1
        elif d is not None and row["located"] and d > 1000:
            row["located"] = False
            counts[codes[row["district"]]]["postal_only"] += 1
        counts[codes[row["district"]]]["bare"] += int(row["located"])


def scotlets(path, clean, transform, existing):
    with path.open(encoding="utf-8-sig", newline="") as src:
        records = list(csv.DictReader(src))
    if len(records) != 40434 or {a["LocalAuthorityCode"] for a in records} != set(
        DISTRICTS
    ):
        raise ValueError("Unexpected Scottish application release")
    ids = [
        int(a["UniquePropertyReferenceNumber"])
        for a in records
        if a["UniquePropertyReferenceNumber"].isdigit()
    ]
    points = {}
    for uid, pc, district, x, y in duckdb.execute(
        """select UPRN,PCDS,LAD26CD,GRIDGB1E,GRIDGB1N from '.cache/designations/grid-SC.parquet'
           where UPRN in (select unnest(?)) and PCDS is not null""",
        [ids],
    ).fetchall():
        if str(uid) in points:
            raise ValueError("Duplicate directory identifier")
        points[str(uid)] = (pc.replace(" ", ""), district, x, y)
    labels = collections.defaultdict(set)
    identifiers = collections.defaultdict(set)
    candidates = {}
    used = {r["k"] for r in existing}
    seen = {r["uprn"] for r in existing}
    counts = {c: collections.Counter() for c in DISTRICTS}
    for n, a in enumerate(records, 1):
        code = a["LocalAuthorityCode"]
        count = counts[code]
        count["records"] += 1
        uid = a["UniquePropertyReferenceNumber"].strip().lstrip("0")
        pc = clean(a["Postcode"]).replace(" ", "")
        key = (
            label_for(a, pc, clean)
            if re.fullmatch("[A-Z]{1,2}[0-9][A-Z0-9]?[0-9][A-Z]{2}", pc)
            else None
        )
        if key:
            labels[key[0]].add((uid, pc))
            identifiers[uid].add((key[0], pc))
        if not uid.isdigit():
            continue
        count["supplied"] += 1
        if uid not in points:
            continue
        postal, district, x, y = points[uid]
        if postal != pc or district != DISTRICTS[code] or not x or not y:
            continue
        count["linked"] += 1
        if (
            not key
            or a["ApplicationStatus"] not in {"01", "02"}
            or a["PremisesType"]
            not in {
                "Detached house",
                "Semi-detached house",
                "Terraced house",
                "Self-contained flat",
            }
        ):
            continue
        label, located = key
        if label in used or uid in seen:
            continue
        lon, lat = transform.transform(x, y, errcheck=True)
        candidates.setdefault(
            label,
            (
                code,
                dict(
                    k=label,
                    pc=pc,
                    uprn=uid,
                    file=FILE,
                    origin=n,
                    latitude=lat,
                    longitude=lon,
                    located=located,
                    district=district,
                ),
            ),
        )
    out = []
    for label, (code, row) in candidates.items():
        if len(labels[label]) != 1 or len(identifiers[row["uprn"]]) != 1:
            continue
        counts[code]["added"] += 1
        out.append(row)
    verify_places(out, counts)
    with open(".cache/scot-lets-counts.csv", "w", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        keys = [
            "records",
            "supplied",
            "linked",
            "added",
            "bare",
            "supported",
            "postal_only",
        ]
        w.writerow(["code", "district", *keys])
        for c, stats in counts.items():
            w.writerow([c, DISTRICTS[c], *[stats[k] for k in keys]])
    return out
