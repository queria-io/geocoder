-- geospatial.chizu.parcel の公共座標の筆の形と代表点。逆引きで、地番図の区画に公共座標の筆が重なるところを除くのに使う。
-- Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT lng, lat, geometry
FROM geospatial.chizu.parcel
WHERE geometry IS NOT NULL AND crs <> '任意座標系'
