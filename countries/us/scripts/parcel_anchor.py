"""Use one spatially unambiguous NAD location as a parcel representative."""

import hashlib
import tempfile
import zipfile
from pathlib import Path

import download
import pyproj
import shapefile
import shapely as sh
from wibulk import COUNTIES, RELEASES, sources


def unique_inside(tree, polygon):
    if polygon.geom_type != "Polygon" or not polygon.is_valid:
        return None
    hits = tree.query(polygon, predicate="contains")
    return int(hits[0]) if len(hits) == 1 else None


def anchor(db, code):
    key = "wi12-" + code
    prefix = "LOCAL:" + key + ":1200:"
    source = sources[key]
    nad = db.execute(
        """select min(id),lng,lat from points
        where county=? and not starts_with(id,'LOCAL:')
        and coalesce(upper(lifecycle),'') not in ('RETIRED','INACTIVE','DELETED')
        and lng is not null and lat is not null group by lng,lat""",
        [COUNTIES[code]],
    ).fetchall()
    if not nad:
        raise ValueError("Missing county address points")
    ids, x, y = zip(*nad, strict=True)
    wanted = {
        int(i.split(":")[-1])
        for (i,) in db.execute(
            "select id from sites where starts_with(id,?)", [prefix]
        ).fetchall()
    }
    stop = download.root / "stop-web.s3.wisc.edu"
    if stop.exists():
        raise RuntimeError("Source paused")
    pairs = []
    with tempfile.TemporaryDirectory(dir="/dev/shm") as tmp:
        original = download.root
        try:
            download.root = Path(tmp)
            p = download.get(key + ".zip", source["url"])
        finally:
            download.root = original
            if (Path(tmp) / stop.name).exists():
                stop.touch()
        if hashlib.sha256(p.read_bytes()).hexdigest() != RELEASES[code]:
            raise ValueError("Review the WLIP archive")
        with zipfile.ZipFile(p) as z:
            files = {Path(f).suffix.lower(): f for f in z.namelist()}
            crs = pyproj.CRS.from_wkt(z.read(files[".prj"]).decode())
            transform = pyproj.Transformer.from_crs(4326, crs, always_xy=True)
            tree = sh.STRtree(sh.points(*transform.transform(x, y)))
            with shapefile.Reader(
                shp=z.open(files[".shp"]), shx=z.open(files[".shx"])
            ) as reader:
                for i, shape in enumerate(reader.iterShapes(), 1):
                    if i not in wanted or not shape.shapeType:
                        continue
                    j = unique_inside(tree, sh.geometry.shape(shape.__geo_interface__))
                    if j is not None:
                        pairs.append((prefix + str(i), ids[j], x[j], y[j]))
    if not pairs:
        raise ValueError("No parcel anchors")
    db.execute(
        """create temp table anchors as
        select unnest(?) id,unnest(?) nad,unnest(?) lng,unnest(?) lat""",
        list(zip(*pairs, strict=True)),
    )
    # Spatial containment alone cannot verify the building or house number.
    db.execute("""update sites s set lng=a.lng,lat=a.lat,
        id=s.id||'|NAD24:'||a.nad,
        provider=s.provider||' + USDOT NAD r24 (single interior location)',
        placement='Parcel interior address point'
        from anchors a where s.id=a.id""")
    print(code, "anchored", len(pairs))
