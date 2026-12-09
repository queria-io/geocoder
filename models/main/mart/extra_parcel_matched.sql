{{ config(materialized='ephemeral') }}

-- extra_parcel の出典 (地番図・推定位置) の地番を町字 ID と地番の番号に付け直し、同じ地番の ABR の点を並べたもの。
-- extra_parcel と municipal_map_misaligned が読む。規則は extra_parcel の頭に書いた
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
        {{ oaza_key('oaza') }} AS oaza,
        coalesce(CAST({{ chome_number("nullif(chome, '')") }} AS VARCHAR), '') AS chome_number,
        nullif(split_part(num, '-', 1), '') AS land_number_1,
        nullif(split_part(num, '-', 2), '') AS land_number_2,
        nullif(split_part(num, '-', 3), '') AS land_number_3,
        longitude,
        latitude
    -- 「12番3」「12番」は「12-3」「12」に読む
    FROM (
        SELECT *, {{ land_number_text('chiban') }} AS num
        FROM source
    )
    -- 番号だけの地番 (「12」「12-3」「12-3-4」) を使う。「-13」のように親番の欠けた地番や、文字の混じる地番は使わない。
    -- municipal_chibanzu は枝番が「イ」「ロ」で始まる地番 (「12-イ」「12-ロ1」) も使う (半角の「ｲ」「ﾛ」は全角にする)
    WHERE longitude IS NOT NULL AND (
        regexp_full_match(num, '[0-9]+(-[0-9]+){0,2}')
        OR source = 'municipal_chibanzu' AND regexp_full_match(num, '[0-9]+-[イロ][0-9]*')
    )
),
abr AS (
    SELECT local_government_code, street_address_id, land_number_1, land_number_2, land_number_3, longitude, latitude
    FROM {{ land_number_parts(ref('parcels')) }}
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
    JOIN {{ ref('town_by_name') }} t USING (city_code, oaza, chome_number)
    LEFT JOIN abr a
        ON a.local_government_code = t.local_government_code AND a.street_address_id = t.street_address_id AND a.land_number_1 = e.land_number_1
        AND a.land_number_2 IS NOT DISTINCT FROM e.land_number_2 AND a.land_number_3 IS NOT DISTINCT FROM e.land_number_3
)
SELECT * FROM matched
