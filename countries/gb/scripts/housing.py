"""Link new home completions and bounded parity interpolation, offline."""

import collections
from scotlets import scotlets
import json
import math
import re
import unicodedata
from pathlib import Path
import duckdb
import pyarrow as pa
import pyarrow.parquet as pq
from pyproj import Transformer
from shapely.geometry import LineString, Point
from listings import FILES, ROOT, acquire, COPELAND_DIGESTS

manifest = json.loads(Path("scripts/housing.json").read_text())
FILES.update(manifest)
FILES.update(json.loads(Path("scripts/streets.json").read_text()))
tr = Transformer.from_crs(27700, 4326, always_xy=True, allow_ballpark=False)


def features(prefix):
    seen = set()
    for name in manifest:
        if not name.startswith(prefix):
            continue
        doc = json.loads(acquire(name).read_bytes())
        if prefix == "roads-" and doc["spatialReference"]["wkid"] != 27700:
            raise ValueError("Unexpected road projection")
        for f in doc["features"]:
            a = f["attributes"]
            if a["OBJECTID"] in seen:
                raise ValueError("Overlapping pages")
            seen.add(a["OBJECTID"])
            yield name, a, f.get("geometry")


def clean(s):
    return " ".join(
        unicodedata.normalize("NFKC", s or "")
        .upper()
        .replace("’", "")
        .replace("'", "")
        .replace(".", "")
        .replace(",", " ")
        .split()
    )


def output(rows, name):
    rows.sort(key=lambda x: x["k"])
    assert len(rows) == len({r["k"] for r in rows})
    pq.write_table(
        pa.Table.from_pylist(rows), ".cache/" + name + ".parquet", compression="zstd"
    )


def stirling(existing):
    """Use only the council's spreadsheet fields, never inferred gazetteer IDs."""
    file = "stirling.json"
    page = json.loads(acquire(file).read_bytes())
    if page.get("exceededTransferLimit") or len(page["features"]) != 579:
        raise ValueError("Incomplete Stirling snapshot")
    by_label = collections.defaultdict(set)
    by_id = collections.defaultdict(set)
    candidates = {}
    for f in page["features"]:
        a = f["attributes"]
        uid = str(a["UPRN_Spreadsheet"])
        pc = clean(a["Postcode"])
        town = clean(a["Address_Town"])
        postal = clean(a["Postal_Town"])
        lines = [clean(a["Address_Line_" + n]) for n in "123"]
        if not re.fullmatch("[1-9][0-9]{0,11}", uid) or not (town and postal and pc):
            continue
        full = " ".join(filter(None, [*lines, town, postal, pc]))
        if full != clean(a["Full_Address_Spreadsheet"]):
            continue
        label = " ".join(filter(None, [*lines, town, postal if postal != town else ""]))
        pc = pc.replace(" ", "")
        by_label[label].add((uid, pc))
        by_id[uid].add((label, pc))
        if (a["Application_Status"] == "Granted - with additional conditions"
                and re.fullmatch("[0-9]+[A-Z]? [A-Z -]+", lines[0])
                and re.fullmatch("[0-9]+[A-Z]? [A-Z -]{5,223}", label)
                and not re.search(r"\b(FLAT|UNIT|ROOM|PLOT|LAND|UNKNOWN|SITE|PO BOX)\b", label)):
            candidates.setdefault(label, (uid, pc, a["OBJECTID"]))
    pts = {
        str(u): (p.replace(" ", ""), x, y)
        for u, p, x, y in duckdb.execute(
            """select UPRN, PCDS, GRIDGB1E, GRIDGB1N from '.cache/designations/grid-SC.parquet'
               where LAD26CD='S12000030' and PCDS is not null and UPRN in (select unnest(?))""",
            [[int(u) for u in by_id]],
        ).fetchall()
    }
    used = {r["k"] for r in existing}
    rows = []
    for label, (uid, pc, oid) in candidates.items():
        if label in used or len(by_id[uid]) != 1 or len(by_label[label]) != 1 or uid not in pts:
            continue
        p, x, y = pts[uid]
        if p != pc or not (x and y):
            continue
        lon, lat = tr.transform(x, y, errcheck=True)
        rows.append(dict(k=label, pc=pc, uprn=uid, file=file, origin=oid,
                         latitude=lat, longitude=lon, located=True))
    print("Stirling", len(rows), flush=True)
    return rows


