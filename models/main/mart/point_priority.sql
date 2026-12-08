{{ config(materialized='table') }}

-- 点の種類と出どころごとの優先順。同じ住所に点が複数あるとき、rank の小さいものを既定の点にする。
-- error_m は地価公示の地点 (住所と測った座標の組) に当てたときの距離の中央値。新しい出どころを
-- 足すときは、同じ地点で測ってから rank を決める
SELECT * FROM (VALUES
    ('parcel',        'abr', 1, 3,    DATE '2026-11-01'),
    -- 推定位置 (estimated_parcels) の筆の重心。調布市・国立市・狛江市の地価公示 70 地点で測った。
    -- 住居表示の号と同じ順位にする (Worker の hard-coded な順位を変えないため)。同じ番号に号と地番の点が並ぶ
    -- 住居表示の区域では Worker が地番を後ろに回すので、同じ順位でも並びは決まる。座標の段は順位ではなく
    -- 点の種類で決める (worker/src/locate/result.ts の LEVEL)
    ('parcel',        'estimated', 2, 3, DATE '2026-12-08'),
    ('rsdt',          'abr', 2, 47,   DATE '2026-11-01'),
    -- 市区町村が公開した地番図の筆の重心。ABR に点の無い筆だけに作る (ABR と重なる筆では中央値 1〜3m の差)。
    -- 未計測なので推定位置と同じ順位にする。同じ筆に推定位置と両方は並ばない (地番図を先にする、extra_parcel)
    ('parcel',        'chiban_map', 2, NULL, NULL),
    -- abr の親番は枝番の地番の点の平均。未計測なので、計測済みの位置参照情報の親番の後に置く
    ('parcel_parent', 'isj', 3, 37,   DATE '2026-11-01'),
    ('parcel_parent', 'abr', 4, NULL, NULL),
    -- 推定位置の親番も枝番の筆の重心の平均。未計測なので abr の親番と同じ順位にする。枝番に ABR の点がある親番には作らないので、同じ親番に両方は並ばない
    ('parcel_parent', 'estimated', 4, NULL, NULL),
    -- 地番図の親番も枝番の筆の重心の平均。未計測なので abr の親番と同じ順位にし、作り方も推定位置と同じにする
    ('parcel_parent', 'chiban_map', 4, NULL, NULL),
    ('block',         'abr', 5, 76,   DATE '2026-11-01'),
    ('block',         'isj', 6, NULL, NULL),
    -- 今の版から消えた街区・地番 (位置参照情報の過去の版)。今の版のどの点よりも後に置く
    ('history',       'isj', 7, NULL, NULL)
) AS t(point_type, source, rank, error_m, measured_on)
ORDER BY rank
