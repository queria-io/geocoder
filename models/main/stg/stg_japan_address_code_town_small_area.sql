-- japan_address_code.address.town_small_areas を読む。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT * RENAME (key_code AS small_area_code)
FROM japan_address_code.address.town_small_areas
