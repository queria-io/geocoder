{{ config(materialized='table') }}

-- 住居表示の街区（「○番」）の代表点。座標は数値の列で持つ (geometry より読む量が小さい)
SELECT
    local_government_code,
    street_address_id,
    block_id,
    block_number,
    ST_X(geometry) AS longitude,
    ST_Y(geometry) AS latitude
FROM {{ ref('stg_address_br_rsdtdsp_blk') }}
ORDER BY local_government_code, street_address_id, block_id
