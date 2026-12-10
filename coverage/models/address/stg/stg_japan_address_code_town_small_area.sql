-- japan_address_code.address.town_small_areas を読む。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT local_government_code, street_address_id, key_code AS small_area_code, town_share
FROM japan_address_code.address.town_small_areas
