-- address_br.main.mart_parcel を読む。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT * EXCLUDE (rsdt_addr_flg) RENAME (lg_code AS local_government_code, machiaza_id AS street_address_id, prc_id AS land_id),
    rsdt_addr_flg = '1' AS displayed_address_flag
FROM address_br.main.mart_parcel
