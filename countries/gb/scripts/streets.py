"""Prepare street candidates without reading evaluation data."""

import csv, json, re, math, unicodedata
from collections import defaultdict
from pathlib import Path
import duckdb
from pyproj import Transformer
from shapely.geometry import LineString, Polygon
from segments import centre
from listings import FILES, ROOT, acquire

files = json.loads(Path(__file__).with_suffix(".json").read_text())
FILES.update(files)
paths = {name: acquire(name) for name in files}


def clean(s):
    return " ".join(
        unicodedata.normalize("NFKC", s or "")
        .upper()
        .replace("'", "")
        .replace("’", "")
        .replace(".", "")
        .split()
    )


def text(s):
    return bool(re.fullmatch(r"[^\W\d_][^\W\d_ -]*(?:[ -]+[^\W\d_]+)*", s))


def records():
    local = defaultdict(list)
    segments = defaultdict(list)
    n = 0
    for f in sorted(paths):
        if not f.startswith("OS_"):
            continue
        with paths[f].open(encoding="latin1") as stream:
            for i, line in enumerate(stream, 1):
                n += 1
                cols = line.rstrip("\r\n").split(":")
                if len(cols) != 15 or cols[-1] != "Roads":
                    raise ValueError("Unexpected Locator schema")
                street = clean(cols[0])
                place = clean(cols[8] or cols[9])
                if not text(street) or not text(place):
                    continue
                x, y, x0, x1, y0, y1 = map(int, cols[2:8])
                if 225000 < x < 291000 and 674000 < y < 744000:
                    local[street].append((place, x, y))
                span = math.ceil(math.hypot(x1 - x0, y1 - y0))
                ref = "LOC/" + f[-5] + "/" + str(i)
                segments[street, place].append((x, y, x0, x1, y0, y1, ref))
                yield street, place, "", x, y, span, 3, ref
                district = clean(cols[9])
                if district != place and text(district):
                    yield street, district + "|" + place, "", x, y, span, 5, ref
    if n != 869833:
        raise ValueError("Locator count")
    for (street, place), parts in segments.items():
        result = centre(parts)
        if result:
            x, y, span, ref = result
            yield street, place, "", x, y, span, 6, ref
    segments.clear()
    # Only attach a road link to a unique nearby place with the same street name.
    for name, p in paths.items():
        if not name.startswith("road"):
            continue
        data = json.loads(p.read_bytes())
        assert data["spatialReference"]["wkid"] == 27700
        for r in data["features"]:
            a = r["attributes"]
            street = clean(a["name1"])
            if a["fictitious"] or not street or len(r["geometry"]["paths"]) != 1:
                continue
            line = LineString(r["geometry"]["paths"][0])
            pt = line.interpolate(0.5, normalized=True)
            places = {
                pl
                for pl, x, y in local[street]
                if math.hypot(x - pt.x, y - pt.y) <= 350
            }
            if len(places) == 1 and line.length > 0:
                yield (
                    street,
                    places.pop(),
                    "",
                    round(pt.x),
                    round(pt.y),
                    math.ceil(line.length),
                    1,
                    "ROS/" + str(a["OBJECTID"]),
                )
    for r in json.loads(paths["cam.json"].read_bytes()):
        street = clean(r["name_1"])
        for place in {
            clean(r.get("populated_place")),
            clean(r.get("district_borough")),
        }:
            if text(street) and text(place):
                yield (
                    street,
                    place,
                    "",
                    int(float(r["easting"])),
                    int(float(r["northing"])),
                    0,
                    2,
                    "ONM/" + r["unique_identifier"],
                )
    with paths["stops.csv"].open(encoding="utf-8-sig") as stream:
        for r in csv.DictReader(stream):
            if (
                r["Status"] != "active"
                or r["StopType"] != "BCT"
                or not r["Easting"].isdigit()
                or not r["Northing"].isdigit()
            ):
                continue
            street = clean(r["Street"])
            if not text(street) or street in (
                "UNKNOWN",
                "UNNAMED ROAD",
                "NOT KNOWN",
                "ROAD",
                "TBC",
            ):
                continue
            for place in {
                clean(r[k]) for k in ("LocalityName", "Town", "ParentLocalityName")
            }:
                if text(place):
                    yield (
                        street,
                        place,
                        "",
                        int(r["Easting"]),
                        int(r["Northing"]),
                        0,
                        4,
                        "BUS/" + r["ATCOCode"],
                    )
    data = json.loads(paths["kent.json"].read_bytes())
    assert data["spatialReference"]["wkid"] == 27700 and len(data["features"]) == 1076
    for r in data["features"]:
        a = r["attributes"]
        parts = [clean(s) for s in a["LocAddress1"].split(",")]
        if len(parts) not in (3, 4) or not re.fullmatch(
            r"CT\d{1,2} \d[A-Z]{2}", parts[-1]
        ):
            continue
        m = re.fullmatch(r"(\d+[A-Z]?) (.+)", parts[0])
        if not m or not text(m[2]) or not all(text(x) for x in parts[1:-1]):
            continue
        rings = (r.get("geometry") or {}).get("rings", [])
        if len(rings) != 1:
            continue
        poly = Polygon(rings[0])
        if (
            not poly.is_valid
            or not 30 <= poly.area <= 1200
            or not poly.contains(poly.centroid)
        ):
            continue
        x, y = poly.centroid.coords[0]
        if max(math.hypot(u - x, v - y) for u, v in rings[0]) > 30:
            continue
        yield (
            m[2],
            parts[1],
            m[1],
            round(x),
            round(y),
            0,
            0,
            "CAN/" + str(a["OBJECTID"]),
        )


