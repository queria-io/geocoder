"""Diagnostic reranking of returned point ties only. No index writes."""
import sys
import duckdb
from aggregate import read, metres

truth, pred = map(read, sys.argv[1:3])
db = duckdb.connect(config={"memory_limit": "2GB", "threads": 2})
db.read_parquet(sys.argv[3]).create_view("addresses")
db.read_parquet(sys.argv[4]).create_view("localities")
ties = [(t, hits) for t, hits in zip(truth, pred, strict=True) if len(hits) > 1]
ids = [h["source_id"] for _, hits in ties for h in hits]
rows = db.execute("""
with target as (
 select address_id,road_id,suburb_locality loc,town_city town,territorial_authority area
 from addresses where address_id in (select unnest(?))
), r as (
 select road_id,count(*) rd from addresses where address_lifecycle='Current' group by all
), s as (
 select suburb_locality loc,territorial_authority area,count(*) sub
 from addresses where address_lifecycle='Current' group by all
), c as (
 select town_city town,territorial_authority area,count(*) tc
 from addresses where address_lifecycle='Current' group by all
)
select address_id,rd,sub,tc,max(l.population_estimate)
from target t join r using(road_id)
left join s using(loc,area) left join c using(town,area)
left join localities l on t.area=l.territorial_authority and t.loc=l.name
group by all
""", [ids]).fetchall()
features = {i: (0, *values) for i, *values in rows}
print("strategy n original100 revised100 gained lost originalFar revisedFar")
for j, method in enumerate(["base", "road", "suburb", "town", "population"]):
    for group in ["all", "South Taranaki District", "other"]:
        pairs = []
        for row, hits in ties:
            region = "South Taranaki District" if row["area"] == "South Taranaki District" else "other"
            if group not in ("all", region):
                continue
            top = max(hits, key=lambda h: features[h["source_id"]][j] or 0)
            pairs.append((metres(row, hits), metres(row, [top])))
        print(method, group, len(pairs), sum(a <= 100 for a, b in pairs),
              sum(b <= 100 for a, b in pairs), sum(a > 100 >= b for a, b in pairs),
              sum(a <= 100 < b for a, b in pairs), sum(a > 1000 for a, b in pairs),
              sum(b > 1000 for a, b in pairs))
