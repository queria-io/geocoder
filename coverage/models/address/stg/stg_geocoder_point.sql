-- geocoder.address.points を読む。ジオコーダーが住所ごとに返す点。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT local_government_code, street_address_id, number, point_type, source, longitude, latitude, displayed_address_flag
FROM geocoder.address.points
