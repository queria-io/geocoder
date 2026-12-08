-- nlftp.isj.block_history を読む。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT * RENAME (lg_code AS local_government_code, city_name AS city, lat AS latitude, lng AS longitude)
FROM nlftp.isj.block_history
