-- e_stat.boundary.small_area_boundaries を読む。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT * RENAME (key_code AS small_area_code, city_and_county AS city)
FROM e_stat.boundary.small_area_boundaries
