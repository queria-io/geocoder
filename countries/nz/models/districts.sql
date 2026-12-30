create temp table resolved(name varchar, territorial_authority varchar, id bigint);
create temp table districts as
with expanded as (
 select id,name,additional_name,
        trim(unnest(string_split(territorial_authority,','))) territorial_authority
 from read_parquet(getvariable('localities'))
)
select *, count(*) over(partition by name,territorial_authority) copies
from expanded where territorial_authority <> '' and name <> '';
