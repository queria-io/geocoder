"""Private building controls, Ville de Repentigny and MAMH, CC BY 4.0."""

import hashlib
import json
import os
import re
import sqlite3
import sys
import unicodedata
from collections import Counter
from pathlib import Path
from urllib.request import urlopen

import duckdb
from shapely.geometry import shape

URL = (
    "https://www.donneesquebec.ca/recherche/dataset/c14d1ead-6b64-4088-ba19-37376724f7cd/"
    "resource/5246c19b-9972-4e7c-aa30-bd2231026bc3/download/batiments.geojson"
)
DIGEST = "ce468a1e22eac83cae5d313af2494a5faf86a17d159dd5520cd40e199d9791fc"


def key(s):
    return " ".join(
        re.findall(
            "[a-z0-9]+",
            unicodedata.normalize("NFD", s.lower()).encode("ascii", "ignore").decode(),
        )
    )


def housing(root):
    # Use only the dwelling count and address. No geometry from the roll.
    db = duckdb.connect(
        config={
            "threads": 1,
            "memory_limit": "1GB",
            "extension_directory": os.environ.get("EXT_DIR", str(root / "ext")),
        }
    )
    db.execute("load spatial")

    def codes(tag):
        uri = f"/vsizip/{root}/qc.zip/Role2026_geopackage/Domaines de valeurs/CODE_{tag}_ADRESSE.dbf"
        return dict(
            db.execute("select code, descriptio from st_read(?)", [uri]).fetchall()
        )

    types, links, directions = map(codes, ("GENERIQUE", "LIEN", "ORIENTATION"))
    with sqlite3.connect((root / "qc.gpkg").as_uri() + "?mode=ro", uri=True) as sql:
        units = dict(
            sql.execute("""select id_provinc, cast(rl0311a as integer)
           from b05v_unite_evaln_2026 where code_mun='60013'""")
        )
        rows = sql.execute("""select id_provinc, rl0101a, rl0101e, rl0101f, rl0101g, rl0101h
           from b05v_adr_unite_evaln_2026 where code_mun='60013' and rl0101b is null
           and rl0101c is null and rl0101g is not null""")
        labels = {}
        for oid, num, typ, link, name, end in rows:
            if (
                not num
                or typ not in types
                or (link and link not in links)
                or (end and end not in directions)
            ):
                continue
            label = key(
                " ".join(
                    filter(
                        None,
                        [
                            str(int(num)),
                            types[typ],
                            links.get(link),
                            name,
                            directions.get(end),
                        ],
                    )
                )
            )
            labels[label] = oid if label not in labels else None
        unique = Counter(labels.values())
        return {
            k: (v, units[v])
            for k, v in labels.items()
            if v and unique[v] == 1 and (units.get(v) or 0) > 0
        }


def prepare(root):
    path = root / "rpt.geojson"
    if path.exists():
        raw = path.read_bytes()
    else:
        with urlopen(URL, timeout=120) as response:
            raw = response.read()
    if hashlib.sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Review the new municipal edition")
    if not path.exists():
        path.write_bytes(raw)
    rows = json.loads(raw)["features"]
    labels = housing(root)

    def address(f):
        return (f["properties"]["ADRESSE"] or "").strip()

    counts = Counter(key(address(f)) for f in rows)
    include = []
    for i, f in enumerate(rows):
        text = address(f)
        k = key(text)
        if (
            counts[k] != 1
            or k not in labels
            or f["properties"]["USAGE"] != "Résidentiel et commercial"
        ):
            continue
        poly = shape(f["geometry"])
        if not poly.is_valid or poly.is_empty or poly.geom_type != "Polygon":
            continue
        p = poly.representative_point()
        if not (-74 < p.x < -73 and 45 < p.y < 46):
            raise ValueError("Unexpected projection")
        oid, units = labels[k]
        include.append(
            {
                "id": i,
                "roll": oid,
                "region": "QC",
                "city": "Repentigny",
                "source": "Repentigny",
                "address": text + ", Repentigny, QC",
                "lat": p.y,
                "lng": p.x,
                "kind": "multi" if units > 1 else "single",
            }
        )
    if not include:
        raise ValueError(f"Empty join, roll labels {len(labels)}")

    def rank(value):
        return hashlib.sha256(("rpt1|" + str(value)).encode()).hexdigest()

    include.sort(key=lambda r: rank(r["roll"]))
    for test in (False, True):
        selected = [
            r
            for r in include
            if (int(rank(key(r["address"]).split(" ", 1)[1]), 16) % 5 == 0) == test
        ]
        name = "rptTest" if test else "rptDev"
        out = Path(".cache", name + ".jsonl")
        with out.open("w") as f:
            for r in selected:
                print(json.dumps(r, sort_keys=True), file=f)
        print(
            name,
            len(selected),
            Counter(r["kind"] for r in selected),
            hashlib.sha256(out.read_bytes()).hexdigest(),
        )


if __name__ == "__main__":
    prepare(Path(sys.argv[1]).resolve())
