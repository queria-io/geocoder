{{ config(materialized='ephemeral') }}

-- 台帳図の町丁目コードは区独自。ABR の街区代表点と台帳図の街区符号表示点が、
-- フロンテージ区切り点の凸包に対して同じ町字・街区を一意に指すときだけ対応付ける。
WITH hulls AS (
    SELECT town_code, source_block_number,
           ST_ConvexHull(ST_Collect(list(ST_Point(easting, northing)))) AS hull
    FROM {{ ref('stg_tokyo_nakano_frontage_point') }}
    GROUP BY town_code, source_block_number
), label_points AS (
    SELECT DISTINCT town_code, {{ kanji_numerals('town_name') }} AS name, block_number, easting, northing
    FROM {{ ref('stg_tokyo_nakano_street_block') }}
), town_names AS (
    SELECT DISTINCT town_code, name
    FROM label_points
), label_centers AS (
    SELECT name, block_number,
           ST_Centroid(ST_ConvexHull(ST_Collect(list(ST_Point(easting, northing))))) AS point
    FROM label_points
    GROUP BY name, block_number
), abr AS (
    SELECT r.local_government_code, r.street_address_id,
           {{ kanji_numerals("concat(t.larger_section_town, t.chome, t.small_administrative_unit)") }} AS name,
           try_cast(r.block_number AS INTEGER) AS block_number, r.block_id,
           try_cast(split_part(r.residence_number, '-', 1) AS INTEGER) AS residence_number,
           try_cast(nullif(split_part(r.residence_number, '-', 2), '') AS INTEGER) AS residence_suffix,
           r.residence_number IS NULL AS is_block, r.longitude, r.latitude
    FROM {{ ref('residential_address') }} r
    JOIN {{ ref('town') }} t USING (local_government_code, street_address_id)
    WHERE r.local_government_code = '131148' AND r.longitude IS NOT NULL AND r.latitude IS NOT NULL
), abr_blocks AS (
    SELECT street_address_id, name, block_number, block_id,
           ST_Transform(ST_Point(longitude, latitude), 'EPSG:6668', 'EPSG:6677', always_xy := true) AS point
    FROM abr
    WHERE is_block AND block_number IS NOT NULL
), distances AS (
    SELECT h.town_code, h.source_block_number, a.name, a.block_number,
           a.street_address_id, a.block_id, 'abr' AS source, ST_Distance(h.hull, a.point) AS distance_m
    FROM hulls h
    JOIN town_names n USING (town_code)
    JOIN abr_blocks a USING (name)
    UNION ALL
    SELECT h.town_code, h.source_block_number, s.name, s.block_number,
           NULL, NULL, 'sign', ST_Distance(h.hull, s.point)
    FROM hulls h
    JOIN town_names n USING (town_code)
    JOIN label_centers s USING (name)
), nearest AS (
    SELECT *, lead(distance_m) OVER candidates AS next_distance_m
    FROM distances
    WINDOW candidates AS (
        PARTITION BY town_code, source_block_number, source
        ORDER BY distance_m, name, block_number, street_address_id, block_id
    )
    -- 両資料とも最寄りが5m以内で、次点との差が3mを超える街区を使う
    QUALIFY row_number() OVER candidates = 1
        AND distance_m <= 5 AND (next_distance_m IS NULL OR next_distance_m - distance_m > 3)
), verified_blocks AS (
    SELECT a.town_code, a.source_block_number, a.name, a.block_number, a.street_address_id, a.block_id
    FROM nearest a
    JOIN nearest s USING (town_code, source_block_number, name, block_number)
    WHERE a.source = 'abr' AND s.source = 'sign' AND a.block_number = a.source_block_number
    QUALIFY count(*) OVER (PARTITION BY a.name, a.block_number) = 1
), locations AS (
    SELECT DISTINCT b.name, b.street_address_id, b.block_id, b.block_number,
           p.residence_number, p.residence_suffix, p.easting, p.northing, p.longitude, p.latitude
    FROM {{ ref('stg_tokyo_nakano_address_point') }} p
    JOIN verified_blocks b USING (town_code, source_block_number)
    ANTI JOIN abr a ON a.name = b.name AND a.block_number = b.block_number
        AND a.residence_number = p.residence_number
        AND a.residence_suffix IS NOT DISTINCT FROM p.residence_suffix AND NOT a.is_block
    WHERE p.residence_number IS NOT NULL AND p.longitude IS NOT NULL AND p.latitude IS NOT NULL
)
SELECT '131148' AS local_government_code, street_address_id, block_id,
       concat_ws('-', block_number, residence_number, residence_suffix) AS number,
       longitude, latitude
FROM locations
QUALIFY count(*) OVER (PARTITION BY name, block_number, residence_number, residence_suffix) = 1
UNION ALL
-- 台帳の入力が欠けたまま住居番号点を削除して公開しない。
SELECT '131148', NULL, NULL, error('Missing rows in the Nakano residential register'), NULL, NULL
WHERE NOT EXISTS (SELECT 1 FROM {{ ref('stg_tokyo_nakano_address_point') }})
    OR NOT EXISTS (SELECT 1 FROM {{ ref('stg_tokyo_nakano_frontage_point') }})
    OR NOT EXISTS (SELECT 1 FROM {{ ref('stg_tokyo_nakano_street_block') }})
