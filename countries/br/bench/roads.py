"""Source-derived diagnostic. No housing records or independent labels."""

import duckdb
import json

db = duckdb.connect(config={"memory_limit": "512MB"})
with open(".cache/road.jsonl", "w") as f:
    for (
        oid,
        kind,
        pre,
        name,
        n,
        point,
    ) in db.execute("""select objectid,cdidecat,nmidepre,nmidelog,
       nrimpini,geometry[1][1] from '.cache/roads.parquet'
       where len(geometry)=1 and nrimpini>0 and nrimpini%2=1 and nrimpfin%2=1
       and nmidelog<>'' and cdidecat in ('R','AV') order by objectid""").fetchall():
        label = " ".join(filter(None, [kind, pre, name]))
        print(
            json.dumps(
                dict(
                    address=f"{label}, {n}, Porto Alegre - RS",
                    kind=kind,
                    state="RS",
                    code="4314902",
                    postal_code=None,
                    latitude=point[1],
                    longitude=point[0],
                    source="Eixos",
                )
            ),
            file=f,
        )
