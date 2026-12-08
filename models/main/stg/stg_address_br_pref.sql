-- address_br.main.mart_pref を読む。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT * RENAME (lg_code AS local_government_code, pref_code AS prefecture_code, pref_name AS prefecture, pref_name_kana AS prefecture_kana, pref_name_roma AS prefecture_en, efct_date AS effective_date)
FROM address_br.main.mart_pref
