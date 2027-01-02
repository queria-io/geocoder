create temp table candidates as
select replace(postcode, ' ', '') as pc,
       'G:' || floor(latitude * 100)::int || ':' || floor(longitude * 100)::int as cell,
       latitude, longitude, district, pqi, member, record
from eligible;

-- Rank narrow keys before joining the source columns.
copy (
    with prefixes as (
        select left(pc, n) as prefix, pc
        from candidates, range(2, 8) as lengths(n)
        where n <= length(pc)
        qualify row_number() over (partition by prefix order by pc) <= 20
    )
    select 'P:' || pc as k, * exclude(cell) from candidates
    union all
    select cell as k, * exclude(cell) from candidates
    union all
    select 'A:' || prefix as k, candidates.* exclude(cell)
    from prefixes join candidates using(pc)
) to '.cache/entries.parquet' (format parquet, compression zstd);
