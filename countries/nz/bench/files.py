"""Verify the content of both SDBs independently of revision folder names."""

import hashlib
from pathlib import Path

for index in ["sdb", "places"]:
    root = Path("public") / index
    for name in ["data.sst", "index.zst"]:
        (file,) = root.glob("*/sstable/entries/lookup/" + name)
        with file.open("rb") as stream:
            print(index, name, hashlib.file_digest(stream, "sha256").hexdigest())
