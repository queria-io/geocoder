-- 説明は index_number_rows の頭に書いた。
-- 計算は index_number_rows で並列に行い、ここでは並べ替えて書くだけにする
-- (分けて書く表は並びを保つために 1 スレッドで書く)。書いたあとに index_number_rows を消す
{{ config(materialized='incremental', incremental_strategy='replace_partitions', post_hook=["DROP TABLE IF EXISTS " ~ ref('index_number_rows')]) }}

SELECT *
FROM {{ ref('index_number_rows') }}
-- 優先順が同じときに、ビルドごとに並びが変わらないよう座標で決める
ORDER BY area_id, number, rank, latitude, longitude
