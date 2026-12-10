{{ config(materialized='table') }}

-- 都道府県の名前と代表点
SELECT
    local_government_code,
    prefecture_code,
    prefecture,
    ST_X(geometry) AS longitude,
    ST_Y(geometry) AS latitude,
    prefecture_en
FROM {{ ref('stg_address_br_pref') }}
ORDER BY local_government_code
