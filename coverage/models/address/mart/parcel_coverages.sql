{{ config(materialized='table') }}

-- 登記所備付地図の筆ごとに、ジオコーダーがその地番に返す点。地番で筆まで引けるか、親番や町字までかを地図で示すために使う。
-- 点は geocoder の points (point_priorities の順で選んだ住所ごとの点) から取り、ジオコーダーと同じ点を選ぶ。
-- - coverage が land_number: その地番の点がある。point_source が出典 (address_br・municipal_chiban・municipal_chibanzu・estimated_parcels・nlftp)
-- - coverage が parent_land_number: その筆の点が無く、親番の点 (枝番の点の平均や街区レベル位置参照情報の点) に当たる。
--   point_source は親番の点の出典
-- - coverage が street_address: どちらも無く、町字までしか引けない。reason に理由
-- 町字と地番は geocoder の extra_parcel と同じ規則 (town_by_name・oaza_key・land_number_text) で付け直す。
-- 道・水路・筆界未定地など、番号だけの地番 (「12」「12-3」「12-3-4」) でない筆は収録しない
-- 大字・小字・丁目の組み合わせごとに 1 回だけ町字を引く。筆は約 2 億あるが組み合わせは数十万なので、
-- 名前のそろえ方 (正規表現・丁目の番号) を筆ごとに計算しない
WITH registry AS (
    SELECT
        city_code,
        file,
        fude_id,
        crs,
        coalesce(oaza, '') AS oaza,
        coalesce(koaza, '') AS koaza,
        coalesce(chome, '') AS chome,
        {{ land_number_text('chiban') }} AS land_number
    FROM {{ ref('stg_geospatial_chizu_parcel') }}
),
town_key AS (
    SELECT
        k.city_code,
        k.oaza,
        k.koaza,
        k.chome,
        coalesce(t.local_government_code, c.local_government_code) AS local_government_code,
        t.street_address_id
    FROM (
        SELECT
            *,
            {{ oaza_key("oaza || koaza") }} AS oaza_name,
            coalesce(CAST({{ chome_number("nullif(chome, '')") }} AS VARCHAR), '') AS chome_number
        FROM (SELECT DISTINCT city_code, oaza, koaza, chome FROM registry)
    ) k
    LEFT JOIN {{ ref('town_by_name') }} t
        ON t.city_code = k.city_code AND t.oaza = k.oaza_name AND t.chome_number = k.chome_number
    LEFT JOIN (
        SELECT DISTINCT left(local_government_code, 5) AS city_code, local_government_code FROM {{ ref('stg_geocoder_town') }}
    ) c ON c.city_code = k.city_code
),
located AS (
    SELECT
        k.local_government_code,
        k.street_address_id,
        r.city_code,
        r.file,
        r.fude_id,
        r.crs,
        r.land_number,
        -- 親番。枝番の無い地番は NULL にして、親番の点を引かない。
        -- 結合の条件を等号だけにして、ハッシュ結合で引く
        CASE WHEN contains(r.land_number, '-') THEN split_part(r.land_number, '-', 1) END AS parent_land_number
    FROM registry r
    JOIN town_key k USING (city_code, oaza, koaza, chome)
    WHERE regexp_full_match(r.land_number, '[0-9]+(-[0-9]+){0,2}')
),
parcel_point AS (
    SELECT local_government_code, street_address_id, number, point_type, source, longitude, latitude
    FROM {{ ref('stg_geocoder_point') }}
    WHERE NOT displayed_address_flag
)
SELECT
    l.local_government_code,
    l.street_address_id,
    l.city_code,
    l.file,
    l.fude_id,
    l.land_number,
    l.crs,
    CASE
        WHEN own.point_type = 'land_number' THEN 'land_number'
        -- 枝番の無い地番に親番の点 (枝番の点の平均・位置参照情報の点) だけがあるときも親番の扱い
        WHEN own.source IS NOT NULL OR parent.source IS NOT NULL THEN 'parent_land_number'
        ELSE 'street_address'
    END AS coverage,
    coalesce(own.source, parent.source) AS point_source,
    -- ジオコーダーが返す点 (筆の点か親番の点)。町字までのときは NULL
    coalesce(own.longitude, parent.longitude) AS longitude,
    coalesce(own.latitude, parent.latitude) AS latitude,
    CASE
        WHEN own.source IS NOT NULL OR parent.source IS NOT NULL THEN NULL
        -- 筆の大字・小字・丁目の名前が町字に 1 つに決まらない
        WHEN l.street_address_id IS NULL THEN 'town_unmatched'
        -- 任意座標系の図面で、地番図も推定位置も無い
        WHEN l.crs = '任意座標系' THEN 'local_coordinates'
        -- 公共座標の図面だが、アドレス・ベース・レジストリにその地番の点が無い
        ELSE 'no_registry_point'
    END AS reason
FROM located l
LEFT JOIN parcel_point own
    ON own.local_government_code = l.local_government_code AND own.street_address_id = l.street_address_id
    AND own.number = l.land_number
LEFT JOIN parcel_point parent
    ON parent.local_government_code = l.local_government_code AND parent.street_address_id = l.street_address_id
    AND parent.number = l.parent_land_number
