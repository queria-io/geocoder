{{ config(materialized='table') }}
-- depends_on: {{ ref('towns') }}
{% set official_cities = reverse_parcel_city_codes() %}

-- reverse_parcels の途中の表。区画ごとに、地番図のほかの区画と公共座標の筆に重なるところを除いた範囲 (area) を持つ。
-- reverse_parcels は分けて書くために 1 スレッドで動くので、重い重ね合わせはこの表で並列に計算しておく。
-- reverse_parcels を作ったあとに消すので、公開されない
-- 座標から地番を引く (/v1/reverse の include=parcel) ための、市区町村の地番図の区画。
-- 任意座標系の登記所備付地図の筆と 1 対 1 に対応した区画 (municipal_chibanzu の parcel_match) のうち、
-- 次のところを除いた範囲を区画ごとに持つ。点がこの範囲の内側にあれば、その筆の地番を返してよい
--   - 地番図のほかの区画と重なるところ (どちらの区画か決まらない)
--   - 公共座標の登記所備付地図の筆と重なるところ (その筆の地番が正本)
-- 地番は原典 (登記所備付地図) の大字・丁目・小字・地番のまま持つ。小字は原典に無ければ NULL で、補わない。
-- 正引きと同じく、地番図の重心が ABR の点から 30m を超えてずれる市区町村 (municipal_map_misaligned) は入れない。
-- 形は ST_MakeValid で直してから重ねる。差を取った残りは多角形の部分だけを持つ
WITH one_to_one AS (
    -- 区画と筆のどちらから見ても 1 対 1 のものだけ。形の無い区画も数に入れてから、形の無いものを落とす。
    -- 数えるのはキーだけで行い、形は 1 対 1 に決まった区画の分だけ読む (形を持ったまま窓関数で数えるとメモリを使う)
    SELECT m.source_id, m.source_row
    FROM {{ ref('stg_municipal_chibanzu_parcel_match') }} m
    QUALIFY count(*) OVER (PARTITION BY m.source_id, m.source_row) = 1
        AND count(*) OVER (PARTITION BY m.file, m.fude_id) = 1
),
matched AS (
    SELECT m.* REPLACE (ST_MakeValid(m.geometry) AS geometry)
    FROM {{ ref('stg_municipal_chibanzu_parcel_match') }} m
    SEMI JOIN one_to_one k USING (source_id, source_row)
    WHERE m.geometry IS NOT NULL
),
city AS (
    SELECT c.local_government_code
    FROM {{ ref('cities') }} c
    WHERE NOT EXISTS (
        SELECT 1 FROM {{ ref('municipal_map_misaligned') }} x
        WHERE x.source = 'municipal_chibanzu' AND x.local_government_code = c.local_government_code
    )
),
placed AS (
    SELECT c.local_government_code, m.*
    FROM matched m
    JOIN city c ON left(c.local_government_code, 5) = m.city_code
),
-- 地番図のほかの区画と内側で重なるところ。辺や角で接するだけの隣の区画は除かない
other AS (
    SELECT p.source_id, p.source_row, ST_Union_Agg(o.geometry) AS geometry
    FROM placed p
    JOIN {{ ref('stg_municipal_chibanzu_parcel') }} o
        ON ST_Intersects(p.geometry, o.geometry)
    WHERE NOT (o.source_id = p.source_id AND o.source_row = p.source_row)
        AND NOT ST_Touches(p.geometry, o.geometry)
    GROUP BY p.source_id, p.source_row
),
-- 地番図のある市区町村の範囲 (外接矩形)
extent AS (
    SELECT min(ST_YMin(geometry)) AS y0, max(ST_YMax(geometry)) AS y1,
        min(ST_XMin(geometry)) AS x0, max(ST_XMax(geometry)) AS x1
    FROM placed
    GROUP BY city_code
),
-- 範囲に掛かる 0.1 度 (10km ほど) のマス。外接矩形を 1 マスずつ広げる
-- (川や道の長い筆は代表点が区画から離れるので、隣のマスに代表点のある筆も見る)
tile AS (
    SELECT DISTINCT y * 10000 + x AS tile
    FROM extent e,
        range(CAST(floor(e.y0 * 10) AS BIGINT) - 1, CAST(floor(e.y1 * 10) AS BIGINT) + 2) ys(y),
        range(CAST(floor(e.x0 * 10) AS BIGINT) - 1, CAST(floor(e.x1 * 10) AS BIGINT) + 2) xs(x)
),
official_shape AS (
    SELECT o.geometry, CAST(floor(o.lat * 10) AS BIGINT) * 10000 + CAST(floor(o.lng * 10) AS BIGINT) AS tile
    FROM {{ ref('stg_geospatial_chizu_parcel_shape') }} o
    -- 地番図のある市区町村とその隣りだけを読む (macros/reverse_parcel_city_codes.sql)
    WHERE o.city_code IN ({% for c in official_cities %}'{{ c }}'{{ ',' if not loop.last }}{% else %}NULL{% endfor %})
),
-- 全国の公共座標の筆 (2 億行を超える) から、代表点がそのマスにある筆だけを等号の結合で選ぶ。
-- 範囲の比較で結合すると、全国の筆の形を抱えたまま範囲結合になり、メモリと一時ファイルを使い切った
-- 代表点が広げたマスの外にあって範囲に届く筆は、縦か横に 0.1 度を超える。その大きな筆だけは外接矩形で選ぶ
nearby_official AS (
    SELECT ST_MakeValid(o.geometry) AS geometry
    FROM official_shape o
    SEMI JOIN tile t USING (tile)
    UNION ALL
    SELECT ST_MakeValid(o.geometry) AS geometry
    FROM (
        SELECT o.*
        FROM official_shape o
        ANTI JOIN tile t USING (tile)
        WHERE ST_YMax(o.geometry) - ST_YMin(o.geometry) > 0.1
            OR ST_XMax(o.geometry) - ST_XMin(o.geometry) > 0.1
    ) o
    WHERE EXISTS (
        SELECT 1 FROM extent e
        WHERE ST_XMin(o.geometry) <= e.x1 AND ST_XMax(o.geometry) >= e.x0
            AND ST_YMin(o.geometry) <= e.y1 AND ST_YMax(o.geometry) >= e.y0
    )
),
-- 公共座標の登記所備付地図の筆と内側で重なるところ
official AS (
    SELECT p.source_id, p.source_row, ST_Union_Agg(o.geometry) AS geometry
    FROM placed p
    JOIN nearby_official o
        ON ST_Intersects(p.geometry, o.geometry)
    WHERE NOT ST_Touches(p.geometry, o.geometry)
    GROUP BY p.source_id, p.source_row
),
shaped AS (
    SELECT
        p.*,
        ST_CollectionExtract(CASE
            WHEN o.geometry IS NULL AND f.geometry IS NULL THEN p.geometry
            WHEN o.geometry IS NULL THEN ST_Difference(p.geometry, f.geometry)
            WHEN f.geometry IS NULL THEN ST_Difference(p.geometry, o.geometry)
            ELSE ST_Difference(ST_Difference(p.geometry, o.geometry), f.geometry)
        END, 3) AS area
    FROM placed p
    LEFT JOIN other o USING (source_id, source_row)
    LEFT JOIN official f USING (source_id, source_row)
)
SELECT * REPLACE (source_row::BIGINT AS source_row)
FROM shaped
WHERE NOT ST_IsEmpty(area) AND ST_Area(area) > 0
