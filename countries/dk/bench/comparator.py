"""Local comparator only. Use the same pilot sites and never feed output into a build."""

import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path


def compare(root):
    from addok.config import config

    config.load()
    from addok.batch import process_documents
    from addok.core import search
    from addok.db import DB

    assert (
        DB.connection_pool.connection_kwargs.get("path") == os.environ["REDIS_SOCKET"]
    )
    docs = Path(".cache/streets.ndjson").read_text().splitlines()
    for offset in range(0, len(docs), 200):
        process_documents(*docs[offset : offset + 200])
        if offset % 5000 == 0:
            print(offset, len(docs), flush=True)
    print("streets", len(docs), "keys", DB.dbsize(), flush=True)
    results = []
    national = os.getenv("NATIONAL") == "1"
    save = os.getenv("SAVE") == "1"
    lists = os.getenv("LISTS") == "1"
    geofa = os.getenv("GEOFA") == "1"
    if geofa and (lists or save or not national or os.getenv("UNITS")):
        raise ValueError("Use GEOFA only with NATIONAL=1")
    units = os.getenv("UNITS") == "1"
    if units and (lists or save or not national):
        raise ValueError("Use UNITS only with NATIONAL=1")
    if lists and (save or not national):
        raise ValueError("Use NATIONAL=1 and unset SAVE for the list comparison")
    panel = "lists-test" if lists else "save-check" if save else "dev"
    if units:
        panel = "units-paired"
    if geofa:
        panel = "geofa-test-paired"
    data = json.loads(Path(f".cache/{panel}.json").read_text())
    split = len(data)
    if lists:
        data.extend(json.loads(Path(".cache/save-bare.json").read_text()))
    if national and not save and not lists and not units and not geofa:
        chosen = {}
        data = [
            r
            for r in data
            if chosen.setdefault(r["local_government_code"], r["source_row"])
            == r["source_row"]
        ]
        Path(".cache/paired.json").write_text(json.dumps(data))
    for row in data:
        if (
            not national
            and not save
            and row["local_government_code"] not in ("0101", "0825")
        ):
            continue
        hits = []
        query = row["address"]
        if os.getenv("NUMBER_FIRST"):
            # Addok flags a numeric token only when it starts the input.
            query = re.sub(r"^([^,]+?)\s+(\d{1,3})(?=,|$)", r"\2 \1", query)
        for r in search(query, limit=5):
            hits.append(
                {
                    "street": r.name,
                    "house_number": r.housenumber,
                    "latitude": float(r.lat),
                    "longitude": float(r.lon),
                    "codes": {
                        "local_government_code": r.citycode,
                        "postal_code": r.postcode,
                    },
                    "match_level": "house_number" if r.housenumber else "street",
                    "coordinates_level": "address_point" if r.housenumber else "street",
                }
            )
        results.append(hits)
    if lists:
        Path(".cache/addok-save-bare.json").write_text(json.dumps(results[split:]))
        results = results[:split]
    dest = "addok-lists-test" if lists else "comparator"
    if units:
        dest = "addok-units-paired"
    if geofa:
        dest = "addok-geofa-test-paired"
    Path(f".cache/{dest}.json").write_text(json.dumps(results))


with tempfile.TemporaryDirectory() as d:
    root = Path(d)
    socket = root / "redis.sock"
    os.environ["REDIS_SOCKET"] = str(socket)
    exe = next(
        Path(sys.prefix).glob("lib/python*/site-packages/redislite/bin/redis-server")
    )
    server = subprocess.Popen(
        [exe, "--port", "0", "--unixsocket", socket, "--save", "", "--dir", d],
        stdout=subprocess.DEVNULL,
    )
    try:
        for _ in range(100):
            if socket.exists():
                break
            time.sleep(0.05)
        compare(root)
    finally:
        server.terminate()
        server.wait()
