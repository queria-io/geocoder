{{ config(materialized='incremental', incremental_strategy='replace_partitions') }}

-- 国勢調査の小地域の名前と代表点。/v1/codes が小地域の名前と点を返すのに使う。
-- small_area_code で絞って読むので、その順に並べる
SELECT
    CAST(small_area_code AS VARCHAR) AS small_area_code,
    prefecture_code AS prefecture_code,
    prefecture_code || city_code AS city_code,
    prefecture,
    city,
    area_name AS name,
    centroid_longitude AS longitude,
    centroid_latitude AS latitude
FROM {{ ref('stg_e_stat_small_area') }}
-- 飛び地などで同じ small_area_code の境界が複数あるときは、面積の大きい 1 つの代表点を使う
QUALIFY row_number() OVER (PARTITION BY small_area_code ORDER BY area_m2 DESC) = 1
ORDER BY small_area_code
