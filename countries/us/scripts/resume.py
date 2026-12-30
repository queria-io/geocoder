"""Recover projected inputs or already built indexes after a workspace reset."""

import json, sys, re, shutil
from pathlib import Path
from storage import connect, restore, bucket
from download import root


def keys(client, prefix):
    for page in client.get_paginator("list_objects_v2").paginate(
        Bucket=bucket, Prefix="us/" + prefix
    ):
        for item in page.get("Contents", []):
            if shutil.disk_usage(root).free - item["Size"] < 6 * 2**30:
                raise RuntimeError("Disk reserve")
            yield item["Key"][3:]


def fetch(client, key, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    restore(client, path, key)


def resume(client, regions):
    for key in keys(client, "receipts/"):
        if not re.fullmatch("receipts/([BR]?[A-Z]{2}|geo|suggest).json", key):
            continue
        st = Path(key).stem
        if regions and st not in regions:
            continue
        path = root / "receipt" / Path(key).name
        if (Path("public/sdb") / st / "data/manifest.json").exists():
            continue
        fetch(client, key, path)
        info = json.loads(path.read_text())
        prefix = info["objectPrefix"]
        if not re.fullmatch("indexes/[0-9a-f]{64}/" + st + "/", prefix):
            raise ValueError("Invalid checkpoint")
        items = sorted(keys(client, prefix), key=lambda x: x.endswith("manifest.json"))
        if not items or not items[-1].endswith("manifest.json"):
            raise ValueError("Incomplete index")
        for item in items:
            file = Path(item[len(prefix) :])
            if file.is_absolute() or ".." in file.parts:
                raise ValueError("Invalid file")
            fetch(client, item, Path("public/sdb") / st / file)
        print("Restored", st, flush=True)


def data(client):
    for key in keys(client, "nad/r24/"):
        if re.fullmatch(r"nad/r24/st=[A-Z]{2}/data_\d+\.parquet", key):
            fetch(client, key, root / "points" / key[8:])
        elif key == "nad/r24/source.json":
            fetch(client, key, root / "TXT.zip.json")
    for key in keys(client, "tiger/2026/"):
        if re.fullmatch(r"tiger/2026/\d{5}\.parquet", key):
            fetch(client, key, root / "roads" / Path(key).name)
        elif re.fullmatch(r"tiger/2026/\d{5}\.json", key):
            fetch(client, key, root / (Path(key).stem + ".zip.json"))
    for key in keys(client, "grid/2026/"):
        if re.fullmatch(r"grid/2026/\d{5}\.parquet", key):
            fetch(client, key, root / "grid" / Path(key).name)
        elif re.fullmatch(r"grid/2026/\d{5}\.json", key):
            fetch(client, key, root / ("grid-" + Path(key).stem + ".zip.json"))
    for name in (
        "coverage.csv",
        "unassigned.csv",
        "la.parquet",
        "los_angeles.csv.json",
    ):
        fetch(client, "inputs/r24/" + name, root / name)
    if len(list((root / "points").glob("st=*/data_0.parquet"))) != 47:
        raise ValueError("Incomplete NAD r24")
    (root / "complete").touch()


if __name__ == "__main__":
    try:
        client = connect()
        if client is None:
            sys.exit(1)
        if "--data" in sys.argv:
            data(client)
        else:
            resume(client, sys.argv[1:])
    except Exception as error:
        sys.exit(type(error).__name__)
