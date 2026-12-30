"""Copy the completed lookup into the private staging bucket."""

import json, sys
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from storage import connect, save
from download import root

if __name__ == "__main__":
    client = connect()
    if not client:
        sys.exit()
    name = sys.argv[1]
    if not (
        name in ("geo", "suggest")
        or (len(name) == 2 or len(name) == 3 and name.startswith("B"))
        and name.isalpha()
        and name.isupper()
    ):
        sys.exit("Invalid index name")
    area = Path("public/sdb") / name
    manifest = area / "data/manifest.json"
    version = json.loads(manifest.read_text())["revision"]
    prefix = "indexes/" + version + "/" + name + "/"

    def put(path):
        save(client, path, prefix + str(path.relative_to(area)))

    files = [p for p in area.rglob("*") if p.is_file() and p != manifest]
    try:
        with ThreadPoolExecutor(4) as pool:
            list(pool.map(put, files))
        put(manifest)
        info = root / "receipt" / (name + ".json")
        info.parent.mkdir(exist_ok=True)
        info.write_text(
            json.dumps(dict(objectPrefix=prefix, region=name, version=version))
        )
        save(client, info, "receipts/" + name + ".json")
    except Exception as exc:
        sys.exit(type(exc).__name__)
    print("Stored", len(files) + 1)
