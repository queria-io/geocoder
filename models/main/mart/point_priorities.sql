{{ config(materialized='table') }}

-- 点の種類と出どころごとの優先順。同じ住所に点が複数あるとき、rank の小さいものを既定の点にする。
-- error_m は地価公示の地点 (住所と測った座標の組) に当てたときの距離の中央値。新しい出どころを
-- 足すときは、同じ地点で測ってから rank を決める
SELECT * FROM (VALUES
    ('land_number',        'address_br', 1, 3,    DATE '2026-11-01'),
    -- 推定位置 (estimated_parcels) の筆の重心。調布市・国立市・狛江市の地価公示 70 地点で測った。
    -- 住居表示の号と同じ順位にする (Worker の hard-coded な順位を変えないため)。同じ番号に号と地番の点が並ぶ
    -- 住居表示の区域では Worker が地番を後ろに回すので、同じ順位でも並びは決まる。座標の段は順位ではなく
    -- 点の種類で決める (worker/src/locate/result.ts の LEVEL)
    ('land_number',        'estimated_parcels', 2, 3, DATE '2026-12-08'),
    ('residence_number',   'address_br', 2, 47,   DATE '2026-11-01'),
    -- 自治体の住居表示台帳は ABR の住居番号点が無い住所に使う。地価公示の誤差は未計測
    ('residence_number',   'municipal_residential_address', 3, NULL, NULL),
    -- 市区町村が公開した地番図の筆の重心。ABR に点の無い筆だけに作る (ABR と重なる筆では中央値 1〜3m の差)。
    -- 未計測なので推定位置と同じ順位にする。同じ筆に推定位置と両方は並ばない (地番図を先にする、extra_parcel)
    ('land_number',        'municipal_chiban', 2, NULL, NULL),
    -- 登記所備付地図の任意座標系の筆に 1 対 1 で対応した地番図の区画の重心。ABR に点の無い筆だけに作る。
    -- 地番図と同じ順位にする。同じ筆に地番図・推定位置と並ばない (地番図、これ、推定位置の順に 1 つ、extra_parcel)
    ('land_number',        'municipal_chibanzu', 2, NULL, NULL),
    -- abr の親番は枝番の地番の点の平均。未計測なので、計測済みの位置参照情報の親番の後に置く
    ('parent_land_number', 'nlftp', 3, 37,   DATE '2026-11-01'),
    ('parent_land_number', 'address_br', 4, NULL, NULL),
    -- 推定位置の親番も枝番の筆の重心の平均。未計測なので abr の親番と同じ順位にする。枝番に ABR の点がある親番には作らないので、同じ親番に両方は並ばない
    ('parent_land_number', 'estimated_parcels', 4, NULL, NULL),
    -- 地番図の親番も枝番の筆の重心の平均。未計測なので abr の親番と同じ順位にし、作り方も推定位置と同じにする
    ('parent_land_number', 'municipal_chiban', 4, NULL, NULL),
    ('parent_land_number', 'municipal_chibanzu', 4, NULL, NULL),
    ('block_number',       'address_br', 5, 76,   DATE '2026-11-01'),
    ('block_number',       'nlftp', 6, NULL, NULL),
    -- 今の版から消えた街区・地番 (位置参照情報の過去の版)。今の版のどの点よりも後に置く
    ('history',            'nlftp', 7, NULL, NULL)
) AS t(point_type, source, rank, error_m, measured_date)
ORDER BY rank
