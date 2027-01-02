"""Read each county once and retain only street sides with ranges."""

import sys, csv, json, re, zipfile, os
import duckdb, shapefile
from download import get, root, unavailable
from inputs import tiger
from storage import connect, save


def retain_features():
    return os.getenv("KEEP_ADDRFEAT") == "1"


def upload(code, path, client, dest):
    folder = dest.parent
    if client:
        save(client, folder / (code + ".parquet.tmp"), f"tiger/2026/{code}.parquet")
        save(client, root / (code + ".zip.json"), f"tiger/2026/{code}.json")
        if retain_features():
            for suffix in (".parquet", ".json"):
                feature = root / "features" / "streets" / (code + suffix)
                save(client, feature, "tiger-features/2026/" + feature.name)
        path.unlink()
    (folder / (code + ".parquet.tmp")).replace(dest)
    print(code, flush=True)


def fetch(code):
    if not re.fullmatch("[0-9]{5}", code):
        raise ValueError("Expected a county GEOID")
    return get(code + ".zip", tiger + f"ADDRFEAT/tl_2026_{code}_addrfeat.zip")


def road(code, db, path, client=None):
    if not re.fullmatch("[0-9]{5}", code):
        raise ValueError("Expected a county GEOID")
    folder = root / "roads"
    folder.mkdir(exist_ok=True)
    dest = folder / (code + ".parquet")
    if dest.exists():
        return

    with zipfile.ZipFile(path) as z:
        xml = z.read(next(x for x in z.namelist() if x.endswith(".shp.iso.xml")))
        if b"free to use in a product or publication" not in xml:
            raise ValueError("Review source terms")
    from grid import project

    if retain_features():
        from features import build

        full = build("streets", code)
        source = json.loads(path.with_suffix(".zip.json").read_text())
        receipt = json.loads(full.with_suffix(".json").read_text())["sources"][0]
        if receipt["sha256"] != source["sha256"]:
            raise ValueError("Mixed ADDRFEAT versions")
    project(code, path, db, client)
    tmp = root / "road.csv"
    with shapefile.Reader(str(path)) as reader, tmp.open("w") as f:
        out = csv.writer(f)
        out.writerow(["geoid", "id", "street", "zip", "a", "b", "parity", "line"])
        for sr in reader.iterShapeRecords():
            r = sr.record
            if not r.FULLNAME or len(sr.shape.parts) != 1:
                continue
            for side in "LR":
                a, b = r[side + "FROMHN"], r[side + "TOHN"]
                if a.isdecimal() and b.isdecimal():
                    out.writerow(
                        [
                            code,
                            str(r.TLID) + side,
                            r.FULLNAME,
                            r["ZIP" + side],
                            a,
                            b,
                            r["PARITY" + side],
                            json.dumps(sr.shape.points, separators=(",", ":")),
                        ]
                    )
    db.execute(f"""copy (select * from read_csv('.cache/road.csv',header=true,all_varchar=true))
        to '{dest}.tmp' (format parquet,compression zstd)""")
    tmp.unlink()
    return dest


if __name__ == "__main__":
    db = duckdb.connect(config={"threads": 1, "memory_limit": "1GB"})
    codes = sys.argv[1:]
    if codes == ["all"]:
        listing = get("addrfeat.html", tiger + "ADDRFEAT/").read_text()
        all_codes = set(re.findall(r"tl_2026_(\d{5})_addrfeat.zip", listing))
        if not all_codes:
            sys.exit("Missing county listing")
        all_codes -= unavailable(all_codes)
        codes = [
            r["geoid"]
            for r in csv.DictReader(open(root / "coverage.csv"))
            if r["geoid"] in all_codes
        ]
        codes += sorted(all_codes - set(codes))
    client = connect()
    from concurrent.futures import ThreadPoolExecutor
    from collections import deque

    codes = [
        c
        for c in dict.fromkeys(codes)
        if not (root / "roads" / (c + ".parquet")).exists()
    ]
    # Only the single downloader contacts the publisher. Pipeline remote I/O
    # with one local transformation. Bound the number of files in flight.
    with ThreadPoolExecutor(1) as downloader, ThreadPoolExecutor(2) as uploads:
        pending = deque()
        batches = iter(codes)
        code = ""
        try:
            next_code = next(batches, None)
            if next_code:
                task = downloader.submit(fetch, next_code)
            while next_code:
                code = next_code
                path = task.result()
                next_code = next(batches, None)
                if next_code:
                    task = downloader.submit(fetch, next_code)
                dest = road(code, db, path, client)
                pending.append(uploads.submit(upload, code, path, client, dest))
                if len(pending) >= 4:
                    pending.popleft().result()
            for future in pending:
                future.result()
        except Exception as exc:
            print(
                code,
                type(exc).__name__,
                getattr(exc, "response", {})
                .get("ResponseMetadata", {})
                .get("HTTPStatusCode"),
                flush=True,
            )
            sys.exit(1)
