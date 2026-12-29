{{ config(materialized='external',location='.cache/grid.parquet',format='parquet') }}
with sides as (
 select st,id,street,zip,a,b,parity,line,geoid,prefix,name_key from '.cache/grid/*.parquet'
 join {{ref('streets')}} using(street)
 join read_csv('.cache/states.csv',all_varchar=true) on left(geoid,2)=state_code
)
select 'G:'||st||':'||prefix||':'||name_key k,
 to_json({kind:'range',id:id,street:street,zip:zip,a:a::bigint,b:b::bigint,prefix:prefix,
 parity:parity,line:line::json,geoid:geoid})::varchar v from sides
union all
select 'L:'||zip k, to_json({names:list(distinct street order by street)})::varchar v
 from sides where regexp_full_match(zip,'[0-9]{5}') group by zip
