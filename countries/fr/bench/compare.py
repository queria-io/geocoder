"""Compare a single department locally with a disposable Redis socket."""

import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import duckdb

dep = sys.argv[1]
assert dep in {p.stem for p in Path(".cache/points").glob("*.parquet")}
rows = json.loads(
    Path(sys.argv[2] if len(sys.argv) > 2 else ".cache/dev.json").read_text()
)
panel = [x for x in rows if x["dep"] == dep][: int(os.getenv("PANEL_SIZE", "500"))]
assert panel
db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
# DVF keeps the former Guadeloupe codes for the two island collectivities.
# Include their current BAN files in the same search market whenever available.
files = [f".cache/points/{dep}.parquet"]
if dep == "971":
    for code in ("977", "978"):
        extra = Path(f".cache/points/{code}.parquet")
        if extra.exists():
            files.append(str(extra))
    if len(files) != 3 and any(x["city"] in {"97123", "97127"} for x in panel):
        raise ValueError("Incomplete Saint-Martin or Saint-Barthélemy coverage")
docs = db.execute(
    """
select code_insee,nom_commune,nom_voie,code_postal,avg(latitude),avg(longitude),
list([concat_ws(' ',numero,rep),latitude::varchar,longitude::varchar] order by source_row)
from read_parquet(?, union_by_name=true) where nom_voie is not null
group by all order by 1,2,3,4""",
    [files],
)
with tempfile.TemporaryDirectory() as tmp:
    socket = tmp + "/redis.sock"
    os.environ.update(
        REDIS_SOCKET=socket,
        ADDOK_LOG_DIR=tmp,
        ADDOK_BATCH_WORKERS="2",
        ADDOK_CONFIG_MODULE=tmp + "/config.py",
    )
    Path(tmp + "/config.py").write_text(
        'from addok.config.default import PROCESSORS_PYPATHS\nPROCESSORS_PYPATHS=PROCESSORS_PYPATHS+["addok_fr.phonemicize"]\n'
    )
    redis = subprocess.Popen(
        [
            "redis-server",
            "--port",
            "0",
            "--unixsocket",
            socket,
            "--save",
            "",
            "--dir",
            tmp,
        ],
        stdout=subprocess.DEVNULL,
    )
    try:
        for i in range(100):
            if Path(socket).exists():
                break
            time.sleep(0.05)
        with open(tmp + "/ban.ndjson", "w") as f:
            for code, city, name, postcode, lat, lon, pts in docs.fetchall():
                ns = {n: {"lat": float(a), "lon": float(b)} for n, a, b in pts if n}
                print(
                    json.dumps(
                        {
                            "type": "street",
                            "citycode": code,
                            "city": city,
                            "name": name,
                            "postcode": postcode,
                            "lat": lat,
                            "lon": lon,
                            "housenumbers": ns,
                            "importance": 0.5,
                        }
                    ),
                    file=f,
                )
        for args in [["batch", tmp + "/ban.ndjson"], ["ngrams"]]:
            subprocess.run(["addok", *args], check=True)
        from addok.config import config

        config.load()
        from addok.core import search

        for row in panel:
            row["answers"] = [
                {
                    "latitude": float(x.lat),
                    "longitude": float(x.lon),
                    "codes": {"commune": x.citycode},
                    "coordinates_level": "address"
                    if x.type == "housenumber"
                    else "street",
                    "match_level": "address" if x.type == "housenumber" else "street",
                }
                for x in search(row["address"], limit=5)
            ]
        Path(os.getenv("OUTPUT", ".cache/addok-" + dep + ".json")).write_text(
            json.dumps(panel)
        )
    finally:
        redis.terminate()
        redis.wait()
