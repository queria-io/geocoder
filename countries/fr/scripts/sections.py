"""Validate WFS receipts and preserve complete lines, original side labels and bounds."""

import csv
import json
from pathlib import Path

import duckdb
import shapely
from roads import get, root

folder = Path(".cache/sections")
folder.mkdir(exist_ok=True)
db = duckdb.connect(config={"threads": 1, "memory_limit": "1GB"})
with (folder / "coverage.csv").open("w") as report:
    w = csv.writer(report, lineterminator="\n")
    w.writerow(["department", "expected", "observed", "complete", "interpolable_sides"])
    for row in csv.DictReader(Path(".cache/sources.csv").open()):
        dep = row["department"]
        ids = set()
        total = None
        usable = 0
        start = 0
        while (root / f"{dep}-{start}.json").exists():
            data = get(dep, start, 5000)
            batch = data["features"]
            meta = json.loads((root / f"{dep}-{start}.meta").read_text())
            if total is None:
                total = int(data["numberMatched"])
            if total != int(data["numberMatched"]) or len(batch) != min(
                total - start, 5000
            ):
                raise ValueError(dep)
            if not batch:
                break
            temp = folder / f"{dep}-{start}.ndjson"
            dest = temp.with_suffix(".parquet")
            with temp.open("w") as f:
                for feature in batch:
                    props = feature["properties"]
                    if props["cleabs"] in ids or not props[
                        "insee_commune_gauche"
                    ].startswith(dep):
                        raise ValueError(dep)
                    ids.add(props["cleabs"])
                    geom = shapely.force_2d(shapely.geometry.shape(feature["geometry"]))
                    if not geom.is_valid or geom.geom_type != "LineString":
                        raise ValueError("Invalid road line")
                    for side in ("gauche", "droite"):
                        a, b = [
                            str(props[f"borne_{edge}_{side}"] or "")
                            for edge in ("debut", "fin")
                        ]
                        usable += int(
                            a.isdigit()
                            and b.isdigit()
                            and min(int(a), int(b)) > 0
                            and a != b
                            and int(a) % 2 == int(b) % 2
                            and bool(props["nom_voie_ban_" + side])
                        )
                    print(
                        json.dumps(
                            dict(
                                **props,
                                department=dep,
                                geom=geom.wkb_hex,
                                source_sha256=meta["sha256"],
                                retrieved=meta["date"],
                            )
                        ),
                        file=f,
                    )
            fields = {
                k: "VARCHAR"
                for k in [
                    *batch[0]["properties"],
                    "department",
                    "geom",
                    "source_sha256",
                    "retrieved",
                ]
            }
            db.execute(f"""copy (select * exclude(geom),from_hex(geom) as wkb_4326
        from read_json('{temp}',format='newline_delimited',columns={fields}))
        to '{dest}.part' (format parquet,compression zstd)""")
            Path(str(dest) + ".part").replace(dest)
            temp.unlink()
            start += len(batch)
            if start >= total:
                break
        w.writerow([dep, total, start, total == start, usable])
        print(dep, total, start, usable, flush=True)
