-- geospatial.cadastral_maps.parcels を読む。法務省の登記所備付地図の筆。形 (geometry・local_geometry) は読まない。
-- Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT city_code, file, parcel_id AS fude_id, larger_section_town AS oaza, small_administrative_unit AS koaza, chome,
    land_number AS chiban, coordinate_system AS crs
FROM geospatial.cadastral_maps.parcels
