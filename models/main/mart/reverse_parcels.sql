-- 座標から地番を引く (/v1/reverse の include=parcel) ための、市区町村の地番図の区画。
-- 範囲の計算は reverse_parcel_areas (説明もそちら) で並列に行い、ここでは 1km メッシュごとの行に分けて書くだけにする
-- (分けて書く表は並びを保つために 1 スレッドで書く)。書いたあとに reverse_parcel_areas を消す
{{ config(materialized='incremental', incremental_strategy='replace_partitions', post_hook=["DROP TABLE IF EXISTS " ~ ref('reverse_parcel_areas')]) }}

-- 1km メッシュ (3 次メッシュ) の番号。緯度は 30 秒、経度は 45 秒ごと
WITH cells AS (
    SELECT
        s.*,
        CAST(floor(ST_YMin(area) * 120) AS BIGINT) AS y0,
        CAST(floor(ST_YMax(area) * 120) AS BIGINT) AS y1,
        CAST(floor((ST_XMin(area) - 100) * 80) AS BIGINT) AS x0,
        CAST(floor((ST_XMax(area) - 100) * 80) AS BIGINT) AS x1
    FROM {{ ref('reverse_parcel_areas') }} s
)
SELECT
    c.local_government_code,
    (y // 80)::VARCHAR || lpad((x // 80)::VARCHAR, 2, '0') || ((y % 80) // 10)::VARCHAR || ((x % 80) // 10)::VARCHAR
        || (y % 10)::VARCHAR || (x % 10)::VARCHAR AS mesh_1km_code,
    c.oaza AS larger_section_town,
    nullif(c.chome, '') AS chome,
    nullif(c.koaza, '') AS small_administrative_unit,
    c.chiban AS land_number,
    c.city_code,
    c.file,
    c.fude_id,
    c.official_source_url,
    c.source_id,
    c.source_row,
    c.municipal_source_url,
    ST_AsGeoJSON(c.area) AS geometry
FROM cells c,
    range(c.y0, c.y1 + 1) AS ys(y),
    range(c.x0, c.x1 + 1) AS xs(x)
ORDER BY local_government_code, mesh_1km_code, source_id, source_row
