{{ config(materialized='external',location='.cache/entries.parquet',format='parquet') }}
{% if env_var('REGION') == 'US' %}
select * from {{ ref('areas') }}
{% elif env_var('COMPACT_ROWS','') == '1' %}
-- Keep the SDB schema (k, v) and remove repeated JSON field names only
-- in the final projection. Slot order is versioned in src/payload.ts.
select k, case
 when starts_with(k,'P:') then to_json(list_prepend('"P1"'::json, json_extract(v, [
   '$.id','$.house','$.street','$.zip','$.city','$.postal','$.urb','$.county',
   '$.lat','$.lng','$.provider','$.placement','$.areaCity','$.pointLevel','$.pointSource'
 ])))::varchar
 when starts_with(k,'R:') then to_json(list_prepend('"R1"'::json, json_extract(v, [
   '$.id','$.street','$.zip','$.a','$.b','$.parity','$.line','$.geoid','$.bounds','$.roofs'
 ])))::varchar
 else v end as v
from {{ ref('addresses') }}
{% else %}
select * from {{ ref('addresses') }}
{% endif %}
