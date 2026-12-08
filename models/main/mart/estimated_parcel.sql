{{ config(materialized='ephemeral') }}

-- 登記所備付地図の筆の推定位置 (estimated_parcels) を、町字 ID と地番の番号 3 つに付け直す。
-- 収録されているのは、任意座標系の地図の筆を建物と道路に合わせて置き、確信の持てた筆だけ。座標は筆の重心。
-- 町字は大字・町の名前 (頭の「大字」を外す) と丁目の番号で引く。名前で 1 つに決まらない町字 (小字ごとに地番を
-- 振った町字など) は使わない。地番「12-3」は「-」で番号に分ける
WITH estimated AS (
    SELECT
        city_code,
        regexp_replace(oaza, '^大字', '') AS oaza,
        coalesce(
            CAST(TRY_CAST(regexp_extract(translate(chome, '０１２３４５６７８９', '0123456789'), '^([0-9]+)', 1) AS INTEGER) AS VARCHAR),
            ''
        ) AS chome_number,
        nullif(split_part(chiban, '-', 1), '') AS prc_num1,
        nullif(split_part(chiban, '-', 2), '') AS prc_num2,
        nullif(split_part(chiban, '-', 3), '') AS prc_num3,
        lng,
        lat
    FROM {{ ref('stg_estimated_parcels_parcel') }}
    WHERE chiban IS NOT NULL
),
town AS (
    SELECT
        left(lg_code, 5) AS city_code,
        regexp_replace(oaza_cho, '^大字', '') AS oaza,
        coalesce(chome_number, '') AS chome_number,
        any_value(lg_code) AS lg_code,
        any_value(machiaza_id) AS machiaza_id
    FROM {{ ref('town') }}
    WHERE koaza IS NULL AND oaza_cho IS NOT NULL
    GROUP BY ALL
    HAVING count(*) = 1
)
SELECT t.lg_code, t.machiaza_id, e.prc_num1, e.prc_num2, e.prc_num3, e.lng, e.lat
FROM estimated e
JOIN town t USING (city_code, oaza, chome_number)
