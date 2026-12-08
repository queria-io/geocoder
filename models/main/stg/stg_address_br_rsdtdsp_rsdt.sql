-- address_br.main.mart_rsdtdsp_rsdt を読む。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT * RENAME (lg_code AS local_government_code, machiaza_id AS street_address_id, blk_id AS block_id, rsdt_id AS residence_id, rsdt2_id AS residence_branch_id, blk_num AS block_number)
FROM address_br.main.mart_rsdtdsp_rsdt
