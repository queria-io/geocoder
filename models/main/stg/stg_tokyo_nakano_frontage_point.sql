-- 中野区の住居表示台帳図のフロンテージ区切り点
SELECT town_code, source_block_number, easting, northing
FROM tokyo_nakano.residential.frontage_point
