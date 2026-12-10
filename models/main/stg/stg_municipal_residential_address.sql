-- 市区町村の住居表示台帳から共通形式にした住居番号点と街区の照合情報。
-- 固定している municipal_residential_address のバージョン (scripts/pin-upstream.sh) は、表を main スキーマに置いている
SELECT local_government_code, source_dataset, source_block_id, town_name, candidate_town_names,
       block_number, residence_number, residence_branch_number, longitude, latitude,
       frontage_hull_wkt, frontage_hull_crs, source_url, license, license_url
FROM municipal_residential_address.main.residential_address
