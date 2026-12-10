-- address_br.addresses.towns を読む。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT * EXCLUDE (land_numbering_code),
    CASE land_numbering_code WHEN '1' THEN 'here' WHEN '2' THEN 'elsewhere' END AS land_numbering
FROM address_br.addresses.towns
