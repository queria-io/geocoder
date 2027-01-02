{{ config(enabled=target.name == 'catalog', materialized='external', location='.cache/points.parquet', format='parquet') }}
select source_id as id, house_number as house, street_name as street,
       county_name as county, municipality as city, postal_city as postal,
       urbanization as urb, postal_code as zip, latitude as lat, longitude as lng,
       placement, provider, lifecycle, null::varchar as parcel_county
from us_transportation.nad.points
where state_code = 'FL'
union all
select source_id, house_number, street_name, county_name, situs_city,
       null::varchar, null::varchar, postal_code, latitude, longitude,
       placement, provider, null::varchar, county_code
from floridarevenue.pto.parcel_points
where county_code like '12%'
