-- e_stat.code.municipality_names を読む。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT * RENAME (area_kind AS city_kind)
FROM e_stat.code.municipality_names
