-- geospatial.chizu.parcel を読む。法務省の登記所備付地図の筆。形 (geometry・local_geometry) は読まない。
-- Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT city_code, file, fude_id, oaza, koaza, chome, chiban, crs
FROM geospatial.chizu.parcel
