"""Development-only ablation of registration and unit tie breakers."""

from bare_prior import db

for order in [
    "n desc",
    "n desc,units=0 desc",
    "n desc,units>0 desc",
    "case when pattern in ('detached','terraced','farmhouse') then -n else n end desc",
    "case when pattern in ('detached','terraced','farmhouse') then cast(n=1 as int) else 0 end desc,n desc",
    "case when pattern in ('detached','terraced','farmhouse') then cast(units=0 as int) else 0 end desc,n desc",
]:
    print(
        order,
        db.sql(f"""with chosen as (
 select *,row_number()over(partition by id order by literal desc,n desc,src) as old_rank,
 row_number()over(partition by id order by literal desc,{order},src) as new_rank from points
 ), delta as (
 select panel,pattern,id,min(d)filter(old_rank=1) a,min(d)filter(new_rank=1) b from chosen group by all)
 select panel,pattern,count(*),sum(b<=100),sum(b>1000),sum(a>1000 and b<=100),sum(a<=100 and b>1000)
 from delta group by all order by 1,2""").fetchall(),
        flush=True,
    )
