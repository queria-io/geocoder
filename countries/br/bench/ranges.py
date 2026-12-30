"""Check whether successive numbered intervals meet in digitization order."""

import duckdb
from collections import Counter
from math import dist

db = duckdb.connect(config={"memory_limit": "1GB"})
print(
    db.execute("""select len(geometry),count(*),countif(nrimpini>nrimpfin),
 countif(nrparini>nrparfin),countif(nrimpini%2=0 and nrimpini>0),
 countif(nrparini%2=1),max(nrimpfin) from '.cache/roads.parquet' group by 1""").fetchall()
)
for side in ["imp", "par"]:
    rows = db.execute(f"""select cdlog,nr{side}ini,nr{side}fin,
      geometry[1][1],geometry[1][-1] from '.cache/roads.parquet'
      where len(geometry)=1 and nr{side}ini>0 order by 1,2,3""").fetchall()
    c = Counter()
    for (a, _, end, start1, end1), (b, start, _, start2, end2) in zip(rows, rows[1:]):
        if a == b and end + 2 == start:
            c[
                "forward"
                if dist(end1, start2) < 1e-6
                else "reverse"
                if dist(start1, end2) < 1e-6
                else "other"
            ] += 1
    print(side, c)