def homes():
    towns = {"INVERNESS", "FORT WILLIAM"}
    for name in FILES:
        if not name.startswith("OS_Locator"):
            continue
        with acquire(name).open(encoding="latin1") as f:
            for line in f:
                cols = line.split(":")
                if int(cols[3]) > 750000:
                    towns.update(clean(x) for x in cols[8:10])
    towns.discard("")
    groups = collections.defaultdict(list)
    for name, a, _ in features("high-"):
        pc = clean(a["Post_Code"]).replace(" ", "")
        uid = str(a["UPRN"] or "").removesuffix(".0").lstrip("0")
        if not re.fullmatch(r"[1-9]\d{0,11}", uid) or not pc:
            continue
        label = clean(a["Plot_Address"])
        label = re.sub(
            r" " + re.escape(pc[:-3]) + r" *" + re.escape(pc[-3:]) + r"$", "", label
        )
        if (
            not re.fullmatch(r"[A-Z0-9][A-Z0-9 &/-]{4,229}", label)
            or re.search(r"\b[A-Z]{1,2}\d[A-Z0-9]? *\d[A-Z]{2}\b", label)
            or not a["EASTING"]
            or not a["NORTHING"]
        ):
            continue
        if re.search(
            r"\b(?:PLOT|LAND AT|ADJACENT TO|SITE AT|TEMPORARY|UNKNOWN|UNALLOCATED|UNNAMED|TBC|PO BOX)\b",
            label,
        ):
            continue
        groups[label].append((uid, pc, name, a))
    ids = [int(v[0]) for group in groups.values() for v in group]
    pts = {
        str(u): (p.replace(" ", ""), x, y)
        for u, p, x, y in duckdb.execute(
            """select UPRN,PCDS,GRIDGB1E,GRIDGB1N from '.cache/designations/grid-SC.parquet' where UPRN in (select unnest(?)) and LAD26CD='S12000017' and PCDS is not null""",
            [ids],
        ).fetchall()
    }
    rows = []
    for label, group in groups.items():
        if len({v[:2] for v in group}) != 1:
            continue
        uid, pc, name, a = group[0]
        if uid not in pts:
            continue
        p, x, y = pts[uid]
        if (
            pc != p
            or math.hypot(x - float(a["EASTING"]), y - float(a["NORTHING"])) > 25
        ):
            continue
        lon, lat = tr.transform(x, y, errcheck=True)
        words = label.split()
        located = len(words) >= 3 and any(
            " ".join(words[-n:]) in towns for n in range(1, min(5, len(words) - 1))
        )
        rows.append(
            dict(
                k=label,
                pc=pc,
                uprn=uid,
                file=name,
                origin=a["OBJECTID"],
                latitude=lat,
                longitude=lon,
                located=located,
            )
        )
    counts = collections.Counter(r["uprn"] for r in rows)
    rows = [r for r in rows if counts[r["uprn"]] == 1]
    print(
        "Highland",
        len(rows),
        sum(r["located"] for r in rows),
        sum(bool(re.match(r"^\d+[A-Z]? ", r["k"])) for r in rows),
        flush=True,
    )
    rows.extend(stirling(rows))
    for row in rows:
        row["district"] = "S12000030" if row["file"] == "stirling.json" else "S12000017"
    rows.extend(scotlets(acquire("scot-lets.csv"), clean, tr, rows))
    output(rows, "homes")
    return {r["k"].split()[-1] for r in rows if r["located"]}


def interpolate(left, right, line, fraction):
    # Follow the named road, retaining the linearly varying building setback.
    d, e = line.project(left), line.project(right)
    a, b = line.interpolate(d), line.interpolate(e)
    dx, dy = left.x - a.x, left.y - a.y
    ex, ey = right.x - b.x, right.y - b.y
    if max(a.distance(left), b.distance(right)) > 35 or dx * ex + dy * ey <= 0:
        return
    if not 6 <= abs(d - e) <= 70 or abs(d - e) > 1.5 * left.distance(right):
        return
    p = line.interpolate(d + fraction * (e - d))
    return Point(
        p.x + dx * (1 - fraction) + ex * fraction,
        p.y + dy * (1 - fraction) + ey * fraction,
    )


