"""Diagnose one-sided compact parcel misses using only aggregate comparator flags."""

import json
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path

import duckdb
from exclusive import load
from extent import build


def report(assessments, stage, sample, before, comparator, after):
    inputs = load(sample + ".jsonl")
    labels = build(Path(assessments), {t["id"]: t for t in inputs})
    if len(labels) != len(inputs):
        raise ValueError("Duplicate parcel")
    vocab = json.loads(Path("src/forms.json").read_text())

    def norm(value):
        text = unicodedata.normalize("NFD", (value or "").lower())
        text = "".join(c for c in text if not unicodedata.combining(c))
        return " ".join(vocab.get(t, t) for t in re.findall("[a-z0-9]+", text))

    cases = []
    changes = Counter()
    for t, a, b, c in zip(
        inputs,
        load(before + ".rows"),
        load(comparator + ".rows"),
        load(after + ".rows"),
        strict=True,
    ):
        if any(r[k] != t[k] for k in ("region", "source", "kind") for r in (a, b, c)):
            raise ValueError("Unexpected input order")
        if a["answered"] and c["answered"] and a["city"] != c["city"]:
            changes["label_gain" if c["city"] else "label_loss"] += 1
        if (
            labels[t["id"]] not in ("25", "50", "100")
            or a["answered"]
            or not b["answered"]
            or b["error"] > 100
        ):
            continue
        number, street = t["address"].split(",")[0].split(" ", 1)
        cases.append(
            (len(cases), number, norm(street), norm(t["city"]), t["lat"], t["lng"])
        )
        changes["selected"] += 1
        if c["answered"]:
            changes["recovered"] += 1
            changes["within100"] += int(c["error"] <= 100)
            changes[c["method"]] += 1
    db = duckdb.connect(config={"memory_limit": "1GB", "threads": 2})
    db.read_parquet(str(Path(stage) / "nar/MB.parquet")).create_view("civic")
    db.execute("create view pts as " + Path("models/nar.sql").read_text())
    db.execute(
        "create table misses(i int, num varchar, label varchar, town varchar, y double, x double)"
    )
    if cases:
        db.executemany("insert into misses values (?,?,?,?,?,?)", cases)
    # Use a spherical 100 m radius. The bounding box covers all of Manitoba.
    # The reference is used only here, never as a candidate-selection feature.
    records = db.sql("""
        with candidates as (
          select i,label,town,street,csdname,city,id,
            sin(radians(y-latitude)/2)^2 +
            cos(radians(y))*cos(radians(latitude))*sin(radians(x-longitude)/2)^2 as h
          from misses join pts on street_no=num
          and abs(y-latitude)<0.001 and abs(x-longitude)<0.002
        )
        select i,label,town,street,csdname,city from candidates
        where h<=sin(100.0/12742000)^2
        qualify row_number() over(partition by i order by h,id)=1
    """).fetchall()
    db.read_parquet(str(Path(stage) / "nrn/MB.parquet")).create_view("roads")
    db.create_function("normalize_label", norm, ["VARCHAR"], "VARCHAR")
    db.execute("""
        create temp table names as
        select s, normalize_label(s) as key from (
          select distinct unnest([street,city,csdname]) s from pts
          union select unnest([l_stname_c,r_stname_c,l_placenam,r_placenam]) from roads
        ) where s is not null
    """)
    ranges = db.sql("""
        with sides as (
          select unnest([l_stname_c,r_stname_c]) street,
                 unnest([l_placenam,r_placenam]) city,
                 unnest([l_hnumf,r_hnumf]) a, unnest([l_hnuml,r_hnuml]) b
          from roads
        )
        select i, bool_or(a>0 and b>0),
               bool_or(a>0 and b>0 and try_cast(num as bigint)
                       between least(a,b) and greatest(a,b))
        from sides join names s on s.s=street join names c on c.s=city
        join misses on label=s.key and town=c.key group by i
    """).fetchall()
    road = {i: "in_range" if inside else "outside" if valid else "unaddressed"
            for i,valid,inside in ranges}
    points = db.sql("""
        select i, min(abs(try_cast(num as bigint)-try_cast(street_no as bigint))),
          min(sin(radians(y-latitude)/2)^2 +
              cos(radians(y))*cos(radians(latitude))*sin(radians(x-longitude)/2)^2)
        from pts join names s on s.s=street
        left join names c on c.s=city left join names d on d.s=csdname
        join misses on label=s.key and (town=c.key or town=d.key)
        group by i
    """).fetchall()
    import math
    same = {i: "exact" if gap==0 else "near_100m" if h<=math.sin(100/12742000)**2
            else "far" for i,gap,h in points}
    nearby = {i for i,*_ in records}
    audit = Counter()
    for i,*_ in cases:
        group = "nearby_number" if i in nearby else "no_nearby_number"
        audit[group+"/"+road.get(i,"no_road")+"/"+same.get(i,"no_points")] += 1
    categories = Counter()
    differences = Counter()
    for _, street, town, source, csd, mail in records:
        locality = "same" if town in (norm(csd), norm(mail)) else "different"
        label = "same" if street == norm(source) else "different"
        if locality == "same" and label == "different":
            target = norm(source)
            if re.match(r"^(government|govt|gov t) ", street):
                kind = "government_road"
            elif re.fullmatch(r"[0-9]+ (pth|pr|hwy|rd)", street):
                kind = "numbered_road"
            elif street.replace(" ", "") == target.replace(" ", ""):
                kind = "spacing"
            elif re.sub(r" (n|s|e|w|ne|nw|se|sw)$", "", target) == street:
                kind = "direction_missing"
            else:
                kind = "other"
            differences[kind] += 1
        categories[f"locality_{locality}/street_{label}"] += 1
    categories["no_nearby_number"] = len(cases) - len(records)
    return {
        "transitions": changes,
        "road_and_street_points": audit,
        "nearest_register": categories,
        "same_locality_street_differences": differences,
    }


if __name__ == "__main__":
    print(json.dumps(report(*sys.argv[1:]), indent=2))
