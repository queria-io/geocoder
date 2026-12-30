"""Project pinned CC0 civic exports and retain their original record positions."""
import csv
import re
from sources import cache, lombardy


def project(db):
    path = cache / "lombardy.csv"
    with path.open("w", newline="") as output:
        out = csv.writer(output)
        out.writerow(["source","id","code","street","num","suffix","cap","lon","lat"])
        for view, spec in lombardy.items():
            count = 0
            with (cache / (view+".csv")).open(newline="") as raw:
                for count, row in enumerate(csv.DictReader(raw), 1):
                    if "point" in row:
                        street = row["classe_top"], row["descrizion"]
                        xy = re.fullmatch(r"POINT \(([\d.]+) ([\d.]+)\)", row["point"])
                        if not xy:
                            raise ValueError("Invalid WKT")
                        x, y = xy.groups()
                    elif "lon" in row:
                        street = row["classetoponimo"], row["descrizionetoponimo"]
                        x, y = row["lon"], row["lat"]
                    else:
                        street = row["classe_toponimo"], row["nome_toponimo"]
                        x, y = row["longitude"], row["latitude"]
                    if not x or not y or not float(x) or not float(y):
                        x = y = None
                    elif not (8 < float(x) < 12 and 44 < float(y) < 47):
                        raise ValueError("Coordinate outside Lombardy bounds")
                    cap = row["cap"] if re.fullmatch(r"\d{5}", row["cap"]) else None
                    out.writerow(["lombardy",f"{view}:{count}",spec["code"],
                                  " ".join(street).strip(),row["numero"],
                                  row.get("subalterno","").strip(),cap,x,y])
            if count != spec["rows"] or count >= 50000:
                raise ValueError(f"Review export size and pagination for {view}")
        valley(out)
    db.execute("""copy (select * replace (lon::double as lon,lat::double as lat)
        from read_csv('.cache/lombardy.csv',all_varchar=true))
        to '.cache/lombardy.parquet' (format parquet,compression zstd)""")

def valley(out):
    """Use the valley release only where no municipal release is selected."""
    import json
    import math
    from pathlib import Path
    from pyproj import Transformer

    towns = json.loads(Path("valle.json").read_text())
    covered = {spec["code"] for spec in lombardy.values()}
    transform = Transformer.from_crs(32632,4326,always_xy=True)
    count = 0
    for start in (0,50000):
        with (cache/f"valle{start}").open(newline="") as f:
            for row in csv.DictReader(f):
                count += 1
                code = towns[row["comune"]]
                east, north = float(row["point_x"]), float(row["point_y"])
                lon = lat = None
                if east or north:
                    lon, lat = transform.transform(east,north)
                    y, x = map(float,row["geocoded_column"].strip("()").split(","))
                    # The published geographic column is rounded to five decimals.
                    if not (9 < lon < 11 and 45 < lat < 47 and
                            math.hypot((lon-x)*79000,(lat-y)*111200) < 1):
                        raise ValueError("Review Valle Sabbia coordinate agreement")
                if code not in covered:
                    out.writerow(["lombardy",f"kakt-jtas:{count}",code,
                                  (row["classe_top"]+" "+row["descrizion"]).strip(),
                                  row["numero"],row["subalterno"].strip(),None,lon,lat])
        if count != (50000 if start == 0 else 54056):
            raise ValueError("Review Valle Sabbia pagination")
