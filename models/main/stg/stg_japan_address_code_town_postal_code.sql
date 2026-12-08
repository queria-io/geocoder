-- japan_address_code.main.town_postal_code を読む。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT * RENAME (lg_code AS local_government_code, machiaza_id AS street_address_id)
FROM japan_address_code.main.town_postal_code
