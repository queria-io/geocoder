"""Associate parcel centers with a Census statistical area, never a delivery ZIP."""

import hashlib
import io
import zipfile

import shapefile
import shapely

from download import get


def areas():
    path = get(
        "tl_2026_us_zcta520.zip",
        "https://www2.census.gov/geo/tiger/TIGER2026/ZCTA520/tl_2026_us_zcta520.zip",
    )
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != (
            "563a12245eacd2d2f9bafe58314e918fbf70dedd33750b1fff8a280acb317d12"
        ):
            raise ValueError("Review the Census ZCTA release")
    with zipfile.ZipFile(path) as z:
        files = {
            ext: io.BytesIO(z.read("tl_2026_us_zcta520." + ext))
            for ext in ("shp", "shx", "dbf")
        }
    return shapefile.Reader(**files)


def labels(points, reader):
    coords = shapely.points([(x, y) for _, x, y in points])
    tree = shapely.STRtree(coords)
    bounds = shapely.total_bounds(coords).tolist()
    for i, record in enumerate(reader.iterRecords(fields=["ZCTA5CE20"])):
        shape = reader.shape(i, bbox=bounds)
        if shape is None:
            continue
        polygon = shapely.geometry.shape(shape.__geo_interface__)
        if polygon.is_valid:
            for j in tree.query(polygon, predicate="contains"):
                yield points[j][0], record.ZCTA5CE20


def stage(db):
    rows = db.execute("""
        select id, lng, lat from augmented
        where placement='Parcel center' and zip is null and postal is null
    """).fetchall()
    db.execute("create temp table centers(id varchar, zcta varchar)")
    if rows:
        with areas() as reader:
            matches = list(labels(rows, reader))
        if matches:
            db.executemany("insert into centers values (?, ?)", matches)
    db.execute("""
        copy (
          select id, min(zcta) as zcta, min(name) as hint from centers
          left join names on names.zip=centers.zcta
          group by id having count(distinct zcta)=1 and count(distinct name)=1
        ) to '.cache/zcta_hints.parquet' (format parquet)
    """)
