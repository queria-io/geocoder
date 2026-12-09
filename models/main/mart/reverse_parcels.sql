-- 座標から地番を引く (/v1/reverse の include=parcel) ための、市区町村の地番図の区画。
-- 任意座標系の登記所備付地図の筆と 1 対 1 に対応した区画 (municipal_chibanzu の parcel_match) のうち、
-- 次のところを除いた範囲を区画ごとに持つ。点がこの範囲の内側にあれば、その筆の地番を返してよい
--   - 地番図のほかの区画と重なるところ (どちらの区画か決まらない)
--   - 公共座標の登記所備付地図の筆と重なるところ (その筆の地番が正本)
-- 地番は原典 (登記所備付地図) の大字・丁目・小字・地番のまま持つ。小字は原典に無ければ NULL で、補わない。
-- 正引きと同じく、地番図の重心が ABR の点から 30m を超えてずれる市区町村 (municipal_map_misaligned) は入れない。
-- 形は ST_MakeValid で直してから重ねる。差を取った残りは多角形の部分だけを持つ
-- Worker は市区町村と 1km メッシュのファイルを丸ごと読むので、区画の外接矩形が掛かる 1km メッシュごとに行を持つ
WITH one_to_one AS (
    -- 区画と筆のどちらから見ても 1 対 1 のものだけ。形の無い区画も数に入れてから、形の無いものを落とす
    SELECT m.*
    FROM {{ ref('stg_municipal_chibanzu_parcel_match') }} m
    QUALIFY count(*) OVER (PARTITION BY m.source_id, m.source_row) = 1
        AND count(*) OVER (PARTITION BY m.file, m.fude_id) = 1
),
matched AS (
    SELECT m.* REPLACE (ST_MakeValid(m.geometry) AS geometry)
    FROM one_to_one m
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
-- 地番図のある市区町村ごとの範囲。全国の公共座標の筆から、外接矩形がこの範囲と重なる筆だけを見る
-- (川や道の長い筆は代表点が区画から離れるので、代表点ではなく形の外接矩形で絞る)
extent AS (
    SELECT city_code, min(ST_XMin(geometry)) AS x0, max(ST_XMax(geometry)) AS x1,
        min(ST_YMin(geometry)) AS y0, max(ST_YMax(geometry)) AS y1
    FROM placed
    GROUP BY city_code
),
nearby_official AS (
    SELECT ST_MakeValid(o.geometry) AS geometry
    FROM {{ ref('stg_geospatial_chizu_parcel_shape') }} o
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
),
-- 1km メッシュ (3 次メッシュ) の番号。緯度は 30 秒、経度は 45 秒ごと
cells AS (
    SELECT
        s.*,
        CAST(floor(ST_YMin(area) * 120) AS BIGINT) AS y0,
        CAST(floor(ST_YMax(area) * 120) AS BIGINT) AS y1,
        CAST(floor((ST_XMin(area) - 100) * 80) AS BIGINT) AS x0,
        CAST(floor((ST_XMax(area) - 100) * 80) AS BIGINT) AS x1
    FROM shaped s
    WHERE NOT ST_IsEmpty(area) AND ST_Area(area) > 0
)
SELECT
    c.local_government_code,
    (y // 80)::VARCHAR || lpad((x // 80)::VARCHAR, 2, '0') || ((y % 80) // 10)::VARCHAR || ((x % 80) // 10)::VARCHAR
        || (y % 10)::VARCHAR || (x % 10)::VARCHAR AS mesh_1km_code,
    c.oaza AS larger_section_town,
    nullif(c.chome, '') AS chome,
    nullif(c.koaza, '') AS small_administrative_unit,
    c.chiban AS land_number,
    c.city_code,
    c.file,
    c.fude_id,
    c.official_source_url,
    c.source_id,
    c.source_row,
    c.municipal_source_url,
    ST_AsGeoJSON(c.area) AS geometry
FROM cells c,
    range(c.y0, c.y1 + 1) AS ys(y),
    range(c.x0, c.x1 + 1) AS xs(x)
ORDER BY local_government_code, mesh_1km_code, source_id, source_row
