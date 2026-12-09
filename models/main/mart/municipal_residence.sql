{{ config(materialized='ephemeral') }}

-- 台帳側で確認した町字・街区符号を、フロンテージの凸包に最も近い ABR の街区で確認する。
WITH municipal AS MATERIALIZED (
    SELECT DISTINCT local_government_code, source_dataset, source_block_id,
           {{ kanji_numerals('town_name') }} AS name,
           candidate_town_names, try_cast(block_number AS INTEGER) AS block_number,
           frontage_hull_wkt, frontage_hull_crs,
           try_cast(residence_number AS INTEGER) AS residence_number,
           try_cast(residence_branch_number AS INTEGER) AS residence_suffix,
           longitude, latitude, source_url, license, license_url
    FROM {{ ref('stg_municipal_residential_address') }}
    WHERE regexp_full_match(block_number, '[0-9]+')
      AND regexp_full_match(residence_number, '[0-9]+')
      AND (residence_branch_number IS NULL OR (
          regexp_full_match(residence_branch_number, '[0-9]+')
          AND try_cast(residence_branch_number AS INTEGER) IS NOT NULL
      ))
      AND longitude BETWEEN -180 AND 180 AND latitude BETWEEN -90 AND 90
      AND source_url <> '' AND license <> ''
), source_blocks AS (
    SELECT DISTINCT local_government_code, source_dataset, source_block_id, name, block_number,
           candidate_town_names, frontage_hull_wkt, frontage_hull_crs
    FROM municipal
), hulls AS (
    SELECT local_government_code, source_dataset, source_block_id, name, block_number,
           ST_GeomFromText(frontage_hull_wkt) AS hull, frontage_hull_crs,
           list_distinct(list_transform(candidate_town_names, n -> {{ kanji_numerals('n') }})) AS abr_names
    FROM source_blocks
    QUALIFY count(*) OVER (PARTITION BY local_government_code, source_dataset, source_block_id) = 1
), abr AS MATERIALIZED (
    SELECT r.local_government_code, r.street_address_id,
           {{ kanji_numerals("concat(t.larger_section_town, t.chome, t.small_administrative_unit)") }} AS name,
           try_cast(r.block_number AS INTEGER) AS block_number, r.block_id,
           try_cast(split_part(r.residence_number, '-', 1) AS INTEGER) AS residence_number,
           try_cast(nullif(split_part(r.residence_number, '-', 2), '') AS INTEGER) AS residence_suffix,
           r.residence_number IS NULL AS is_block, r.longitude, r.latitude
    FROM {{ ref('residential_addresses') }} r
    JOIN {{ ref('towns') }} t USING (local_government_code, street_address_id)
    SEMI JOIN municipal c USING (local_government_code)
    WHERE r.longitude IS NOT NULL AND r.latitude IS NOT NULL
), distances AS (
    SELECT h.local_government_code, h.source_dataset, h.source_block_id, h.name, h.block_number,
           a.name AS abr_name, a.block_number AS abr_block_number, a.street_address_id, a.block_id,
           ST_Distance(h.hull, ST_Transform(ST_Point(a.longitude, a.latitude),
                       'EPSG:6668', h.frontage_hull_crs, always_xy := true)) AS distance_m
    FROM hulls h
    CROSS JOIN UNNEST(h.abr_names) AS n(abr_name)
    JOIN abr a ON a.local_government_code = h.local_government_code
        AND a.name = n.abr_name AND a.is_block AND a.block_number IS NOT NULL
), nearest AS (
    SELECT *, lead(distance_m) OVER candidates AS next_distance_m
    FROM distances
    WINDOW candidates AS (
        PARTITION BY local_government_code, source_dataset, source_block_id
        ORDER BY distance_m, abr_name, abr_block_number, street_address_id, block_id
    )
    -- 最寄りの ABR の街区が 5m 以内で、次点との差が 3m を超える場合だけ採用する。
    QUALIFY row_number() OVER candidates = 1
        AND distance_m <= 5 AND (next_distance_m IS NULL OR next_distance_m - distance_m > 3)
), verified_blocks AS (
    SELECT local_government_code, source_dataset, source_block_id, name, block_number,
           street_address_id, block_id
    FROM nearest
    WHERE name = abr_name AND block_number = abr_block_number
    QUALIFY count(*) OVER (PARTITION BY local_government_code, name, block_number) = 1
), locations AS (
    SELECT DISTINCT b.local_government_code, b.name, b.street_address_id, b.block_id, b.block_number,
           p.residence_number, p.residence_suffix, p.longitude, p.latitude,
           p.source_url, p.license, p.license_url
    FROM municipal p
    JOIN verified_blocks b USING (local_government_code, source_dataset, source_block_id)
    ANTI JOIN abr a ON a.local_government_code = b.local_government_code
        AND a.name = b.name AND a.block_number = b.block_number AND NOT a.is_block
        AND a.residence_number = p.residence_number
        AND a.residence_suffix IS NOT DISTINCT FROM p.residence_suffix
    WHERE p.residence_number IS NOT NULL
)
SELECT local_government_code, street_address_id, block_id,
       concat_ws('-', block_number, residence_number, residence_suffix) AS number,
       longitude, latitude, source_url, license, license_url
FROM locations
QUALIFY count(*) OVER (
    PARTITION BY local_government_code, name, block_number, residence_number, residence_suffix
) = 1
UNION ALL
-- 空の入力を正常な月次の更新として公開しない。
SELECT NULL, NULL, NULL, error('Missing municipal residential address rows'), NULL, NULL, NULL, NULL, NULL
WHERE NOT EXISTS (SELECT 1 FROM municipal)
