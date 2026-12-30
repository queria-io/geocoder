{{ config(materialized='external',location='.cache/bands.parquet',format='parquet') }}
-- Cover both endpoints, including descending sides. Keep the same evidence.
with sides as (
  select k,
  {% if env_var('BAND_AREAS','') == '1' %}
  case when ctx.id is null then v else
    json_merge_patch(v,to_json({locality:{state:'{{ env_var("REGION") }}',place:ctx.place_name,codes:{place_geoid:ctx.place_code}}}))::varchar end as payload,
  {% else %}
  v as payload,
  {% endif %}
  cast(json_extract(v,'$.a') as bigint) a,cast(json_extract(v,'$.b') as bigint) b
  from {{ ref('addresses') }}
  {% if env_var('BAND_AREAS','') == '1' %}
  left join read_csv('.cache/road_areas.csv', delim=',', quote='"', escape='"', all_varchar=true,header=true) ctx on ctx.id=json_extract_string(v,'$.id')
  {% endif %}
  where starts_with(k,'R:')
)
select 'B:' || band || ':' || substr(k,3) k, payload v
from sides, unnest(generate_series(least(a,b) // 500, greatest(a,b) // 500)) as buckets(band)
