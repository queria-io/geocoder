{{ config(materialized='table') }}

-- 地域コードの対応。1 行が「あるコード (system・code) の区域と重なる、別の体系のコード」の 1 組。
-- /v1/codes がコードから対応する他のコードを引くのに使う。対応は japan_address_code の表をそのまま使い、
-- ここでは引く向きの両方に行を持たせて、引くコードの順に並べ直すだけにする。郵便番号と小地域・メッシュは
-- 直接の対応表が無いので、町字を経由した組を作る。
-- share は、引くコードの区域のうち、対応するコードの区域に入る割合 (分からなければ NULL)
WITH town AS (
    SELECT lg_code, machiaza_id, lg_code || machiaza_id AS machiaza FROM {{ ref('town') }}
),
town_small_area AS (
    SELECT lg_code || machiaza_id AS machiaza, key_code, town_share, small_area_share
    FROM {{ ref('stg_japan_address_code_town_small_area') }}
),
-- 郵便番号は、町域名が一致したもの (name)、町域が細分されていて全部同じ番号のもの (sub)、ABR の番号 (abr) だけを使う。
-- 町域名の前方一致 (prefix) と市区町村全体の番号 (city) は使わない (town の post_code と同じ)
town_postal_code AS (
    SELECT DISTINCT lg_code || machiaza_id AS machiaza, zipcode
    FROM {{ ref('stg_japan_address_code_town_postal_code') }}
    WHERE match_type IN ('abr', 'name', 'sub')
),
town_mesh AS (
    SELECT lg_code, machiaza_id, lg_code || machiaza_id AS machiaza, mesh_code, town_share, mesh_share
    FROM {{ ref('stg_japan_address_code_town_mesh') }}
),
-- 形の無い小字は town_mesh に行が無いので、同じ大字・町 (町字 ID の末尾 000) のメッシュを使う。割合は分からない
town_mesh_filled AS (
    SELECT machiaza, mesh_code, town_share FROM town_mesh
    UNION ALL
    SELECT t.machiaza, m.mesh_code, NULL
    FROM town t
    JOIN town_mesh m ON m.lg_code = t.lg_code AND m.machiaza_id = left(t.machiaza_id, 4) || '000'
    WHERE NOT EXISTS (
        SELECT 1 FROM town_mesh o WHERE o.lg_code = t.lg_code AND o.machiaza_id = t.machiaza_id
    )
),
small_area_mesh AS (
    SELECT key_code, mesh_code, small_area_share, mesh_share
    FROM {{ ref('stg_japan_address_code_small_area_mesh') }}
),
-- 郵便番号と小地域・メッシュは直接の対応表が無いので、町字を経由して作る。割合は分からない
postal_small_area AS (
    SELECT DISTINCT p.zipcode, s.key_code
    FROM town_postal_code p JOIN town_small_area s USING (machiaza)
),
postal_mesh AS (
    SELECT DISTINCT p.zipcode, m.mesh_code
    FROM town_postal_code p JOIN town_mesh_filled m USING (machiaza)
),
links AS (
    SELECT 'machiaza' AS system, machiaza AS code, 'small_area' AS related_system, key_code AS related_code, town_share AS share FROM town_small_area
    UNION ALL
    SELECT 'small_area', key_code, 'machiaza', machiaza, small_area_share FROM town_small_area
    UNION ALL
    SELECT 'machiaza', machiaza, 'postal_code', zipcode, NULL FROM town_postal_code
    UNION ALL
    SELECT 'postal_code', zipcode, 'machiaza', machiaza, NULL FROM town_postal_code
    UNION ALL
    SELECT 'machiaza', machiaza, 'mesh_1km', mesh_code, town_share FROM town_mesh_filled
    UNION ALL
    SELECT 'mesh_1km', mesh_code, 'machiaza', machiaza, mesh_share FROM town_mesh
    UNION ALL
    SELECT 'small_area', key_code, 'mesh_1km', mesh_code, small_area_share FROM small_area_mesh
    UNION ALL
    SELECT 'mesh_1km', mesh_code, 'small_area', key_code, mesh_share FROM small_area_mesh
    UNION ALL
    SELECT 'postal_code', zipcode, 'small_area', key_code, NULL FROM postal_small_area
    UNION ALL
    SELECT 'small_area', key_code, 'postal_code', zipcode, NULL FROM postal_small_area
    UNION ALL
    SELECT 'postal_code', zipcode, 'mesh_1km', mesh_code, NULL FROM postal_mesh
    UNION ALL
    SELECT 'mesh_1km', mesh_code, 'postal_code', zipcode, NULL FROM postal_mesh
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
