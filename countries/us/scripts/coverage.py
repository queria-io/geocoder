"""Compare NAD rows with Census housing units. Keep unassigned totals separate."""

import csv, re, unicodedata
from collections import Counter, defaultdict
import duckdb, openpyxl, shapefile
from download import root, states


def norm(name):
    return re.sub("[^A-Z0-9]", "", unicodedata.normalize("NFKD", name.upper())).replace(
        "SAINT", "ST"
    )


def census():
    codes = states()
    aliases = defaultdict(set)
    rows = {}
    hu = {
        norm(r[0]): r[-1]
        for r in openpyxl.load_workbook(
            root / "hu.xlsx", read_only=True, data_only=True
        ).active.values
        if r[0] and isinstance(r[-1], int)
    }
    with open(root / "pop.csv", encoding="latin1") as f:
        for r in csv.DictReader(f):
            if r["COUNTY"] == "000":
                continue
            geo = r["STATE"] + r["COUNTY"]
            rows[geo] = [
                codes[r["STATE"]],
                r["CTYNAME"],
                int(r["POPESTIMATE2025"]),
                hu[norm(r["CTYNAME"] + r["STNAME"])],
                2025,
            ]
    for r in shapefile.Reader(str(root / "prblock.zip")).iterRecords():
        row = rows.setdefault("72" + r.COUNTYFP20, ["PR", "", 0, 0, 2020])
        row[2] += r.POP20
        row[3] += r.HOUSING20
    for r in shapefile.Reader(str(root / "counties.zip")).iterRecords():
        if r.GEOID not in rows:
            continue
        row = rows[r.GEOID]
        row[1] = r.NAMELSAD
        for name in (r.NAME, r.NAMELSAD):
            aliases[row[0], norm(name)].add(r.GEOID)
    return rows, aliases


if __name__ == "__main__":
    rows, aliases = census()
    db = duckdb.connect(config={"threads": 2, "memory_limit": "4GB"})
    counts = Counter()
    missing = Counter()
    import shapely
    import numpy as np
    from shapely.geometry import shape

    polygons = {}
    ambiguous = [v for v in aliases.values() if len(v) > 1]
    with shapefile.Reader(str(root / "counties.zip")) as reader:
        for idx, r in enumerate(reader.iterRecords()):
            if any(r.GEOID in ids for ids in ambiguous) or len(r.NAMELSAD) >= 40:
                polygons[r.GEOID] = shape(reader.shape(idx).__geo_interface__)
    with open(root / "unassigned.csv", "w") as unknown:
        out = csv.writer(unknown)
        out.writerow(["state", "county", "points"])
        for (
            st,
            county,
            n,
        ) in db.execute("""select st,county,count(*) from '.cache/nad/*.parquet'
                where lat between -90 and 90 and lng between -180 and 180 group by all""").fetchall():
            found = aliases[st, norm(county or "")]
            if len(found) == 1:
                counts[next(iter(found))] += n
            else:
                if not found and county and len(county.rstrip()) >= 39:
                    found = set().union(
                        *(
                            v
                            for (s, k), v in aliases.items()
                            if s == st and k.startswith(norm(county))
                        )
                    )
                if found and all(key in polygons for key in found):
                    x, y = (
                        db.execute(
                            """select lng,lat from '.cache/nad/*.parquet'
                      where st=? and county=? and lat between -90 and 90 and lng between -180 and 180""",
                            [st, county],
                        )
                        .fetchnumpy()
                        .values()
                    )
                    left = np.ones(len(x), dtype=bool)
                    for key in sorted(found):
                        hit = shapely.contains_xy(polygons[key], x, y) & left
                        counts[key] += int(hit.sum())
                        left &= ~hit
                    n = int(left.sum())
                if not n:
                    continue
                missing[st] += n
                out.writerow([st, county, n])
    with open(root / "coverage.csv", "w") as f:
        out = csv.writer(f)
        out.writerow(
            [
                "geoid",
                "state",
                "county",
                "population",
                "housing",
                "year",
                "points",
                "ratio",
                "unassigned_state",
            ]
        )
        for geo, (st, name, pop, h, year) in sorted(
            rows.items(), key=lambda pair: -pair[1][2]
        ):
            out.writerow(
                [
                    geo,
                    st,
                    name,
                    pop,
                    h,
                    year,
                    counts[geo],
                    round(counts[geo] / h, 5) if h else "",
                    missing[st],
                ]
            )
    print(len(rows), sum(counts.values()), sum(missing.values()))
