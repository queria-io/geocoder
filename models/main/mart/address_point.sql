{{ config(materialized='table') }}

-- 住所ごとの既定の点。同じ住所に出どころの違う点があれば、point_priority の rank が最も小さいものを選ぶ。
-- 同じ rank なら座標で決めて、作り直しても同じ点を選ぶ。
-- 点の無い住所の親の番号 (「28番地10」なら「28」) や、地番が振られた区域の町字 (town.land_numbering_street_address_id) は
-- ジオコーダーが引くときにたどる。ここで全住所に広げると、地番 2 億行を突き合わせることになり Sync のメモリに収まらない。
-- ジオコーダーは町字 1 つ分だけ読むので、street_address_code の順に並べる
SELECT
    c.local_government_code || c.street_address_id AS street_address_code,
    c.local_government_code,
    c.street_address_id,
    c.displayed_address_flag,
    c.number,
    c.point_type,
    c.source,
    p.error_m,
    c.longitude,
    c.latitude
FROM {{ ref('address_point_candidate') }} c
JOIN {{ ref('point_priority') }} p USING (point_type, source)
QUALIFY row_number() OVER (
    PARTITION BY c.local_government_code, c.street_address_id, c.displayed_address_flag, c.number
    ORDER BY p.rank, c.longitude, c.latitude
) = 1
ORDER BY street_address_code, c.displayed_address_flag, c.number
