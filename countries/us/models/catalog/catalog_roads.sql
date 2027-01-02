{{ config(enabled=target.name == 'catalog', materialized='external', location='.cache/roads.parquet', format='parquet') }}
-- Preserve the original digit strings, side, vertex order and repeated edges.
select county_code as geoid, edge_id::varchar || side as id, street_name as street,
       postal_code as zip, start_number as a, end_number as b, parity,
       json_extract(st_asgeojson(geometry), '$.coordinates')::varchar as line
from us_census.tiger.address_ranges
where county_code like '12%'
