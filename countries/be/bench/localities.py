"""Test alternate locality labels on known BeSt sites, with disjoint streets."""

import hashlib, json, os
from pathlib import Path
import duckdb

root = Path(os.environ["BE_DATA"])
db = duckdb.connect(config={"threads": 2, "memory_limit": "4GB"})
db.execute("set preserve_insertion_order=false")
db.read_parquet(str(root / "postal-BE-*.parquet")).create_view("postal")
db.read_parquet([str(root / f"{code}.parquet") for code in ["wal", "vlg"]]).create_view(
    "registry"
)
db.execute("""
create macro fold(s) as regexp_replace(replace(lower(strip_accents(s)),'ß','ss'),'[^a-z0-9]','','g');
create temp table candidates as
with labels as (
 select region_code, city_no,street_no,postal_id,
 unnest(case when region_code='BE-VLG' then string_split(postal_nl,'/')
 else [citypart_fr,citypart_de] end) locality,
 city_nl,city_fr,city_de,postal_fr,postal_nl
 from postal
), sample as (
 select region_code,city_no,street_no,postal_id,locality,
 md5('be-labels-v1/'||region_code||'/'||street_no) cluster
 from labels where fold(locality)!='' and not list_contains(
 [fold(city_nl),fold(city_fr),fold(city_de),fold(postal_fr),fold(postal_nl)],fold(locality))
 qualify row_number() over(partition by region_code,street_no order by md5(locality),postal_id,city_no)=1
)
select a.region_code region, a.municipality_id municipality, a.street_id,
 coalesce(a.streetname_de,a.streetname_fr,a.streetname_nl) street,
 a.house_number house, a.postcode, s.locality, a.latitude,a.longitude,s.cluster,
 left(s.cluster,1)<'4' reserved_split
 from registry a join sample s on a.region_code=s.region_code and a.street_id=s.street_no
 and a.municipality_id=s.city_no and a.postcode=s.postal_id
 where a.status='current' and a.latitude between 49 and 52 and a.longitude between 2 and 7
 and regexp_full_match(a.house_number,'[1-9][0-9]*') and street is not null
 qualify row_number() over(partition by s.cluster order by a.box_number is not null,md5(a.address_id))=1
""")
for split in ["dev", "check"]:
    rows = []
    for (s,) in db.execute(
        """select to_json(c) from candidates c where reserved_split=?
        qualify row_number() over(partition by region order by cluster)<=1500 order by cluster""",
        [split == "check"],
    ).fetchall():
        r = json.loads(s)
        label = "postal_name" if r["region"] == "BE-VLG" else "city_part"
        base = r["street"] + " " + r["house"] + ", "
        for suffix, place in [("", r["postcode"] + " "), ("_no_postcode", "")]:
            rows.append(
                dict(
                    r,
                    kind=label + suffix,
                    source="BeSt",
                    address=base + place + r["locality"],
                )
            )
    payload = json.dumps(rows, ensure_ascii=False).encode()
    Path(f".cache/localities-{split}.json").write_bytes(payload)
    print(split, len(rows), hashlib.sha256(payload).hexdigest())
