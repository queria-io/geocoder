-- nlftp.location_reference.blocks_history を読む。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT * RENAME (city_and_county AS city, larger_section_town_and_chome AS oaza_chome_name, small_administrative_unit AS koaza_name)
FROM nlftp.location_reference.blocks_history
