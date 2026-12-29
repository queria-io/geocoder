"""A regional ablation of the exact index. Keep evaluation out of the build."""

import os
import subprocess
from pathlib import Path

import duckdb

db = duckdb.connect(config={"threads": 2, "memory_limit": "2GB"})
db.execute("""copy (select k,v from read_parquet('.cache/entries/48.parquet')
    where k like 's/%' and left(sha256('remove/'||(v::json->>'c')),1) >= '4')
    to '.cache/withheld.parquet' (format parquet)""")
# Only queries with postal codes. Drop the entire commune directory too.
db.execute("""copy (select * from read_json_auto('.cache/dev.json')
    where dep='48' and left(sha256('remove/'||city),1)<'4')
    to '.cache/removed.json' (format json,array)""")
db.close()
env = {**os.environ, "WITHHELD": "1", "STRICT": "1"}
subprocess.run(["node_modules/.bin/sdb", "build"], env=env, check=True)
for tag in ["complete", "missing"]:
    env["WITHHELD"] = "1" if tag == "missing" else ""
    with Path(".cache/" + tag + ".json").open("w") as output:
        subprocess.run(
            [
                "node_modules/.bin/tsx",
                "bench/score.ts",
                ".cache/removed.json",
                "run",
                "500",
            ],
            env=env,
            stdout=output,
            check=True,
        )
