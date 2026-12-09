-- geospatial.chizu.parcel の公共座標の筆の形。逆引きで、地番図の区画に公共座標の筆が重なるところを除くのに使う。
-- Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT geometry
FROM geospatial.chizu.parcel
WHERE geometry IS NOT NULL AND crs IS DISTINCT FROM '任意座標系'
