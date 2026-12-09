-- 中野区の住居表示台帳図で、建物と一意に対応した住居番号点
SELECT town_code, source_block_number, residence_number, residence_suffix, easting, northing, longitude, latitude
FROM tokyo_nakano.residential.address_point
