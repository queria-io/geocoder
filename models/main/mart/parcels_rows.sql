{{ config(materialized='table') }}

-- parcels の途中の表。計算はこの表で並列に行い、parcels は並べ替えて書くだけにする
-- (parcels は分けて書くために 1 スレッドで動く。dbt_project.yml)。parcels を作ったあとに消すので、公開されない

-- 地番を引く表。ジオコーダーは町字 1 つ分だけ読むので、street_address_code (local_government_code と street_address_id を
-- つないだもの) の順に並べ、行グループの最小・最大で絞れるようにする。
-- 地番の半角カナは、ほかの表と同じ全角にそろえる
SELECT
    p.local_government_code || p.street_address_id AS street_address_code,
    p.local_government_code,
    p.street_address_id,
    p.land_id,
    -- 地番は本番・枝番・枝番の枝番を「-」でつないだ 1 つの文字列 (「45-11」)
    concat_ws(
        '-',
        {{ full_width_katakana('p.land_number_1') }},
        {{ full_width_katakana('p.land_number_2') }},
        {{ full_width_katakana('p.land_number_3') }}
    ) AS land_number,
    ST_X(p.geometry) AS longitude,
    ST_Y(p.geometry) AS latitude
FROM {{ ref('stg_address_br_parcel') }} p
