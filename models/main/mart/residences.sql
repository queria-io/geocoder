{{ config(materialized='table') }}

-- 住居表示の住居（「○号」）の代表点。座標は数値の列で持つ (geometry より読む量が小さい)
SELECT
    local_government_code,
    street_address_id,
    block_id,
    residence_id,
    residence_branch_id,
    block_number,
    -- 住居番号と枝番を「-」でつないだ 1 つの文字列 (「3-2」)
    residence_number || coalesce('-' || residence_branch_number, '') AS residence_number,
    ST_X(geometry) AS longitude,
    ST_Y(geometry) AS latitude
FROM {{ ref('stg_address_br_rsdtdsp_rsdt') }}
ORDER BY local_government_code, street_address_id, block_id, residence_id, residence_branch_id
