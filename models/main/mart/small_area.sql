{{ config(materialized='table') }}

-- 国勢調査の小地域の名前と代表点。/v1/codes が小地域の名前と点を返すのに使う。
-- key_code で絞って読むので、その順に並べる
SELECT
    CAST(key_code AS VARCHAR) AS key_code,
    prefecture_code AS pref_code,
    prefecture_code || city_code AS city_code,
    prefecture_name AS pref_name,
    city_name,
    area_name,
    x_code AS lng,
    y_code AS lat
FROM {{ ref('stg_e_stat_small_area') }}
-- 飛び地などで同じ key_code の境界が複数あるときは、面積の大きい 1 つの代表点を使う
QUALIFY row_number() OVER (PARTITION BY key_code ORDER BY area_m2 DESC) = 1
ORDER BY key_code
