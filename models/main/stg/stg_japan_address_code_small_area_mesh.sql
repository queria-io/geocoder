-- japan_address_code.address.small_area_meshes を読む。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT * RENAME (key_code AS small_area_code)
FROM japan_address_code.address.small_area_meshes
