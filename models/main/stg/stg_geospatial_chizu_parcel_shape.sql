-- geospatial.cadastral_maps.parcels の公共座標の筆の形。逆引きで、地番図の区画に公共座標の筆が重なるところを除くのに使う。
-- Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT geometry
FROM geospatial.cadastral_maps.parcels
WHERE geometry IS NOT NULL AND coordinate_system IS DISTINCT FROM '任意座標系'
