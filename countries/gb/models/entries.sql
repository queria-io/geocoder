create temp table candidates as
select replace(postcode, ' ', '') as pc,
       'G:' || floor(latitude * 100)::int || ':' || floor(longitude * 100)::int as cell,
       to_json(struct_pack(
         postcode := pc, latitude := latitude, longitude := longitude,
         district := district, pqi := pqi, version := release, sha256 := archive_sha256,
         member := member, record := record
       ))::varchar as v
from units
where pqi in (10, 20) and latitude is not null and longitude is not null;

copy (
    select 'P:' || pc as k, v from candidates
    union all
    select cell as k, v from candidates
    union all
    select 'A:' || prefix as k, v from (
        select left(pc, n) as prefix, pc, v
        from candidates, range(2, 8) as lengths(n)
        where n <= length(pc)
    ) qualify row_number() over (partition by prefix order by pc) <= 20
) to '.cache/entries.parquet' (format parquet, compression zstd);
