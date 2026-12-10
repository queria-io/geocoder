-- geocoder.town.towns を読む。ジオコーダーの町字。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT local_government_code, street_address_id, larger_section_town, small_administrative_unit, chome_number, is_parcel_unique
FROM geocoder.town.towns
