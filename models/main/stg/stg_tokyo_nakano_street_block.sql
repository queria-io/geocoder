-- 中野区の住居表示台帳図の街区符号表示点
SELECT town_code, town_name, block_number, easting, northing
FROM tokyo_nakano.residential.street_block
