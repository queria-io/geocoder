"""Select regional inputs and normalize distinct names once per build."""

import os
import sys

import duckdb
from download import root, states

st = sys.argv[1]
code = {v: k for k, v in {**states(), "78": "VI", "66": "GU", "69": "MP"}.items()}[st]
db = duckdb.connect(config={"memory_limit": "3GB", "threads": 2})
files = list((root / "roads").glob(code + "???.parquet"))
if "ROAD_CODES" in os.environ:
    files = [
        root / "roads" / (c + ".parquet")
        for c in os.environ["ROAD_CODES"].split(",")
        if c and c.startswith(code)
    ]
points = list((root / "points" / ("st=" + st)).glob("*.parquet"))
support = os.getenv("POINT_SUPPORT")
if support and (
    os.getenv("HOLDOUT") != "support"
    or support not in {p.stem for p in files}
    or any(os.getenv(k) for k in (
        "LOCAL_SITES", "OMIT_POINTS", "RURAL_COUNTIES", "OUTPUT_REGION",
        "FL_PARCELS", "COMPACT_ROWS", "ROAD_CODES",
    ))
):
    raise ValueError("Select one county in a full-state, isolated NAD support build")
if os.getenv("TIGER_NAMES"):
    from feature_names import stage

    if os.getenv("HOLDOUT") != ("support" if support else "names") or any(
        os.getenv(k) for k in ("LOCAL_SITES", "OMIT_POINTS", "RURAL_COUNTIES", "OUTPUT_REGION")
    ):
        raise ValueError("Select an isolated road name trial")
    selected = os.environ["TIGER_NAMES"]
    if selected == "1":
        stage(files)
    else:
        counties = set(selected.split(","))
        chosen = [p for p in files if p.stem in counties]
        if {p.stem for p in chosen} != counties:
            raise ValueError("Missing or out-of-state feature names")
        stage(chosen)
if os.getenv("USGS_PR_TRIAL") == "1":
    if st != "PR" or os.getenv("HOLDOUT") != "trial":
        raise ValueError("Use an isolated Puerto Rico facility build")
    from pr_structures import stage

    points.append(stage(db))
if st == "CA" and (root / "la.parquet").exists():
    points.append(root / "la.parquet")
if os.getenv("MN_PARCELS"):
    from metro import verified

    if st != "MN" or os.getenv("HOLDOUT") != "parcel" or any(
        os.getenv(k) for k in ("OUTPUT_REGION", "OMIT_POINTS", "RURAL_COUNTIES", "LOCAL_SITES")
    ):
        raise ValueError("Use an isolated Minnesota parcel build")
    points.append(verified(files))
footprints = os.getenv("WI_FOOTPRINTS")
if os.getenv("WI_EDGES") == "1" and os.getenv("WI_GAPS") != "1":
    raise ValueError("Road evidence requires the Wisconsin parcel supplement")
if os.getenv("WI_GAPS") and not footprints:
    raise ValueError("Use the parcel supplement only with Wisconsin footprints")
if footprints:
    from footprint import CODES
    codes = os.getenv("ROAD_CODES", "").split(",")
    if (
        footprints not in ("single", "group")
        or st != "WI"
        or points
        or os.getenv("SITE_ALIASES")
        or not set(codes).issubset(CODES)
        or sorted(codes) != sorted(p.stem for p in files)
        or len(set(codes)) != len(codes)
        or os.getenv("LOCAL_SITES") != ",".join("wi12-" + c for c in codes)
    ):
        raise ValueError("Use pinned Wisconsin counties without NAD or aliases")
if os.getenv("LOCAL_SITES"):
    from open_points import sources, verified

    local_keys = sorted(set(os.environ["LOCAL_SITES"].split(",")))
    with_parcels = bool(os.getenv("FL_PARCELS"))
    if with_parcels and (
        st != "FL"
        or any(k not in sources or sources[k]["state"] != st for k in local_keys)
        or {sources[k]["code"] for k in local_keys}.intersection(os.environ["FL_PARCELS"].split(","))
    ):
        raise ValueError("Use disjoint Florida site and parcel counties")
    if os.getenv("HOLDOUT") != ("parcel" if with_parcels else "sites") or any(
        os.getenv(k) for k in ("OUTPUT_REGION", "OMIT_POINTS", "RURAL_COUNTIES", "OAKLAND_PARCELS")
    ):
        raise ValueError("Use a separate local site comparison")
    if any(k.startswith("wi12-") for k in local_keys):
        from wibulk import register

        if os.getenv("SITE_ALIASES") not in (None, "", "city") or not all(
            k.startswith("wi12-") for k in local_keys
        ):
            raise ValueError("Use the Wisconsin bulk sources in a separate trial")
        for k in local_keys:
            register(k.removeprefix("wi12-"))
    if "sf-eas" in local_keys:
        from sf_eas import KEY, SOURCE

        sources[KEY] = SOURCE
    for key in local_keys:
        points.append(verified(key, st, files))
