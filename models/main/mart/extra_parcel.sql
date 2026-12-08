{{ config(materialized='ephemeral') }}

-- アドレス・ベース・レジストリ (ABR) の外から取る地番の点。出典ごとに町字 ID と地番の番号 3 つに付け直す。
-- - chiban_map: 市区町村が公開した地番図 (municipal_chiban)。筆の重心
-- - estimated: 任意座標系の登記所備付地図の筆を建物と道路に合わせて置いた推定位置 (estimated_parcels)。確信の持てた筆の重心。
--   地番図に同じ筆があれば地番図を使う
-- どちらも ABR に点のある筆とその親番には使わない (ABR の点を先にし、出典を混ぜない)
-- 町字は大字・町と小字をつないだ名前と丁目の番号で引く。名前は頭の「大字」と途中の「字」を外して比べる
-- (地番図の「松川町水原字花折」と町字の大字「松川町水原」・小字「字花折」をそろえる)。
-- 名前で 1 つに決まらない町字と、地番が町字の中で 1 つに決まらない町字は使わない。地番「12-3」は「-」で番号に分ける
WITH source AS (
    SELECT 'estimated' AS source, city_code, oaza, chome, chiban, lng, lat
    FROM {{ ref('stg_estimated_parcels_parcel') }}
    UNION ALL
    -- 地番図の町字は「大杉5丁目」のように丁目までを 1 つに書く
    SELECT
        'chiban_map',
        left(全国地方公共団体コード, 5),
        regexp_replace(町字, '[0-9０-９一二三四五六七八九十]+丁目$', ''),
        regexp_extract(町字, '[0-9０-９一二三四五六七八九十]+丁目$'),
        地番,
        ST_X(ST_Centroid(ST_GeomFromText(形状))),
        ST_Y(ST_Centroid(ST_GeomFromText(形状)))
    FROM {{ ref('stg_municipal_chiban_chiban') }}
),
numbered AS (
    SELECT
        source,
        city_code,
        replace(regexp_replace({{ half_width('oaza') }}, '^大字', ''), '字', '') AS oaza,
        coalesce(CAST({{ chome_number("nullif(chome, '')") }} AS VARCHAR), '') AS chome_number,
        nullif(split_part(num, '-', 1), '') AS prc_num1,
        nullif(split_part(num, '-', 2), '') AS prc_num2,
        nullif(split_part(num, '-', 3), '') AS prc_num3,
        lng,
        lat
    -- 「12番3」「12番」は「12-3」「12」に読む
    FROM (SELECT *, regexp_replace(replace({{ half_width('chiban') }}, '番', '-'), '-$', '') AS num FROM source)
    -- 番号だけの地番 (「12」「12-3」「12-3-4」) を使う。「-13」のように親番の欠けた地番や、文字の混じる地番は使わない
    WHERE regexp_full_match(num, '[0-9]+(-[0-9]+){0,2}') AND lng IS NOT NULL
),
town AS (
    SELECT
        left(lg_code, 5) AS city_code,
        replace(regexp_replace(oaza_cho || coalesce(koaza, ''), '^大字', ''), '字', '') AS oaza,
        coalesce(chome_number, '') AS chome_number,
        any_value(lg_code) AS lg_code,
        any_value(machiaza_id) AS machiaza_id
    FROM {{ ref('town') }}
    -- 地番が町字の中で 1 つに決まらない町字 (parcel_unique が false) は使わない
    WHERE oaza_cho IS NOT NULL AND parcel_unique IS NOT FALSE
    GROUP BY ALL
    HAVING count(*) = 1
),
abr AS (
    SELECT lg_code, machiaza_id, prc_num1, prc_num2, prc_num3, lng, lat
    FROM {{ ref('parcel') }}
    WHERE lng IS NOT NULL
),
matched AS (
    SELECT
        e.source,
        t.lg_code,
        t.machiaza_id,
        e.prc_num1,
        e.prc_num2,
        e.prc_num3,
        e.lng,
        e.lat,
        a.lng AS abr_lng,
        a.lat AS abr_lat,
        -- 同じ親番の枝番に ABR の点があるか。あれば推定位置の親番の点は作らない
        EXISTS (
            SELECT 1 FROM abr p
            WHERE p.lg_code = t.lg_code AND p.machiaza_id = t.machiaza_id AND p.prc_num1 = e.prc_num1
        ) AS abr_parent
    FROM numbered e
    JOIN town t USING (city_code, oaza, chome_number)
    LEFT JOIN abr a
        ON a.lg_code = t.lg_code AND a.machiaza_id = t.machiaza_id AND a.prc_num1 = e.prc_num1
        AND a.prc_num2 IS NOT DISTINCT FROM e.prc_num2 AND a.prc_num3 IS NOT DISTINCT FROM e.prc_num3
),
-- 地番図の座標系の取り違えを防ぐ。ABR にも点のある筆で、地番図の重心と ABR の点の距離 (m) の中央値が
-- 30m を超える市区町村の地番図は使わない
misaligned AS (
    SELECT lg_code
    FROM matched
    WHERE source = 'chiban_map' AND abr_lng IS NOT NULL
    GROUP BY lg_code
    HAVING median(
        111320 * sqrt(power(lat - abr_lat, 2) + power((lng - abr_lng) * cos(radians(lat)), 2))
    ) > 30
)
SELECT source, lg_code, machiaza_id, prc_num1, prc_num2, prc_num3, lng, lat, abr_parent
FROM matched
WHERE abr_lng IS NULL
    AND (source = 'chiban_map' AND lg_code NOT IN (SELECT lg_code FROM misaligned)
        OR source = 'estimated' AND NOT EXISTS (
            SELECT 1 FROM matched c
            WHERE c.source = 'chiban_map' AND c.lg_code NOT IN (SELECT lg_code FROM misaligned)
                AND c.lg_code = matched.lg_code AND c.machiaza_id = matched.machiaza_id
                AND c.prc_num1 = matched.prc_num1 AND c.prc_num2 IS NOT DISTINCT FROM matched.prc_num2
                AND c.prc_num3 IS NOT DISTINCT FROM matched.prc_num3
        ))
