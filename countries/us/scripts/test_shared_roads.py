"""Exercise both projections of one cached county without network access."""

import os
import shutil
import tempfile
from pathlib import Path
from unittest.mock import patch

import duckdb
import roads
from features import build


def compare(code):
    cwd = Path.cwd()
    with tempfile.TemporaryDirectory() as work:
        try:
            os.chdir(work)
            cache = Path(".cache")
            cache.mkdir()
            for suffix in (".zip", ".zip.json"):
                shutil.copy2(cwd / cache / (code + suffix), cache)
            objects = {}

            def capture(client, path, key):
                objects[key] = path.stat().st_size

            with (
                duckdb.connect(config={"memory_limit": "512MB"}) as db,
                patch.dict(os.environ, KEEP_ADDRFEAT="1"),
                patch.object(roads, "save", capture),
            ):
                path = roads.fetch(code)
                side = roads.road(code, db, path)
                roads.upload(code, path, True, side)
                assert not path.exists()
                assert len(objects) == 4
                assert build("streets", code).exists()
                for name in ("roads", "features/streets"):
                    original = str(cwd / cache / name / (code + ".parquet"))
                    copy = str(cache / name / (code + ".parquet"))
                    diff = db.execute(
                        """with a as (select * from read_parquet(?)), b as (select * from read_parquet(?))
                      select count(*) from ((select * from a except all select * from b)
                      union all (select * from b except all select * from a))""",
                        [original, copy],
                    ).fetchone()[0]
                    if diff:
                        raise ValueError("Projection mismatch")
        finally:
            os.chdir(cwd)


if __name__ == "__main__":
    for code in ["15005", "48301", "11001"]:
        compare(code)
