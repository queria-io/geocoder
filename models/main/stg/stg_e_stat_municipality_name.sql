-- e_stat.code.municipality_name を読む。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT * RENAME (pref_name AS prefecture, pref_code AS prefecture_code, lg_code AS local_government_code, area_kind AS city_kind)
FROM e_stat.code.municipality_name
