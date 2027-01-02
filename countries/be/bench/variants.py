"""Private spelling probes. Use full words in registry rows to define labels."""

import hashlib, json, os, re
from pathlib import Path
import duckdb


def shorten(street, lang):
    words = {
        "fr": {
            "avenue": "Av.",
            "boulevard": "Bd",
            "place": "Pl.",
            "route": "Rte",
            "square": "Sq.",
            "zone industrielle": "Z.I.",
            "chaussée": "Chée",
            "impasse": "Imp.",
        },
        "nl": {"straat": "str.", "laan": "ln", "plein": "pl.", "steenweg": "stwg."},
        "de": {"straße": "str.", "strasse": "str.", "allee": "all.", "platz": "pl."},
    }[lang]
    for word, abbr in words.items():
        if lang == "fr" and street.lower().startswith(word + " "):
            return abbr + street[len(word) :]
        if lang != "fr" and street.lower().endswith(word) and len(street) > len(word):
            return street[: -len(word)] + abbr
    return None


def typo(name):
    # Transpose adjacent distinct letters away from the ends.
    if len(name) < 6:
        return None
    for i in range(1, len(name) - 2):
        a, b = name[i : i + 2]
        if a.isalpha() and b.isalpha() and a.lower() != b.lower():
            return name[:i] + b + a + name[i + 2 :]
    return None


db = duckdb.connect(config={"memory_limit": "3GB", "threads": 2})
db.read_parquet(
    [str(Path(os.environ["BE_DATA"]) / (r + ".parquet")) for r in ["bru", "wal", "vlg"]]
).create_view("raw")
db.execute("""
create temp table sample as
select region_code region, municipality_id municipality, street_id,postcode,house_number house,
 streetname_fr sf,streetname_nl sn,streetname_de sd,
 municipality_name_fr cf,municipality_name_nl cn,municipality_name_de cd,
 latitude,longitude,md5('be-variants-v1/'||region_code||'/'||street_id) cluster
from raw
where status='current' and latitude between 49 and 52 and longitude between 2 and 7
and street_id is not null and postcode is not null and regexp_full_match(house_number,'[1-9][0-9]{0,2}')
qualify row_number() over(partition by region_code,street_id order by box_number is not null,address_id)=1
""")
for split in ["dev", "check"]:
    rows = []
    counts = {}
    for (raw,) in db.execute(
        "select to_json(s) from sample s where (left(cluster,1)<'4')=? order by cluster",
        [split == "check"],
    ).fetchall():
        r = json.loads(raw)
        for lang in ["fr", "nl", "de"]:
            key = (r["region"], lang)
            if counts.get(key, 0) >= 400:
                continue
            name = r["s" + lang[0]]
            place = r["c" + lang[0]]
            if not name or not place:
                continue
            short = shorten(name, lang)
            if not short:
                continue
            counts[key] = counts.get(key, 0) + 1
            for kind, street, code, city in [
                ("full", name, r["postcode"], place),
                ("short", short, r["postcode"], place),
                ("short_no_postcode", short, "", place),
                ("transposed", name, r["postcode"], typo(place)),
                ("combined", short, r["postcode"], typo(place)),
            ]:
                if city:
                    rows.append(
                        dict(
                            r,
                            kind=kind + "_" + lang,
                            address=street
                            + " "
                            + r["house"]
                            + ", "
                            + (code + " " + city).lstrip(),
                            locality=city,
                            source="BeSt",
                        )
                    )
    payload = json.dumps(rows, ensure_ascii=False).encode()
    Path(".cache/variants-" + split + ".json").write_bytes(payload)
    print(split, counts, len(rows), hashlib.sha256(payload).hexdigest())