def ranges(validate=False):
    roads = collections.defaultdict(list)
    for name, a, geom in features("roads-"):
        if str(a["fictitious"]).lower() != "false" or len(geom["paths"]) != 1:
            continue
        roads[clean(a["name1"])].append(
            (LineString(geom["paths"][0]), name, a["OBJECTID"])
        )
    groups = collections.defaultdict(dict)
    hidden = {}
    taken = set()
    # Numeric keys must be unique within the locality before splitting.
    valid = {
        r["ref"]
        for r in map(json.loads, (ROOT / "keys.jsonl").open())
        if r["ref"].startswith("LLPG/") and re.fullmatch(r"\d+ [A-Z -]+", r["k"])
    }
    for i in range(0, 40000, 2000):
        for f in json.loads(acquire("llpg" + str(i) + ".json").read_bytes())[
            "features"
        ]:
            r = f["attributes"]
            num = r["PAO_FROM"]
            if not num:
                continue
            street, town = clean(r["STREET_NAME"]), clean(r["STREET_TOWN"])
            k = f"{num} {street}, {town}"
            u = r["UPRN"]
            if "LLPG/" + str(u) not in valid or not str(r["BLPU_CLASS"]).startswith(
                "RD"
            ):
                taken.add(k)
                continue
            p = Point(r["EASTING"], r["NORTHING"])
            if validate and int(u) % 5 == 0:
                hidden[k] = p
                continue
            taken.add(k)
            groups[street, town, num % 2][num] = (p, str(u))
    rows = []
    errors = []
    for (street, town, _), anchors in groups.items():
        if not roads[street]:
            continue
        ordered = sorted(anchors)
        for lo, hi in zip(ordered, ordered[1:]):
            if hi - lo not in (4, 6, 8):
                continue
            left, u = anchors[lo]
            right, v = anchors[hi]

            # Both anchors must project to the same nearest named link.
            def closest(p):
                return min(roads[street], key=lambda item: item[0].distance(p))

            line, file, oid = closest(left)
            if closest(right)[2] != oid:
                continue
            for n in range(lo + 2, hi, 2):
                k = f"{n} {street}, {town}"
                if k in taken:
                    continue
                t = (n - lo) / (hi - lo)
                p = interpolate(left, right, line, t)
                if p is None:
                    continue
                lon, lat = tr.transform(p.x, p.y, errcheck=True)
                rows.append(
                    dict(
                        k=k,
                        latitude=lat,
                        longitude=lon,
                        lower_id=u,
                        upper_id=v,
                        file=file,
                        origin=oid,
                    )
                )
                if k in hidden:
                    errors.append(
                        (
                            hidden[k].distance(p),
                            hidden[k].distance(
                                LineString([left, right]).interpolate(
                                    t, normalized=True
                                )
                            ),
                        )
                    )
    if validate:
        print("Withheld", len(hidden), "predicted", len(errors))
        for values in zip(*errors):
            print(
                "median, p95, within10/25/100",
                sorted(values)[len(values) // 2],
                sorted(values)[math.ceil(0.95 * len(values)) - 1],
                *[sum(d <= t for d in values) for t in (10, 25, 100)],
            )
    else:
        print("Interpolation keys", len(rows))
        output(rows, "ranges")
        return {r["k"].split(", ")[1] for r in rows}


def compact_keys():
    # Preserve the complete token sequence. A missing delimiter is tolerable
    # only when the remaining key and town pick exactly one source property.
    db = duckdb.connect()
    # Both place names must be represented locally. Count distinct points
    # so that a single block of flats cannot supply all the evidence.
    # Include names suppressed from the short-name index (multiple units,
    # competing identifiers or numbered buildings) when checking conflicts.
    db.execute("create temp table conflicts(name varchar, town varchar)")
    names = set()
    frequency = collections.Counter()
    dwellings = []
    for page in range(len(COPELAND_DIGESTS)):
        for f in json.loads(acquire(f"llpg{page * 2000}.json").read_bytes())["features"]:
            a = f["attributes"]
            if a["PAO_NAME"]:
                token = re.sub("[^A-Z0-9]", "", a["PAO_NAME"].upper())
                frequency[token] += 1
                if (a["BLPU_CLASS"] in ("RD", "RD02", "RD03", "RD04")
                        and not any(str(a[field] or "").strip() for field in ("PAO_FROM", "PAO_TO", "SAON", "SAO_FROM", "SAO_TO"))
                        and re.fullmatch("[A-Z]{4,}", clean(a["PAO_NAME"]))
                        and token not in {"FLAT", "UNIT", "APARTMENT", "ROOM", "BLOCK", "SUITE",
                                          "FLOOR", "BFPO", "FREEPOST", "LAND", "PLOT", "GARAGE"}):
                    dwellings.append((token, "LLPG/" + str(a["UPRN"])))
            if a["PAO_NAME"] and a["STREET_TOWN"]:
                names.add(tuple(re.sub("[^A-Z0-9]", "", a[k].upper())
                                for k in ("PAO_NAME", "STREET_TOWN")))
    db.executemany("insert into conflicts values (?, ?)", sorted(names))
    db.execute("create temp table single_names(token varchar, ref varchar)")
    db.executemany("insert into single_names values (?, ?)",
                   [r for r in dwellings if frequency[r[0]] == 1])
    db.execute("""create temp table single_points as
      select 'W:'||s.token||'|'||p.locality as k, p.* exclude(k)
      from single_names s join '.cache/premises.parquet' p on s.ref=p.reference
      where not exists (select 1 from '.cache/streets.parquet' r
                        where r.k='S:'||s.token||'|'||p.locality)
        and not exists (select 1 from '.cache/premises.parquet' other
                        where other.locality=s.token)""")
    db.execute("""create temp table named as
      select * from '.cache/premises-index.parquet'
      where starts_with(k,'N:') and starts_with(reference,'LLPG/')
      union all from single_points""")
    db.execute("""create temp table neighbours as
      select a.k, b.locality as town
      from named a join '.cache/premises.parquet' b
      on abs(a.latitude-b.latitude)<0.02 and abs(a.longitude-b.longitude)<0.033
      where starts_with(b.reference,'LLPG/') and a.locality<>b.locality
      and (111200*(a.latitude-b.latitude))**2 +
          (111200*cos(radians((a.latitude+b.latitude)/2))*(a.longitude-b.longitude))**2 <= 4000000
      group by a.k,b.locality having count(distinct (b.latitude,b.longitude))>=5""")
    db.execute("""copy (
      with keyed as (
        select *, replace(replace(k,'Q:',''),', ', ' ') || '|' || locality as compact
        from '.cache/premises.parquet' where starts_with(reference,'LLPG/')
      ),unique_keys as (
        from keyed qualify count(*) over(partition by compact)=1
      )
      select compact as k,* exclude(k,compact) from unique_keys
      where starts_with(k,'Q:') and contains(k,', ')
      union all
      select 'U:' || replace(compact,'|',' ') as k,* exclude(k,compact) from keyed
      qualify count(*) over(partition by replace(compact,'|',' '))=1
      union all
      from single_points
      union all
      select (case when starts_with(a.k,'W:') then 'Y:' else 'T:' end) || substr(a.k,3) || '|' || n.town as k, a.* exclude(k)
      from named a join neighbours n using(k)
      where not exists (select 1 from conflicts c
        where c.name=regexp_replace(substr(split_part(a.k,'|',1),3),'[^A-Z0-9]','','g')
          and c.town=regexp_replace(n.town,'[^A-Z0-9]','','g'))
      order by 1
    ) to '.cache/components.parquet' (format parquet,compression zstd)""")
    towns = {
        x[0]
        for x in db.execute(
            "select distinct locality from '.cache/components.parquet'"
        ).fetchall()
    }
    print(
        "Component keys",
        db.execute("select count(*) from '.cache/components.parquet'").fetchone()[0],
    )
    return towns


if __name__ == "__main__":
    components = compact_keys()
    places = homes()
    ranges(True)
    localities = ranges()
    Path("src/housing-places.generated.ts").write_text(
        "export const homes = new Set("
        + json.dumps(sorted(places))
        + ");\nexport const ranges = new Set("
        + json.dumps(sorted(localities))
        + ");\nexport const components = new Set("
        + json.dumps(sorted(components))
        + ");\n"
    )
