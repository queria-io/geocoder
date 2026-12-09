{{ config(materialized='table') }}

-- 台帳図で一意に確認できた住居番号点。区域と番号の完全一致にだけ使う。
-- 通常の番号索引と分け、旧バージョンの Worker が番号の前方一致に使うことを防ぐ。
SELECT
    a.area_id,
    r.local_government_code,
    r.number AS num,
    p.point_type,
    p.source,
    p.rank,
    r.street_address_id,
    r.block_id,
    r.longitude,
    r.latitude
FROM {{ ref('nakano_residence') }} r
JOIN (
    SELECT DISTINCT area_id, local_government_code, street_address_id
    FROM {{ ref('index_area') }}
    WHERE local_government_code = '131148'
) a USING (local_government_code, street_address_id)
JOIN {{ ref('point_priority') }} p
    ON p.point_type = 'residence_number' AND p.source = 'tokyo_nakano'
ORDER BY a.area_id, r.number, p.rank, r.latitude, r.longitude
