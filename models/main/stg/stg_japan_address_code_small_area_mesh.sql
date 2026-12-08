-- japan_address_code.main.small_area_mesh を読む。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT * RENAME (key_code AS small_area_code)
FROM japan_address_code.main.small_area_mesh
