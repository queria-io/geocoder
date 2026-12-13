-- 説明は parcels_rows の頭に書いた。
-- 計算は parcels_rows で並列に行い、ここでは並べ替えて書くだけにする
-- (分けて書く表は並びを保つために 1 スレッドで書く)。書いたあとに parcels_rows を消す
{{ config(materialized='incremental', incremental_strategy='replace_partitions', post_hook=["DROP TABLE IF EXISTS " ~ ref('parcels_rows')]) }}

SELECT *
FROM {{ ref('parcels_rows') }}
ORDER BY street_address_code, land_id
