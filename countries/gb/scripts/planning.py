"""Build planning label evidence without inferring identifiers from list order."""

from collections import Counter, defaultdict
import json
import re
from shapely import from_wkt
from pathlib import Path
import duckdb
import pyarrow as pa
from pyproj import Transformer
from shapely.geometry import Point, Polygon
from listings import FILES, ROOT, acquire

manifest = json.loads(Path("scripts/planning.json").read_text())
authorities = json.loads(Path("scripts/authorities.json").read_text())
FILES.update(manifest)
db = duckdb.connect(config={"threads": 2, "memory_limit": "1400MB"})
db.execute("""create view grid as select UPRN::varchar as uid,GRIDGB1E as x,GRIDGB1N as y,replace(PCDS,' ','') as pc,LAD26CD as district
from '.cache/designations/grid-*.parquet'""")
db.execute(
    """create view units as select pc,latitude,longitude,member,record,pqi from '.cache/entries.parquet' where starts_with(k,'P:')"""
)
db.execute("create view registered as from '.cache/registers.parquet'")
assert db.execute("select count(*) from grid").fetchone()[0] == 41593127
xy = Transformer.from_crs(4326, 27700, always_xy=True, allow_ballpark=False)
tree_points = {}
articles = []
outlines = []
wanted = set()
pc_pattern = re.compile(r"\b([A-Z]{1,2}\d[A-Z0-9]?)\s*(\d[ABD-HJLNP-UW-Z]{2})\b")


def identifier(v):
    s = str(v or "").strip().lstrip("0")
    return s if re.fullmatch(r"[1-9]\d{0,11}", s) else ""


for name in sorted(manifest):
    doc = json.loads(acquire(name).read_bytes())
    if name.startswith("plan-"):
        assert doc["spatialReference"]["wkid"] == 27700
        for r in doc["features"]:
            a = r["attributes"]
            if a.get("end_date"):
                continue
            org = "288" if name.startswith("plan-b77") else "139"
            uid = identifier(a.get("uprns", a.get("UPRN")))
            ref = str(a.get("listed_building", a.get("ListEntry")) or "").strip()
            if ref:
                outlines.append(
                    (
                        org,
                        name,
                        str(a.get("OBJECTID_1", a.get("FID"))),
                        ref,
                        uid,
                        r.get("geometry"),
                    )
                )
                if uid:
                    wanted.add(uid)
        continue
    for r in doc["entities"]:
        if r.get("quality") != "authoritative" or r.get("end-date"):
            continue
        org = str(r["organisation-entity"])
        nums = r.get("uprns") or r.get("uprn") or ""
        uid = identifier(nums)
        if uid:
            wanted.add(uid)
        if r["dataset"] == "listed-building-outline":
            ref = str(r.get("listed-building") or "").strip()
            if ref:
                outlines.append((org, name, str(r["entity"]), ref, uid, None))
            continue
        text = r.get("address-texts") or r.get("address-text")
        if not text or org not in authorities:
            continue
        if r["dataset"] == "tree":
            # The reported tree point is only a consistency check.
            if not uid or ";" in text or not r.get("point") or r.get("felled-date"):
                continue
            point = from_wkt(r["point"])
            if point.geom_type != "Point" or point.is_empty:
                continue
            tree_points[str(r["entity"])] = Point(xy.transform(point.x, point.y))
        # Only one property field plus one identifier can create a direct link.
        labels = text.split(";")
        if org == "204" and len(labels) == 1:
            labels = re.split(r"(?<=\d[A-Z][A-Z]),\s*", text.upper())
        for i, v in enumerate(labels, 1):
            a = " ".join(v.upper().split())
            m = list(pc_pattern.finditer(a))
            if len(m) != 1 or m[0].end() != len(a):
                continue
            code = "".join(m[0].groups())
            address = re.sub(r"\s*,\s*", ", ", a[: m[0].start()].strip(" ,"))
            if not re.fullmatch(
                r"\d+[A-Z]? [A-Z][A-Z .'-]*(?:, [A-Z][A-Z .'-]*){0,4}", address
            ):
                continue
            if "," not in address:
                # A locality must be explicit. Do not infer it from the authority.
                suffix = re.search(
                    r" (ROAD|STREET|CLOSE|WAY|DRIVE|LANE|AVENUE|GARDENS|COURT|CRESCENT|PLACE|TERRACE|GROVE|MEWS|RISE|WALK|HILL|GREEN|SQUARE|PARK) ([A-Z][A-Z '-]+)$",
                    address,
                )
                if not suffix:
                    continue
                address = address[: suffix.start(2) - 1] + ", " + suffix[2]
            if len(address) > 230:
                continue
            articles.append(
                (
                    address,
                    code,
                    org,
                    name,
                    str(r["entity"]),
                    i,
                    uid if len(labels) == 1 else "",
                )
            )