if __name__ == "__main__":
    tmp = ROOT / "street-input.csv"
    with tmp.open("w", newline="") as out:
        w = csv.writer(out)
        w.writerows(records())
    print("Street inputs ready", flush=True)
    db = duckdb.connect(
        config={
            "threads": 1,
            "memory_limit": "1700MB",
            "temp_directory": ".cache/street-sort",
        }
    )
    db.execute("""create table inputs as
    select street||'|'||town as k, number as num, x,y,span,priority,ref
    from read_csv('.cache/designations/street-input.csv',header=false,
       columns={'street':'varchar','town':'varchar','number':'varchar','x':'int','y':'int','span':'int','priority':'int','ref':'varchar'})
    where x between 50000 and 670000 and y between 10000 and 1230000""")
    db.execute("""create table summary as
    select k, num, priority, count(*) n, avg(x) cx,avg(y) cy,
       sqrt(pow(max(x)-min(x),2)+pow(max(y)-min(y),2)) spread
    from inputs group by all""")
    db.execute("""create table chosen as
    select i.k,i.num,i.x,i.y,i.ref,i.priority,
      greatest(i.span,ceil(s.spread)::int) as span
    from inputs i join summary s on i.k=s.k and i.num is not distinct from s.num and i.priority=s.priority
    where case when i.priority=0 then s.n=1
               when i.priority=1 then s.spread<=700
               when i.priority=4 then s.spread<=850
               else s.spread<=250 end
    qualify row_number() over(partition by i.k,i.num order by i.priority,
       (i.x-s.cx)**2+(i.y-s.cy)**2,i.ref)=1""")
    # Secondary locality keys are only useful for ambiguous street/town pairs.
    db.execute("""delete from chosen where priority=5 and
      split_part(k,'|',1)||'|'||split_part(k,'|',3) not in
      (select k from summary where priority=3 and spread>250)""")
    # A transit stop is poor evidence if several separate named roads share the town.
    db.execute("""delete from chosen where priority=4 and k in
      (select k from summary where priority=3 and spread>1000)""")
    print(
        db.sql("select priority,count(*) from chosen group by 1 order by 1").fetchall(),
        flush=True,
    )
    import pyarrow as pa
    import pyarrow.parquet as pq

    convert = Transformer.from_crs(27700, 4326, always_xy=True, allow_ballpark=False)
    batches = db.sql("""select case when priority=5 then 'D:'||k when num is null then 'S:'||k else 'H:'||num||' '||k end k,
          x,y,ref,span from chosen order by 1""").to_arrow_reader(65536)
    dest = Path(".cache/streets.parquet")
    writer = None
    for batch in batches:
        lon, lat = convert.transform(
            batch["x"].to_numpy(), batch["y"].to_numpy(), errcheck=True
        )
        table = pa.table(
            dict(
                k=batch["k"],
                latitude=lat,
                longitude=lon,
                reference=batch["ref"],
                span=batch["span"],
            )
        )
        if not writer:
            writer = pq.ParquetWriter(dest, table.schema, compression="zstd")
        writer.write_table(table)
    writer.close()
