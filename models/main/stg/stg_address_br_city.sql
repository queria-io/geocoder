-- address_br.main.mart_city を読む。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT * RENAME (lg_code AS local_government_code, pref_code AS prefecture_code, pref_name AS prefecture, pref_name_kana AS prefecture_kana, pref_name_roma AS prefecture_en, county_name AS county, county_name_roma AS county_en, city_name AS city, city_name_kana AS city_kana, city_name_roma AS city_en, ward_name AS ward, ward_name_kana AS ward_kana, ward_name_roma AS ward_en, efct_date AS effective_date)
FROM address_br.main.mart_city
