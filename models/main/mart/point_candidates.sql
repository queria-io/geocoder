{{ config(materialized='table') }}

-- 住所ごとの点の候補。出典ごとに 1 行。住所は町字・住所の仕組み (displayed_address_flag が true なら住居表示、
-- false なら地番)・番号 (「12-3」) で決まる。座標のある行だけ (地番 2 億行の大半は座標が無く、入れると Sync のメモリに収まらない)。
-- 既定の点は points で選ぶ
WITH town AS (
    SELECT local_government_code, street_address_id, small_administrative_unit, land_numbering, land_numbering_street_address_id, is_parcel_unique FROM {{ ref('towns') }}
),
-- 小字ごとに地番を振った大字・町でも、ABR が大字・町の町字に直接付けている地番の番号は大字・町で一意。
-- ただし同じ大字・町の起番の小字にも同じ番号があれば、どちらか決まらないので使わない
oaza_parcel AS (
    SELECT DISTINCT p.local_government_code, p.street_address_id, p.land_number_1
    FROM {{ land_number_parts(ref('parcels')) }} p
    JOIN town t USING (local_government_code, street_address_id)
    WHERE NOT t.is_parcel_unique AND t.small_administrative_unit IS NULL
),
koaza_parcel AS (
    SELECT DISTINCT p.local_government_code, left(p.street_address_id, 4) || '000' AS oaza_id, p.land_number_1
    FROM {{ land_number_parts(ref('parcels')) }} p
    JOIN town t USING (local_government_code, street_address_id)
    WHERE t.small_administrative_unit IS NOT NULL AND t.land_numbering = 'here'
)
SELECT * FROM (
    -- 住居表示の号と街区 (アドレス・ベース・レジストリ)
    SELECT
        local_government_code,
        street_address_id,
        true AS displayed_address_flag,
        concat_ws('-', block_number, residence_number) AS number,
        CASE WHEN residence_id IS NULL THEN 'block_number' ELSE 'residence_number' END AS point_type,
        'address_br' AS source,
        longitude,
        latitude
    FROM {{ ref('residential_addresses') }}
    UNION ALL
    -- 市区町村が公開した住居番号点
    SELECT local_government_code, street_address_id, true, number, 'residence_number', 'municipal_residential_address', longitude, latitude
    FROM {{ ref('municipal_residence') }}
    UNION ALL
    -- 地番 (アドレス・ベース・レジストリ)
    SELECT local_government_code, street_address_id, false, land_number, 'land_number', 'address_br', longitude, latitude
    FROM {{ land_number_parts(ref('parcels')) }}
    WHERE longitude IS NOT NULL
    UNION ALL
    -- 地番の親番 (アドレス・ベース・レジストリ)。枝番の付いた地番 (「5094-1」「5094-2」) だけがあり、
    -- 親番そのもの (「5094」) の地番が無い住所のために、枝番の地番の点の平均を親番の点とする。
    -- 親番の地番に点があれば、point_priorities の順でそちらが選ばれる。枝番の点が約 500m 以上
    -- 離れて散らばる親番は、平均がどの筆からも遠くなりうるので使わない
    SELECT local_government_code, street_address_id, false, land_number_1, 'parent_land_number', 'address_br', avg(longitude), avg(latitude)
    FROM {{ land_number_parts(ref('parcels')) }}
    WHERE longitude IS NOT NULL AND land_number_2 IS NOT NULL
    GROUP BY local_government_code, street_address_id, land_number_1
    HAVING max(longitude) - min(longitude) < 0.005 AND max(latitude) - min(latitude) < 0.005
    UNION ALL
    -- 地番 (市区町村の地番図、登記所備付地図の筆の推定位置)。extra_parcel を見る
    SELECT local_government_code, street_address_id, false, concat_ws('-', land_number_1, land_number_2, land_number_3), 'land_number', source, longitude, latitude
    FROM {{ ref('extra_parcel') }}
    UNION ALL
    -- 地番の親番 (同じ出典)。アドレス・ベース・レジストリの親番と同じく枝番の筆の重心の平均
    SELECT local_government_code, street_address_id, false, land_number_1, 'parent_land_number', source, avg(longitude), avg(latitude)
    FROM {{ ref('extra_parcel') }}
    WHERE land_number_2 IS NOT NULL AND NOT abr_parent
    GROUP BY source, local_government_code, street_address_id, land_number_1
    HAVING max(longitude) - min(longitude) < 0.005 AND max(latitude) - min(latitude) < 0.005
    UNION ALL
    -- 住居表示の街区 (街区レベル位置参照情報)
    SELECT local_government_code, street_address_id, true, block_number, 'block_number', 'nlftp', longitude, latitude
    FROM {{ ref('location_reference_blocks') }}
    WHERE is_residential_address
    UNION ALL
    -- 地番の親番 (街区レベル位置参照情報)。地番が振られた区域の町字に付け直す。
    -- 小字ごとに地番を振った大字・町に付いた点は、その番号が大字・町に直接付いた地番にだけあるときに使う
    SELECT b.local_government_code, t.land_numbering_street_address_id, false, b.block_number, 'parent_land_number', 'nlftp', b.longitude, b.latitude
    FROM {{ ref('location_reference_blocks') }} b
    JOIN town t USING (local_government_code, street_address_id)
    LEFT JOIN oaza_parcel o
        ON o.local_government_code = b.local_government_code AND o.street_address_id = b.street_address_id AND o.land_number_1 = b.block_number
    LEFT JOIN koaza_parcel k
        ON k.local_government_code = b.local_government_code AND k.oaza_id = b.street_address_id AND k.land_number_1 = b.block_number
    WHERE NOT b.is_residential_address
        AND (t.is_parcel_unique OR (o.land_number_1 IS NOT NULL AND k.land_number_1 IS NULL))
)
