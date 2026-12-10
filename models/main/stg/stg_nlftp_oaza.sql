-- nlftp.location_reference.larger_section_towns を読む。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT * RENAME (city_and_county AS city, larger_section_town_and_chome AS oaza_chome_name)
FROM nlftp.location_reference.larger_section_towns