if os.getenv("FL_COVER") and (
    os.environ["FL_COVER"] != "12121" or "12121" not in os.getenv("FL_PARCELS", "").split(",")
):
    raise ValueError("Land cover trial requires the pinned Suwannee parcel snapshot")
if os.getenv("FL_PARCELS"):
    from florida import verified

    if (
        st != "FL"
        or os.getenv("HOLDOUT") != "parcel"
        or os.getenv("OMIT_POINTS")
        or os.getenv("RURAL_COUNTIES")
        or os.getenv("OUTPUT_REGION")
    ):
        raise ValueError("Florida parcels require an isolated Florida build")
    for county in sorted(set(os.environ["FL_PARCELS"].split(","))):
        source = verified(county, files)
        if county == os.getenv("FL_COVER"):
            from parcel_cover import stage
            source = stage(db, source)
        points.append(source)
if os.getenv("OAKLAND_PARCELS") == "1":
    counties = os.getenv("RURAL_COUNTIES")
    isolated = not counties and os.getenv("HOLDOUT") == "parcel"
    if (
        st != "MI"
        or (root / "roads" / "26125.parquet") not in files
        or not (isolated or (counties and "26125" in counties.split(",")))
        or os.getenv("OMIT_POINTS")
    ):
        raise ValueError("Oakland parcels require a Michigan pilot including county 26125")
    import hashlib
    import json

    parcel = root / "oakland.parquet"
    receipt = json.loads(parcel.with_suffix(".json").read_text())
    if hashlib.sha256(parcel.read_bytes()).hexdigest() != receipt["sha256"]:
        raise ValueError("Parcel snapshot mismatch")
    points.append(parcel)
if os.getenv("HOLDOUT") == st or os.getenv("OMIT_POINTS"):
    points = []
for table, paths, schema in [
    (
        "points",
        points,
        "id house street county city postal urb zip lat lng placement provider lifecycle",
    ),
    ("roads", files, "geoid id street zip a b parity line"),
]:
    if paths:
        db.read_parquet([str(x) for x in paths], hive_partitioning=False).create_view(
            table
        )
    else:
        db.execute(
            "create view "
            + table
            + " as select "
            + ",".join("null::varchar as " + col for col in schema.split())
            + " where false"
        )
    if table == "points" and footprints:
        from footprint import stage
        if os.getenv("WI_GAPS") == "1":
            from wigaps import merge
            merge(db, codes)
        if os.getenv("WI_EDGES") == "1":
            import parcel_edges
            parcel_edges.stage(db, codes)
        stage(db, root, codes, footprints == "group")
        continue
    alias_mode = os.getenv("SITE_ALIASES")
    if table == "points" and os.getenv("LOCAL_SITES") and alias_mode in ("1", "city"):
        from site_aliases import augment, city_pairs

        augment(db, city_pairs(st), city_only=alias_mode == "city")
        if os.getenv("WI_ANCHOR"):
            from parcel_anchor import anchor

            code = os.environ["WI_ANCHOR"]
            if alias_mode != "city" or "wi12-" + code not in local_keys:
                raise ValueError("Choose a staged Wisconsin bulk county in city mode")
            anchor(db, code)
        if alias_mode == "1" and os.getenv("PARCEL_LOCALITY") == "1":
            from open_points import town_rows
            from site_aliases import town_sites

            town_sites(db, [row for key in local_keys for row in town_rows(key)])
            if os.getenv("ROAD_CITY_HINTS") == "1":
                db.execute("copy names to '.cache/site_cities.parquet' (format parquet)")
                if os.getenv("ZCTA_CITY_HINTS") == "1":
                    from zcta_hints import stage

                    stage(db)
        db.execute("copy augmented to '.cache/points.parquet' (format parquet)")
        continue
    db.execute(f"copy {table} to '.cache/{table}.parquet' (format parquet)")
print(st, len(points), len(files))

if os.getenv("RURAL_COUNTIES"):
    import hashlib
    import json

    paths = []
    for c in sorted(set(os.environ["RURAL_COUNTIES"].split(","))):
        road = root / "roads" / (c + ".parquet")
        if road not in files:
            raise ValueError("Rural county missing from regional roads")
        path = root / "rural" / (c + ".parquet")
        receipt = json.loads(path.with_suffix(".json").read_text())
        for key, source in [("sha256", path), ("roads", road)]:
            if hashlib.sha256(source.read_bytes()).hexdigest() != receipt[key]:
                raise ValueError("Rural snapshot mismatch")
        paths.append(str(path))
    db.read_parquet(paths).write_parquet(".cache/dwellings.parquet")
