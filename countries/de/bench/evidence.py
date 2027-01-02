import json
from pathlib import Path

import duckdb

d = duckdb.connect(
    config={
        "memory_limit": "3GB",
        "threads": 2,
        "temp_directory": ".cache/evidence-tmp",
    }
)
d.execute(
    """copy (with dup as (select k from '.cache/entries.parquet' where starts_with(k,'h:') group by k having count(*)>1) select k, v::json->>0 st,v::json->>1 oid,v::json->>2 city,v::json->>3 z,v::json->>6 street,v::json->>7 n,v::json->>8 q from '.cache/entries.parquet' semi join dup using(k)) to '.cache/collisions.parquet' (format parquet)"""
)
print(
    d.sql(
        """select count(*),countif(z>0 and z<c),countif(s>1),countif(city>1) from (select k,count(*) c,count(z) z,count(distinct street) s,count(distinct city) city from '.cache/collisions.parquet' group by k)"""
    ).fetchall()
)

d.execute(Path("models/entries.sql").read_text().split("create macro cell")[0])
pairs = d.sql("""select distinct a.st,a.oid,a.city,a.z,a.street,a.n from '.cache/collisions.parquet' a
join '.cache/collisions.parquet' b using(k)
where a.street<>b.street and a.st=b.st and (a.z=b.z or a.z is null or b.z is null)
and split_part(a.k,':',2)=norm(a.city) order by all""").fetchall()
cases = [["tie", st + ":" + oid, c, z, s, n] for st, oid, c, z, s, n in pairs]
for state in ["BE", "BB", "SN", "HH"]:
    rows = d.sql(f"""with points as (select oid,municipality city,plz,street,house||coalesce(suffix,'') n,
    case when ends_with(lower(street),'platz') then 'Pl'
        when regexp_matches(street,'^(Dr|Prof|St|Bgm)\\.[ -]') then split_part(street,'.',1) end kind
    from '.cache/{state}.parquet' where municipality is not null and plz is not null and quality in ('A','B','G','P'))
    select * from points where kind is not null
    qualify row_number() over(partition by kind order by md5('evidence01'||oid),oid)<=100 order by kind,oid""").fetchall()
    for oid, c, z, s, n, kind in rows:
        full = {
            "Dr": "Doktor",
            "St": "Sankt",
            "Prof": "Professor",
            "Bgm": "Bürgermeister",
        }
        variant = s[:-5] + "pl." if kind == "Pl" else full[kind] + s[len(kind) + 1 :]
        cases.append([kind, state + ":" + oid, c, z, variant, n])
print("controls", len(cases))
Path(".cache/evidence.json").write_text(json.dumps(cases))
