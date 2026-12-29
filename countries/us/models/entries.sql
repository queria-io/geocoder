{{ config(materialized='external',location='.cache/entries.parquet',format='parquet') }}
{% if env_var('REGION') == 'US' %}
select * from {{ ref('areas') }}
{% else %}
select * from {{ ref('addresses') }}
{% endif %}
