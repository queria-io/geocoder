{{ config(materialized='table') }}

-- 点の種類と出どころごとの優先順。同じ住所に点が複数あるとき、rank の小さいものを既定の点にする。
-- error_m は地価公示の地点 (住所と測った座標の組) に当てたときの距離の中央値。新しい出どころを
-- 足すときは、同じ地点で測ってから rank を決める
SELECT * FROM (VALUES
    ('parcel',        'abr',       1, 3,    DATE '2026-11-01'),
    -- 推定位置の筆の重心。調布市・国立市・狛江市の地価公示 70 地点で測った。ABR の地番の点がある筆はそちらを先に使う
    ('parcel',        'estimated', 2, 3,    DATE '2026-12-08'),
    ('rsdt',          'abr',       3, 47,   DATE '2026-11-01'),
    -- abr の親番は枝番の地番の点の平均。未計測なので、計測済みの位置参照情報の親番の後に置く
    ('parcel_parent', 'isj',       4, 37,   DATE '2026-11-01'),
    ('parcel_parent', 'abr',       5, NULL, NULL),
    -- 推定位置の親番も枝番の筆の重心の平均。未計測なので abr の親番の後に置く
    ('parcel_parent', 'estimated', 6, NULL, NULL),
    ('block',         'abr',       7, 76,   DATE '2026-11-01'),
    ('block',         'isj',       8, NULL, NULL),
    -- 今の版から消えた街区・地番 (位置参照情報の過去の版)。今の版のどの点よりも後に置く
    ('history',       'isj',       9, NULL, NULL)
) AS t(point_type, source, rank, error_m, measured_on)
ORDER BY rank
