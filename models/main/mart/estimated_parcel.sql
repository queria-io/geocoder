{{ config(materialized='ephemeral') }}

-- 登記所備付地図の筆の推定位置 (estimated_parcels) を、町字 ID と地番の番号 3 つに付け直す。
-- 収録されているのは、任意座標系の地図の筆を建物と道路に合わせて置き、確信の持てた筆だけ。座標は筆の重心。
-- 町字は大字・町の名前 (頭の「大字」を外す) と丁目の番号で引く。名前で 1 つに決まらない町字 (小字ごとに地番を
-- 振った町字など) は使わない。地番「12-3」は「-」で番号に分ける
WITH estimated AS (
    SELECT
        city_code,
        regexp_replace({{ half_width('oaza') }}, '^大字', '') AS oaza,
        coalesce(CAST({{ chome_number('chome') }} AS VARCHAR), '') AS chome_number,
        nullif(split_part(num, '-', 1), '') AS prc_num1,
        nullif(split_part(num, '-', 2), '') AS prc_num2,
        nullif(split_part(num, '-', 3), '') AS prc_num3,
        lng,
        lat
    FROM (SELECT *, {{ half_width('chiban') }} AS num FROM {{ ref('stg_estimated_parcels_parcel') }})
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
    -- 小字ごとに地番を振った大字・町 (parcel_unique が false) は、地番が大字・町で 1 つに決まらないので使わない
    WHERE koaza IS NULL AND oaza_cho IS NOT NULL AND parcel_unique IS NOT FALSE
    GROUP BY ALL
    HAVING count(*) = 1
),
-- ABR に点のある地番。推定位置はその筆にも、その親番にも使わない (ABR の点を先にし、出典を混ぜない)
abr AS (
    SELECT lg_code, machiaza_id, prc_num1, prc_num2, prc_num3
    FROM {{ ref('parcel') }}
    WHERE lng IS NOT NULL
)
SELECT
    t.lg_code,
    t.machiaza_id,
    e.prc_num1,
    e.prc_num2,
    e.prc_num3,
    e.lng,
    e.lat,
    -- 同じ親番の枝番に ABR の点があるか。あれば親番の点は ABR から作る
    EXISTS (
        SELECT 1 FROM abr a
        WHERE a.lg_code = t.lg_code AND a.machiaza_id = t.machiaza_id AND a.prc_num1 = e.prc_num1
    ) AS abr_parent
FROM estimated e
JOIN town t USING (city_code, oaza, chome_number)
ANTI JOIN abr a
    ON a.lg_code = t.lg_code AND a.machiaza_id = t.machiaza_id AND a.prc_num1 = e.prc_num1
    AND a.prc_num2 IS NOT DISTINCT FROM e.prc_num2 AND a.prc_num3 IS NOT DISTINCT FROM e.prc_num3
