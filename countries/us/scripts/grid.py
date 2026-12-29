"""Project grid and alphanumeric ranges without flattening their prefixes."""

import csv, json, re, sys, zipfile
import duckdb, shapefile
from download import get, root
from inputs import tiger
from storage import connect, save


def project(code, path, db, client):
    dest = root / "grid" / (code + ".parquet")
    dest.parent.mkdir(exist_ok=True)
    if dest.exists():
        return
    with zipfile.ZipFile(path) as z:
        xml = z.read(next(x for x in z.namelist() if x.endswith(".shp.iso.xml")))
        if b"free to use in a product or publication" not in xml:
            raise ValueError("Review terms")
    out = root / "grid.csv"
    with shapefile.Reader(str(path)) as reader, out.open("w") as f:
        w = csv.writer(f)
        w.writerow("geoid id street zip prefix a b parity line".split())
        count = 0
        for sr in reader.iterShapeRecords():
            r = sr.record
            if not r.FULLNAME or len(sr.shape.parts) != 1:
                continue
            for side in "LR":
                a, b = (
                    re.fullmatch(r"([A-Z0-9-]*[A-Z-])([0-9]+)", r[side + k].upper())
                    for k in ("FROMHN", "TOHN")
                )
                if not a or not b or a[1] != b[1]:
                    continue
                w.writerow(
                    [
                        code,
                        str(r.TLID) + side,
                        r.FULLNAME,
                        r["ZIP" + side],
                        a[1],
                        a[2],
                        b[2],
                        r["PARITY" + side],
                        json.dumps(sr.shape.points, separators=(",", ":")),
                    ]
                )
                count += 1
    db.execute(
        f"""copy (select * from read_csv('.cache/grid.csv',all_varchar=true,header=true,delim=',',quote='"',escape='"')) to '{dest}.tmp' (format parquet,compression zstd)"""
    )
    out.unlink()
    tmp = dest.with_suffix(".parquet.tmp")
    if client:
        save(client, tmp, f"grid/2026/{code}.parquet")
        save(client, root / (path.name + ".json"), f"grid/2026/{code}.json")
    tmp.replace(dest)
    print(code, count, flush=True)


if __name__ == "__main__":
    db = duckdb.connect(config={"memory_limit": "512MB", "threads": 1})
    client = connect()
    for code in dict.fromkeys(sys.argv[1:]):
        if not re.fullmatch("[0-9]{5}", code):
            sys.exit("Expected GEOID")
        if (root / "grid" / (code + ".parquet")).exists():
            continue
        if (root / (code + ".zip.rejected")).exists():
            sys.exit("Source denied this file")
        try:
            path = get(
                "grid-" + code + ".zip",
                tiger + "ADDRFEAT/tl_2026_" + code + "_addrfeat.zip",
            )
            project(code, path, db, client)
            if client:
                path.unlink()
        except Exception as e:
            print(code, type(e).__name__, flush=True)
            sys.exit(1)
