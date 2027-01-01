"""Extract common Census ZCTA boundary segments from the official polygon file."""

import hashlib
import struct
import zipfile
from pathlib import Path

import duckdb
import numpy as np
import shapefile
from download import get

p = get(
    "tl_2026_us_zcta520.zip",
    "https://www2.census.gov/geo/tiger/TIGER2026/ZCTA520/tl_2026_us_zcta520.zip",
)
with p.open("rb") as f:
    if (
        hashlib.file_digest(f, "sha256").hexdigest()
        != "563a12245eacd2d2f9bafe58314e918fbf70dedd33750b1fff8a280acb317d12"
    ):
        raise ValueError("Review the Census ZCTA release")
db = duckdb.connect(
    config={"memory_limit": "5GB", "threads": 3, "temp_directory": ".cache/zcta-spill"}
)
db.execute("create table pairs(z varchar,a double,b double,c double,d double)")
with zipfile.ZipFile(p) as z:
    with (
        shapefile.Reader(dbf=z.open("tl_2026_us_zcta520.dbf")) as records,
        z.open("tl_2026_us_zcta520.shp") as f,
    ):
        f.read(100)
        block = []

        def flush():
            db.register("m", np.concatenate(block, axis=1))
            db.execute(
                "insert into pairs select lpad(column0::int::varchar,5,'0'),column1,column2,column3,column4 from m"
            )
            db.unregister("m")
            block.clear()

        for r in records.iterRecords(fields=["ZCTA5CE20"]):
            size = 2 * struct.unpack(">ii", f.read(8))[1]
            buf = f.read(size)
            assert struct.unpack_from("<i", buf)[0] == 5
            parts, n = struct.unpack_from("<ii", buf, 36)
            xy = np.frombuffer(buf, "<f8", count=n * 2, offset=44 + 4 * parts).reshape(
                -1, 2
            )
            a = xy[:-1]
            b = xy[1:]
            # Canonicalize segment orientation, then discard artificial segments
            # between the end of one ring and the beginning of the next.
            mask = (a[:, 0] < b[:, 0]) | ((a[:, 0] == b[:, 0]) & (a[:, 1] < b[:, 1]))
            i = np.frombuffer(buf, "<i4", count=parts, offset=44)[1:] - 1
            low = np.where(mask[:, None], a, b)
            high = np.where(mask[:, None], b, a)
            block.append(
                np.delete(
                    np.vstack([np.full(n - 1, int(r[0])), low.T, high.T]), i, axis=1
                )
            )
            if len(block) == 500:
                flush()
        if block:
            flush()
        assert not f.read(1)
print(db.sql("select count(*) from pairs").fetchall(), flush=True)
out = Path(".cache/zcta-edges.csv")
db.execute(
    f"""copy (select distinct min(z) z1,max(z) z2 from pairs where a<>c or b<>d group by a,b,c,d having min(z)<>max(z) order by 1,2) to '{out}' (header)"""
)