db.execute("create table wanted as select unnest(?) as uid", [sorted(wanted)])
points = {
    u: (x, y, p, d)
    for u, x, y, p, d in db.execute(
        "select * from grid semi join wanted using(uid)"
    ).fetchall()
}
tr = Transformer.from_crs(27700, 4326, always_xy=True, allow_ballpark=False)


def label(k, pc, org, file, record, idx, u, ref):
    x, y, p, lad = points.get(u, (None, None, None, None))
    if u and (lad != authorities[org][1] or pc != p):
        return
    if "-pr3-" in file and tree_points[record].distance(Point(x, y)) > 50:
        return
    lon, lat = tr.transform(x, y, errcheck=True) if u else (None, None)
    return dict(
        k=k,
        pc=pc,
        expected=authorities[org][1],
        authority=org,
        file=file,
        origin=record,
        part=idx,
        uprn=u,
        ref=ref,
        lat=lat,
        lon=lon,
    )


groups = defaultdict(list)
for a in articles:
    groups[a[0]].append(a)
links = []
for key, group in groups.items():
    if (
        len({(r[1], r[2]) for r in group}) != 1
        or len({r[-1] for r in group if r[-1]}) > 1
    ):
        continue
    item = label(*min(group, key=lambda a: (not a[-1], a[4], a[5])), "")
    if item:
        links.append(item)
print(
    "Planning labels",
    len(articles),
    len(links),
    sum(bool(r["uprn"]) for r in links),
    flush=True,
)
# Exclude shared listings and shared identifiers before matching the national list.
refs = Counter(o[3] for o in outlines)
uids = Counter(o[4] for o in outlines)
byref = {
    r["ref"]: r
    for r in map(json.loads, (ROOT / "keys.jsonl").open())
    if r["country"] == "England"
}
titles = {
    r[0]: r[1]
    for r in db.execute(
        """select reference,name from read_csv('.cache/designations/listed.csv',all_varchar=true) where quality='authoritative' and "end-date" is null"""
    ).fetchall()
}
crosswalk = []
for org, file, record, ref, u, geometry in outlines:
    if not u or refs[ref] != 1 or uids[u] != 1 or ref not in titles or u not in points:
        continue
    x, y, pc, district = points[u]
    if district != authorities[org][1] or not pc:
        continue
    if file.startswith("plan-"):
        rings = (geometry or {}).get("rings", [])
        if len(rings) != 1:
            continue
        poly = Polygon(rings[0])
        if not poly.is_valid or poly.distance(Point(x, y)) > 1:
            continue
    crosswalk.append((ref, u, org, file, record, titles[ref]))
    row = byref.get(ref)
    if (
        not row
        or not row["locality"]
        or not re.fullmatch(r"[0-9]+[A-Z]? [A-Z][A-Z .'-]*", row["k"])
    ):
        continue
    pt = Point(xy.transform(row["longitude"], row["latitude"]))
    if pt.distance(Point(x, y)) > 25:
        continue
    k = row["k"] + ", " + row["locality"]
    links.append(label(k, pc, org, file, record, 1, u, ref))
print("Listed links", len(crosswalk), sum(bool(x["ref"]) for x in links), flush=True)
db.register("claims", pa.Table.from_pylist(links))
db.execute("""copy (
 select c.* exclude(lat,lon,expected), coalesce(c.lat,e.latitude) as latitude,coalesce(c.lon,e.longitude) as longitude,e.member,e.record,e.pqi
 from claims c join units e using(pc)
 join (select distinct pc,district from grid where pc in (select pc from claims)) g on g.pc=c.pc and g.district=c.expected
 where c.k not in (select k from registered)
 qualify count(*) over(partition by c.k)=1 and (uprn='' or count(*) over(partition by uprn)=1)
 order by c.k) to '.cache/planning.parquet' (format parquet,compression zstd)""")
print(
    db.execute(
        "select authority,count(*),countif(uprn!=''),countif(ref!='') from '.cache/planning.parquet' group by 1 order by 1"
    ).fetchall()
)
(ROOT / "planning-crosswalk.json").write_text(json.dumps(crosswalk))
places = sorted(
    {
        k.rsplit(", ", 1)[1]
        for (k,) in db.execute("select k from '.cache/planning.parquet'").fetchall()
    }
)
Path("src/planning-places.generated.ts").write_text(
    "export default new Set(" + json.dumps(places) + ");\n"
)
