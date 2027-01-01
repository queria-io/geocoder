{{ config(materialized='external',location='.cache/lexicon.parquet',format='parquet') }}
{% if env_var('DIRECTIONAL_LEXICON','') == '1' and (env_var('REGION','') != 'LX' or env_var('HOLDOUT','') != 'directional' or env_var('ROADS_ONLY','') != '1') %}
{{ exceptions.raise_compiler_error('Directional vocabulary requires an isolated road lexicon') }}
{% endif %}
-- Limit each vocabulary to observed postal codes, including cross-state ZIPs.
with sources as (
{% set parcels = env_var('WI_EDGES','') == '1' and env_var('HOLDOUT','') == 'sites' %}
{% if parcels %}
 select distinct v->>'zip' as zip,v->>'street' as street from '.cache/entries.parquet'
 where starts_with(k,'P:')
{% else %}
 {% if env_var('ROADS_ONLY','') != '1' %}
 select distinct zip,street from read_parquet('.cache/points/st=*/*.parquet',hive_partitioning=true)
 where coalesce(upper(lifecycle),'') not in ('RETIRED','INACTIVE','DELETED')
 union all select distinct zip,street from '.cache/la.parquet'
 union all
 {% endif %}
 select distinct zip,street from '.cache/roads/*.parquet'
{% endif %}
), names as (
 select distinct zip,{{clean("street")}} as label from sources
 where regexp_full_match(zip,'[0-9]{5}') and street is not null
)
select 'L:'||zip k,to_json({ {% if env_var('DIRECTIONAL_LEXICON','') == '1' %}directional:true,{% endif %} {{ 'parcelNames' if parcels else 'names' }}:list(label order by label)})::varchar v
from names where label!='' group by zip
