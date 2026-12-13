{{ config(materialized='incremental', incremental_strategy='replace_partitions') }}

-- 住居表示の住所を引く表。街区だけの行 (「○番」) と、街区と住居の行 (「○番○号」) を 1 つにする。
-- 住居表示を実施した町字の分だけ。ジオコーダーは町字 1 つ分だけ読むので、
-- street_address_code (local_government_code と street_address_id をつないだもの) の順に並べ、行グループの最小・最大で絞れるようにする
WITH town AS (
    SELECT DISTINCT local_government_code, street_address_id
    FROM {{ ref('stg_address_br_town') }}
    WHERE confirmation_status_code <> '3' AND displayed_address_flag
)
SELECT * FROM (
    SELECT
        b.local_government_code || b.street_address_id AS street_address_code,
        b.local_government_code,
        b.street_address_id,
        b.block_id,
        NULL::VARCHAR AS residence_id,
        NULL::VARCHAR AS residence_branch_id,
        b.block_number,
        NULL::VARCHAR AS residence_number,
        b.longitude,
        b.latitude
    FROM {{ ref('blocks') }} b
    JOIN town t USING (local_government_code, street_address_id)
    UNION ALL
    SELECT
        r.local_government_code || r.street_address_id AS street_address_code,
        r.local_government_code,
        r.street_address_id,
        r.block_id,
        r.residence_id,
        r.residence_branch_id,
        b.block_number,
        r.residence_number,
        r.longitude,
        r.latitude
    FROM {{ ref('residences') }} r
    JOIN {{ ref('blocks') }} b USING (local_government_code, street_address_id, block_id)
    JOIN town t USING (local_government_code, street_address_id)
)
ORDER BY street_address_code, block_id, residence_id NULLS FIRST, residence_branch_id NULLS FIRST
