-- municipal_chibanzu.main.parcel を読む。市区町村の地番図の区画のすべて (登記所備付地図に対応しない区画も含む)。
-- 逆引きで、点が地番図のほかの区画とも重なるかを見るのに使う。Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT source_id, source_row, city_code, ST_MakeValid(geometry) AS geometry
FROM municipal_chibanzu.main.parcel
WHERE geometry IS NOT NULL
