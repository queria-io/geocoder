import math
import json
import re
import sys
import unicodedata
import duckdb
from uf import UF


def normalize(name):
    folded = unicodedata.normalize("NFD", name.upper())
    return re.sub(
        "[^A-Z0-9]+", " ", "".join(c for c in folded if not unicodedata.combining(c))
    ).strip()


db = duckdb.connect(config={"memory_limit": "512MB", "threads": 1})
rows = db.execute("select * from '.cache/postal.parquet' order by postal_code")
with open(".cache/entries.jsonl", "w") as out:
    for cep, name, _, state, _, code, lat, lng, _, line, sha in rows.fetchall():
        uf = UF[state]
        if len(sys.argv) > 1 and uf not in sys.argv[1:]:
            continue
        key = normalize(name)
        value = json.dumps([cep, name, uf, code, lat, lng, line], ensure_ascii=False)
        keys = [
            "c:" + cep,
            "n:" + key,
            "n:" + key + " " + uf,
            f"g:{math.floor(lat * 2)}:{math.floor(lng * 2)}",
        ]
        keys.extend("p:" + key[:i] for i in range(3, len(key) + 1) if key[i - 1] != " ")
        for k in keys:
            print(json.dumps(dict(k=k, v=value)), file=out)
    # The points step has verified the nationwide release. Count distinct
    # codes before filtering states so partial builds also reject homonyms.
    municipalities = db.execute("""
      select distinct municipio,estado,code_muni
      from '.cache/ipea/municipio_logradouro_numero_cep.parquet'
    """).fetchall()
    if len({m[2] for m in municipalities}) != 5570:
        raise ValueError("Incomplete municipality directory")
    codes = {}
    for name, state, code in municipalities:
        codes.setdefault(normalize(name), set()).add((state, code))
    for name, matches in codes.items():
        if len(matches) != 1:
            continue
        state, _ = next(iter(matches))
        if len(sys.argv) == 1 or state in sys.argv[1:]:
            print(json.dumps(dict(k="u:" + name, v=state)), file=out)
    # For homonyms require a unique city and postal code pair nationally.
    db.execute("create temp table ambiguous(code bigint)")
    db.executemany(
        "insert into ambiguous values (?)",
        [
            (code,)
            for matches in codes.values()
            if len(matches) > 1
            for _, code in matches
        ],
    )
    postal = db.execute("""
      select distinct municipio,estado,code_muni,replace(cep,'-','')
      from '.cache/ipea/municipio_logradouro_numero_cep.parquet'
      semi join ambiguous on code_muni=code
    """).fetchall()
    pairs = {}
    for name, state, code, cep in postal:
        pairs.setdefault((normalize(name), cep), set()).add((state, code))
    for (name, cep), matches in pairs.items():
        if len(matches) == 1:
            state, _ = next(iter(matches))
            if len(sys.argv) == 1 or state in sys.argv[1:]:
                print(json.dumps(dict(k="u:" + name + ":" + cep, v=state)), file=out)
    if len(sys.argv) == 1 or "RS" in sys.argv:
        streets = db.execute("""select objectid,cdidecat,nmidepre,nmidelog,
         nrimpini,nrimpfin,nrparini,nrparfin,geometry[1]
         from '.cache/roads.parquet' where len(geometry)=1 and nmidelog<>'' order by objectid""")
        eligible = 0
        for oid, kind, pre, street, a, b, c, d, line in streets.fetchall():
            label = " ".join(filter(None, [kind, pre, street]))
            bands = set()
            for parity, lo, hi in [(1, a, b), (0, c, d)]:
                if lo and hi and lo > 0 and hi > 0 and lo % 2 == hi % 2 == parity:
                    bands.update(range(min(lo, hi) // 1000, max(lo, hi) // 1000 + 1))
            if not bands or len(line) < 2:
                continue
            eligible += 1
            points = [[round(x, 6), round(y, 6)] for x, y in line]
            value = json.dumps([oid, label, a, b, c, d, points], separators=(",", ":"))
            for band in sorted(bands):
                k = "r:" + normalize(label) + ":" + str(band)
                print(json.dumps(dict(k=k, v=value)), file=out)
        print("Eligible road segments", eligible)
db.execute("""copy (select k,v from read_json_auto('.cache/entries.jsonl',
 columns={k:'VARCHAR', v:'VARCHAR'}) order by k,v) to '.cache/entries.parquet' (format parquet)""")
