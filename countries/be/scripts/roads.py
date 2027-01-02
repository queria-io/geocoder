"""Project registered civic numbers onto a unique municipal road range."""

from collections import defaultdict
from pathlib import Path
import json, math, os, sys, unicodedata
import duckdb


def ranges(db):
    roads = defaultdict(list)
    path = Path(os.environ["NAMUR_ROADS"]) / "voiries.parquet"
    for t, z, s, l0, l1, r0, r1, shape, row, digest in db.execute(
        """
      select icar_ref,post_code,lower(trim(nfc_normalize(rue_nom))),
       num_deb_gauche,num_fin_gauche,num_deb_droite,num_fin_droite,geo_shape,source_row,source_sha256
      from read_parquet(?) where icar_ref is not null and rue_nom is not null
    """,
        [str(path)],
    ).fetchall():
        geo = json.loads(shape)
        if geo["type"] != "LineString":
            continue
        coords = geo["coordinates"]
        if len(coords) < 2 or not all(2 <= x <= 7 and 49 <= y <= 52 for x, y in coords):
            continue
        for side, a, b in [("left", l0, l1), ("right", r0, r1)]:
            if not a or not b or not a.isdecimal() or not b.isdecimal():
                continue
            a, b = int(a), int(b)
            if min(a, b) <= 0 or (a - b) % 2:
                continue
            roads[t, z, s].append((a, b, coords, row, digest, side))
    return roads


def shape(coords):
    segments = list(zip(coords, coords[1:]))
    lengths = [
        math.hypot((x2 - x1) * math.cos(math.radians((y1 + y2) / 2)), y2 - y1)
        for (x1, y1), (x2, y2) in segments
    ]
    return segments, lengths


def along(segments, lengths, fraction):
    remaining = sum(lengths) * fraction
    for ((x1, y1), (x2, y2)), length in zip(segments, lengths):
        if length and remaining <= length:
            w = remaining / length
            return [round(y1 + w * (y2 - y1), 5), round(x1 + w * (x2 - x1), 5)]
        remaining -= length
    return list(reversed(segments[-1][1]))


def estimate(roads, t, z, s, h):
    n = int(h)
    matches = [
        r
        for r in roads.get((t, z, unicodedata.normalize("NFC", s).lower().strip()), [])
        if min(r[0], r[1]) <= n <= max(r[0], r[1]) and (n - r[0]) % 2 == 0
    ]
    if len(matches) != 1:
        return
    a, b, coords, row, digest, side = matches[0]
    # Center each same-parity number in its own equal share of the line.
    f = (abs(n - a) + 1) / (abs(b - a) + 2)
    segments, lengths = shape(coords)
    if not sum(lengths):
        return
    # Avoid projecting to a far end on kilometer-scale sections.
    fallback = sum(lengths) * 111195 > 1000
    mid = along(segments, lengths, 0.5)
    return dict(
        mid=mid,
        line=mid if fallback else along(segments, lengths, f),
        fallback=fallback,
        row=row,
        sha256=digest,
        side=side,
    )


def build(db):
    db.execute("""create temp table estimates(
      id varchar, h varchar, a varchar, y int, x int, source_row bigint,
      source_sha256 varchar, side varchar, fallback boolean)""")
    if not os.getenv("NAMUR_ROADS"):
        return
    catalog = ranges(db)
    sites = db.execute("""
    select region_code||':'||municipality_id||':'||street_id||':'||postcode id,
      street_id,postcode,min(streetname_fr),house_number,
      arg_min(address_id,(box_number is not null,address_id))
    from raw where status='current' and region_code='BE-WAL' and municipality_name_fr='Namur'
    and street_id is not null and regexp_full_match(house_number,'[1-9][0-9]*')
    group by all having count(distinct streetname_fr)=1 and
    count(*) filter(latitude between 49 and 52 and longitude between 2 and 7)=0
    """).fetchall()
    output = []
    for key, t, z, s, h, ref in sites:
        e = estimate(catalog, t, z, s, h)
        if e:
            y, x = e["line"]
            output.append(
                (
                    key,
                    h,
                    ref,
                    round(y * 100000),
                    round(x * 100000),
                    e["row"],
                    e["sha256"],
                    e["side"],
                    e["fallback"],
                )
            )
    if output:
        db.executemany("insert into estimates values (?,?,?,?,?,?,?,?,?)", output)
    print("Road estimates", len(output))


if __name__ == "__main__":
    db = duckdb.connect(config={"threads": 2, "memory_limit": "2GB"})
    roads = ranges(db)
    rows = json.loads(Path(sys.argv[1]).read_text())
    for r in rows:
        r.update(estimate(roads, r["t"], r["z"], r["s"], r["h"]) or {})
    Path(".cache/road-output.json").write_text(json.dumps(rows))
