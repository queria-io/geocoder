-- 説明は towns_rows の頭に書いた。
-- 計算は towns_rows で並列に行い、ここでは並べ替えて書くだけにする
-- (分けて書く表は並びを保つために 1 スレッドで書く)。書いたあとに towns_rows を消す
{{ config(materialized='incremental', incremental_strategy='replace_partitions', post_hook=["DROP TABLE IF EXISTS " ~ ref('towns_rows')]) }}

SELECT *
FROM {{ ref('towns_rows') }}
ORDER BY local_government_code, street_address_id
