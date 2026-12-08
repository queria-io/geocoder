{{ config(materialized='ephemeral') }}

-- アドレス・ベース・レジストリ (ABR) の外から取る地番の点。出典ごとに町字 ID と地番の番号 3 つに付け直す。
-- - municipal_chiban: 市区町村が公開した地番図 (municipal_chiban)。筆の重心
-- - municipal_chibanzu: 任意座標系の登記所備付地図の筆と町字・地番で 1 対 1 に対応した市区町村の地番図の区画
--   (municipal_chibanzu の parcel_match)。区画の重心。町字と地番は登記所備付地図のもの。地番は「12-3」の形に加えて、
--   枝番が「イ」「ロ」で始まるもの (「12-イ」「12-ロ1」) も使う
-- - estimated_parcels: 任意座標系の登記所備付地図の筆を建物と道路に合わせて置いた推定位置 (estimated_parcels)。確信の持てた筆の重心。
-- 同じ筆に複数の出典があれば municipal_chiban、municipal_chibanzu、estimated_parcels の順に 1 つの出典を使う
-- どれも ABR に点のある筆とその親番には使わない (ABR の点を先にし、出典を混ぜない)
-- 町字は大字・町と小字をつないだ名前と丁目の番号で引く。名前は頭の「大字」と途中の「字」を外して比べる
-- (地番図の「松川町水原字花折」と町字の大字「松川町水原」・小字「字花折」をそろえる)。
-- 名前で 1 つに決まらない町字と、地番が町字の中で 1 つに決まらない町字は使わない。地番「12-3」は「-」で番号に分ける
WITH source AS (
    SELECT 'estimated_parcels' AS source, city_code, oaza, chome, chiban, longitude, latitude
    FROM {{ ref('stg_estimated_parcels_parcel') }}
    UNION ALL
    -- 地番図の町字は「大杉5丁目」のように丁目までを 1 つに書く
    SELECT
        'municipal_chiban',
        left(全国地方公共団体コード, 5),
        regexp_replace(町字, '[0-9０-９一二三四五六七八九十]+丁目$', ''),
        regexp_extract(町字, '[0-9０-９一二三四五六七八九十]+丁目$'),
        地番,
        ST_X(ST_Centroid(ST_GeomFromText(形状))),
        ST_Y(ST_Centroid(ST_GeomFromText(形状)))
    FROM {{ ref('stg_municipal_chiban_chiban') }}
    UNION ALL
    SELECT
        'municipal_chibanzu',
        city_code,
        concat(oaza, koaza),
        chome,
        chiban,
        ST_X(ST_Centroid(geometry)),
        ST_Y(ST_Centroid(geometry))
    FROM {{ ref('stg_municipal_chibanzu_parcel_match') }}
),
numbered AS (
    SELECT
        source,
        city_code,
        replace(regexp_replace({{ half_width('oaza') }}, '^大字', ''), '字', '') AS oaza,
        coalesce(CAST({{ chome_number("nullif(chome, '')") }} AS VARCHAR), '') AS chome_number,
        nullif(split_part(num, '-', 1), '') AS land_number_1,
        nullif(split_part(num, '-', 2), '') AS land_number_2,
        nullif(split_part(num, '-', 3), '') AS land_number_3,
        longitude,
        latitude
    -- 「12番3」「12番」は「12-3」「12」に読む
    FROM (
        SELECT *, regexp_replace(replace(translate({{ half_width('chiban') }}, 'ｲﾛ', 'イロ'), '番', '-'), '-$', '') AS num
        FROM source
    )
    -- 番号だけの地番 (「12」「12-3」「12-3-4」) を使う。「-13」のように親番の欠けた地番や、文字の混じる地番は使わない。
    -- municipal_chibanzu は枝番が「イ」「ロ」で始まる地番 (「12-イ」「12-ロ1」) も使う (半角の「ｲ」「ﾛ」は全角にする)
    WHERE longitude IS NOT NULL AND (
        regexp_full_match(num, '[0-9]+(-[0-9]+){0,2}')
        OR source = 'municipal_chibanzu' AND regexp_full_match(num, '[0-9]+-[イロ][0-9]*')
    )
),
town AS (
    SELECT
        left(local_government_code, 5) AS city_code,
        replace(regexp_replace(larger_section_town || coalesce(small_administrative_unit, ''), '^大字', ''), '字', '') AS oaza,
        coalesce(chome_number, '') AS chome_number,
        any_value(local_government_code) AS local_government_code,
        any_value(street_address_id) AS street_address_id
    FROM {{ ref('town') }}
    -- 地番が町字の中で 1 つに決まらない町字 (parcel_unique が false) は使わない
    WHERE larger_section_town IS NOT NULL AND parcel_unique IS NOT FALSE
    GROUP BY ALL
    HAVING count(*) = 1
),
abr AS (
    SELECT local_government_code, street_address_id, land_number_1, land_number_2, land_number_3, longitude, latitude
    FROM {{ land_number_parts(ref('parcel')) }}
    WHERE longitude IS NOT NULL
),
matched AS (
    SELECT
        e.source,
        t.local_government_code,
        t.street_address_id,
        e.land_number_1,
        e.land_number_2,
        e.land_number_3,
        e.longitude,
        e.latitude,
        a.longitude AS abr_lng,
        a.latitude AS abr_lat,
        -- 同じ親番の枝番に ABR の点があるか。あれば推定位置の親番の点は作らない
        EXISTS (
            SELECT 1 FROM abr p
            WHERE p.local_government_code = t.local_government_code AND p.street_address_id = t.street_address_id AND p.land_number_1 = e.land_number_1
        ) AS abr_parent
    FROM numbered e
    JOIN town t USING (city_code, oaza, chome_number)
    LEFT JOIN abr a
        ON a.local_government_code = t.local_government_code AND a.street_address_id = t.street_address_id AND a.land_number_1 = e.land_number_1
        AND a.land_number_2 IS NOT DISTINCT FROM e.land_number_2 AND a.land_number_3 IS NOT DISTINCT FROM e.land_number_3
),
-- 地番図の座標系の取り違えを防ぐ。ABR にも点のある筆で、地番図の重心と ABR の点の距離 (m) の中央値が
-- 30m を超える市区町村の地番図 (municipal_chiban・municipal_chibanzu) は使わない
misaligned AS (
    SELECT source, local_government_code
    FROM matched
    WHERE source IN ('municipal_chiban', 'municipal_chibanzu') AND abr_lng IS NOT NULL
    GROUP BY source, local_government_code
    HAVING median(
        111320 * sqrt(power(latitude - abr_lat, 2) + power((longitude - abr_lng) * cos(radians(latitude)), 2))
    ) > 30
)
SELECT source, local_government_code, street_address_id, land_number_1, land_number_2, land_number_3, longitude, latitude, abr_parent
FROM (
    SELECT *, CASE source WHEN 'municipal_chiban' THEN 1 WHEN 'municipal_chibanzu' THEN 2 ELSE 3 END AS source_order
    FROM matched
) m
WHERE abr_lng IS NULL
    AND NOT EXISTS (
        SELECT 1 FROM misaligned x WHERE x.source = m.source AND x.local_government_code = m.local_government_code
    )
-- 同じ筆に複数の出典があれば、municipal_chiban、municipal_chibanzu、estimated_parcels の順で最初の出典の行だけを使う
QUALIFY source_order = min(source_order) OVER (
    PARTITION BY local_government_code, street_address_id, land_number_1, land_number_2, land_number_3
)
