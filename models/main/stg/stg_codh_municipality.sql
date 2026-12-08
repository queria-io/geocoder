-- codh.city.municipality を読む。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT * RENAME (lg_code AS local_government_code, lng AS longitude, lat AS latitude)
FROM codh.city.municipality
