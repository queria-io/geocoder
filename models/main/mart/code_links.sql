{{ config(materialized='incremental', incremental_strategy='replace_partitions') }}

-- 地域コードの対応。1 行が「あるコード (system・code) の区域と重なる、別の体系のコード」の 1 組。
-- /v1/codes がコードから対応する他のコードを引くのに使う。対応は japan_address_code の表をそのまま使い、
-- ここでは引く向きの両方に行を持たせて、引くコードの順に並べ直すだけにする。郵便番号と小地域・メッシュは
-- 直接の対応表が無いので、町字を経由した組を作る。
-- share は、引くコードの区域のうち、対応するコードの区域に入る割合 (分からなければ NULL)
WITH town AS (
    SELECT local_government_code, street_address_id, local_government_code || street_address_id AS machiaza FROM {{ ref('towns') }}
),
-- 当たる小地域が無い町字も 1 行あるので、対応のある行だけを使う
town_small_area AS (
    SELECT local_government_code || street_address_id AS machiaza, small_area_code, town_share, small_area_share
    FROM {{ ref('stg_japan_address_code_town_small_area') }}
    WHERE small_area_code IS NOT NULL
),
-- 郵便番号は、町域名が一致したもの (name)、町域が細分されていて全部同じ番号のもの (sub)、ABR の番号 (abr) だけを使う。
-- 町域名の前方一致 (prefix) と市区町村全体の番号 (city) は使わない (town の postal_code と同じ)
town_postal_code AS (
    SELECT DISTINCT local_government_code || street_address_id AS machiaza, postal_code
    FROM {{ ref('stg_japan_address_code_town_postal_code') }}
    WHERE match_type IN ('abr', 'name', 'sub')
),
town_mesh AS (
    SELECT local_government_code, street_address_id, local_government_code || street_address_id AS machiaza, mesh_code, town_share, mesh_share
    FROM {{ ref('stg_japan_address_code_town_mesh') }}
),
-- 形の無い小字は town_mesh に行が無いので、同じ大字・町 (町字 ID の末尾 000) のメッシュを使う。割合は分からない
town_mesh_filled AS (
    SELECT machiaza, mesh_code, town_share FROM town_mesh
    UNION ALL
    SELECT t.machiaza, m.mesh_code, NULL
    FROM town t
    JOIN town_mesh m ON m.local_government_code = t.local_government_code AND m.street_address_id = left(t.street_address_id, 4) || '000'
    WHERE NOT EXISTS (
        SELECT 1 FROM town_mesh o WHERE o.local_government_code = t.local_government_code AND o.street_address_id = t.street_address_id
    )
),
small_area_mesh AS (
    SELECT small_area_code, mesh_code, small_area_share, mesh_share
    FROM {{ ref('stg_japan_address_code_small_area_mesh') }}
),
-- 郵便番号と小地域・メッシュは直接の対応表が無いので、町字を経由して作る。割合は分からない
postal_small_area AS (
    SELECT DISTINCT p.postal_code, s.small_area_code
    FROM town_postal_code p JOIN town_small_area s USING (machiaza)
),
postal_mesh AS (
    SELECT DISTINCT p.postal_code, m.mesh_code
    FROM town_postal_code p JOIN town_mesh_filled m USING (machiaza)
),
links AS (
    SELECT 'street_address' AS system, machiaza AS code, 'small_area' AS related_system, small_area_code AS related_code, town_share AS share FROM town_small_area
    UNION ALL
    SELECT 'small_area', small_area_code, 'street_address', machiaza, small_area_share FROM town_small_area
    UNION ALL
    SELECT 'street_address', machiaza, 'postal_code', postal_code, NULL FROM town_postal_code
    UNION ALL
    SELECT 'postal_code', postal_code, 'street_address', machiaza, NULL FROM town_postal_code
    UNION ALL
    SELECT 'street_address', machiaza, 'mesh_1km', mesh_code, town_share FROM town_mesh_filled
    UNION ALL
    SELECT 'mesh_1km', mesh_code, 'street_address', machiaza, mesh_share FROM town_mesh
    UNION ALL
    SELECT 'small_area', small_area_code, 'mesh_1km', mesh_code, small_area_share FROM small_area_mesh
    UNION ALL
    SELECT 'mesh_1km', mesh_code, 'small_area', small_area_code, mesh_share FROM small_area_mesh
    UNION ALL
    SELECT 'postal_code', postal_code, 'small_area', small_area_code, NULL FROM postal_small_area
    UNION ALL
    SELECT 'small_area', small_area_code, 'postal_code', postal_code, NULL FROM postal_small_area
    UNION ALL
    SELECT 'postal_code', postal_code, 'mesh_1km', mesh_code, NULL FROM postal_mesh
    UNION ALL
    SELECT 'mesh_1km', mesh_code, 'postal_code', postal_code, NULL FROM postal_mesh
)
SELECT
    system,
    code,
    related_system,
    related_code,
    share,
    -- ファイルを分ける列。体系ごとに、コードの頭 2 桁 (町字・小地域は都道府県、郵便番号は地域、メッシュは緯度の帯)
    left(code, 2) AS code_prefix
FROM links
ORDER BY system, code, related_system, share DESC NULLS LAST, related_code
