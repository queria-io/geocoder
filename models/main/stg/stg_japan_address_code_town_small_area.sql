-- japan_address_code.main.town_small_area を読む。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT * RENAME (lg_code AS local_government_code, machiaza_id AS street_address_id, key_code AS small_area_code)
FROM japan_address_code.main.town_small_area
