"""Compare logical entries across builds without relying on Parquet row order."""
import sys
import duckdb

db = duckdb.connect(config={"memory_limit":"3GB", "threads":2, "temp_directory":".cache/tmp"})


def inventory(path):
    return db.execute("""
        select left(k,2), count(*), sum(hash(k,v)), bit_xor(hash(k,v))
        from read_parquet(?) group by 1 order by 1
    """, [path]).fetchall()


a,b = sys.argv[1:]
left,right = inventory(a),inventory(b)
print("Row counts and matching unordered hash summaries by key prefix")
for x,y in zip(left,right,strict=True):
    print(x[0], x[1], x == y)
if left != right:
    raise ValueError("Index inputs differ")
# Compare full street rows including duplicate multiplicity in both directions.
for old,new in [(a,b),(b,a)]:
    delta = db.execute("""
        select count(*) from (
            select k,v from read_parquet(?) where left(k,2) in ('s:','t:')
            except all
            select k,v from read_parquet(?) where left(k,2) in ('s:','t:')
        )
    """,[old,new]).fetchone()[0]
    if delta:
        raise ValueError(f"Street and prefix rows differ by {delta}")
print("Street and street prefix multiset comparison passed")
