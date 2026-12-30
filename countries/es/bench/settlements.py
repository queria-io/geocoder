"""Diagnose masked development errors with source-only labels after prediction."""

import json
import sys
from collections import Counter
from pathlib import Path

import duckdb
from score import distance


def compare(suffix):
    refs, rows = [
        json.loads(Path(f".cache/gaps{s}.json").read_text()) for s in ("", "-" + suffix)
    ]
    pairs = []
    stats = Counter()
    for a, b in zip(refs, rows, strict=True):
        assert a["id"] == b["id"]
        hits = b["results"]
        if not hits or distance(a, hits[0]) <= 1000:
            continue
        stats["over1000"] += 1
        stats["multiple"] += len(hits) > 1
        stats["top5_within100"] += any(distance(a, h) <= 100 for h in hits)
        pairs.append((a["id"].split("/")[0], hits[0]["source"]["id_porpk"]))
    if not pairs:
        return stats
    db = duckdb.connect(config={"threads": 2, "memory_limit": "3GB"})
    db.execute("create temp table pairs(target varchar,sample varchar)")
    db.executemany("insert into pairs values (?,?)", pairs)
    (ready,) = Path(".cache").glob("*/READY")
    db.sql(f"create view p as from '{ready.parent}/*/*.parquet'")
    db.sql("""create temp table matched as select id_porpk,ine_mun,nombre_via,tipo_vial,cod_postal,
      id_pob,numero,extension,latitude,longitude from p where id_porpk in
      (select target from pairs union select sample from pairs)""")
    db.sql("""create temp table cases as select a.*, b.id_pob sample_pob,
      b.numero sample_number, b.nombre_via is not distinct from a.nombre_via
      and b.tipo_vial is not distinct from a.tipo_vial and b.ine_mun=a.ine_mun same_street
      from pairs join matched a on target=a.id_porpk join matched b on sample=b.id_porpk""")
    assert db.sql("from cases").count("*").fetchall()[0][0] == len(pairs)
    for same, ta, sa, n, m in db.sql(
        "select same_street,id_pob,sample_pob,numero,sample_number from cases"
    ).fetchall():
        stats["other_street"] += not same
        stats[
            "settlement_unknown"
            if not ta or not sa
            else "same_settlement"
            if ta == sa
            else "different_settlement"
        ] += 1
        if m and m.isdecimal():
            gap = abs(int(n) - int(m))
            stats[
                "gap_0"
                if not gap
                else "gap_1"
                if gap == 1
                else "gap_2"
                if gap == 2
                else "gap_larger"
            ] += 1
        else:
            stats["no_sample_number"] += 1
    groups = {}
    for (
        key,
        y,
        x,
        lat,
        lon,
        a,
        b,
        n,
        m,
        ext,
    ) in db.sql("""select c.id_porpk,c.latitude,c.longitude,p.latitude,p.longitude,c.id_pob,p.id_pob,c.numero,p.numero,p.extension
      from cases c join p on c.ine_mun=p.ine_mun and c.nombre_via=p.nombre_via
      and c.tipo_vial is not distinct from p.tipo_vial and c.cod_postal=p.cod_postal
      where p.tipo='Portal' and c.id_porpk<>p.id_porpk
      and coalesce(try_cast(p.numero||coalesce(p.extension,'') as double),-1)<>c.numero::double""").fetchall():
        d = distance(
            {"latitude": y, "longitude": x}, {"latitude": lat, "longitude": lon}
        )
        flags = groups.setdefault(key, set())
        if a and b and a != b:
            flags.add("multiple_settlements")
        if d <= 100:
            flags.add("any_within100")
        if a and a == b:
            flags.add("same_settlement_available")
        if m and m.isdecimal() and not ext:
            gap = abs(int(n) - int(m))
            if gap == 1:
                flags.add("consecutive")
            if gap == 1 and d <= 100:
                flags.add("consecutive_within100")
            if gap == 2:
                flags.add("same_parity_adjacent")
            if gap == 2 and d <= 100:
                flags.add("same_parity_within100")
    for flags in groups.values():
        stats.update(flags)
    return stats


if __name__ == "__main__":
    print(json.dumps(compare(sys.argv[1]), sort_keys=True, indent=2))
