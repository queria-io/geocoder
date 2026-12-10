{{ config(materialized='table') }}

-- 市区町村 (政令市の区を含む) の名前と代表点。住所の頭から市区町村を切り出すのに使う。
-- 全国で 2,000 行ほどなので、まるごと読む。人口は、市区町村名の無い住所で候補が複数あるときの並び順に使う
WITH population AS (
    SELECT area_code AS area, max(value) AS population
    FROM {{ ref('stg_e_stat_census_small_area_age') }}
    WHERE area_level = 'municipality' AND item_code = '0010'
    GROUP BY area
)
SELECT
    local_government_code,
    prefecture_code,
    prefecture,
    {{ half_width('county') }} AS county,
    {{ half_width('city') }} AS city,
    {{ half_width('ward') }} AS ward,
    ST_X(geometry) AS longitude,
    ST_Y(geometry) AS latitude,
    CAST(p.population AS BIGINT) AS population,
    prefecture_en,
    county_en,
    city_en,
    ward_en
FROM {{ ref('stg_address_br_city') }}
LEFT JOIN population p ON p.area = left(local_government_code, 5)
ORDER BY local_government_code
