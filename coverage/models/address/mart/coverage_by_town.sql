{{ config(materialized='table') }}

-- 町字ごとの、登記所備付地図の筆の数を parcel_coverages の区分ごとに数えたもの。地図で町字 (小地域) と市区町村を塗るために使う。
-- 町字に結び付かない筆 (reason が town_unmatched) は street_address_id が NULL の行に市区町村ごとにまとめる。
-- small_area_code は町字と最も重なる小地域 (japan_address_code の town_small_areas の town_share が最大のもの)
WITH small_area AS (
    SELECT local_government_code, street_address_id, small_area_code
    FROM {{ ref('stg_japan_address_code_town_small_area') }}
    QUALIFY row_number() OVER (
        PARTITION BY local_government_code, street_address_id ORDER BY town_share DESC, small_area_code
    ) = 1
)
SELECT
    c.local_government_code,
    c.street_address_id,
    s.small_area_code,
    count(*) AS parcel_count,
    count(*) FILTER (WHERE coverage = 'land_number' AND point_source = 'address_br') AS address_br_count,
    count(*) FILTER (WHERE coverage = 'land_number' AND point_source IN ('municipal_chiban', 'municipal_chibanzu')) AS municipal_count,
    count(*) FILTER (WHERE coverage = 'land_number' AND point_source = 'estimated_parcels') AS estimated_count,
    count(*) FILTER (WHERE coverage = 'parent_land_number') AS parent_count,
    count(*) FILTER (WHERE coverage = 'street_address') AS street_address_count,
    count(*) FILTER (WHERE reason = 'local_coordinates') AS local_coordinates_count,
    count(*) FILTER (WHERE reason = 'no_registry_point') AS no_registry_point_count,
    count(*) FILTER (WHERE reason = 'town_unmatched') AS town_unmatched_count
FROM {{ ref('parcel_coverages') }} c
LEFT JOIN small_area s USING (local_government_code, street_address_id)
GROUP BY ALL
ORDER BY c.local_government_code, c.street_address_id
