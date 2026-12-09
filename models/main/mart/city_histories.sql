{{ config(materialized='table') }}

-- 1970 年 4 月以降の市区町村コード (今は無いものを含む) と、その区域を引き継いだ今の市区町村。
-- /v1/codes が旧市区町村のコードを引くのと、旧市区町村の統計を今の市区町村に組み替えるのに使う。
-- 引き継ぎ先は e_stat の municipality_names の current_area_code (廃置分合をたどった今のコード) をそのまま使い、
-- ここでは政令指定都市の区をその市にまとめるだけにする。政令指定都市になる前の編入は市の行を、
-- なった後の編入は区の行を引き継ぎ先にするので、区のままでは 2 つの粒度が混ざる。
-- 区は、区の再編 (浜松市) や分区 (北九州市) で引き継ぎ先が 1 つに決まらなくても、属する市は決まる。
-- 全国で 4,000 行ほどなので、Worker は丸ごと読む
WITH names AS (
    SELECT * FROM {{ ref('stg_e_stat_municipality_name') }}
    -- 東京都の特別区部 (13100) は 23 区をまとめた集計の行で、区域を持つ団体ではない
    WHERE city_kind <> 'district'
),
-- コードごとに最後の名前を使う (郡の区域変更などで名前だけ変わった期間がある)
latest AS (
    SELECT * FROM names
    QUALIFY row_number() OVER (PARTITION BY area_code ORDER BY valid_from DESC) = 1
),
span AS (
    SELECT
        area_code,
        min(valid_from) AS valid_from,
        CASE WHEN bool_or(valid_to IS NULL) THEN NULL ELSE max(valid_to) END AS valid_to
    FROM names
    GROUP BY area_code
),
designated AS (
    SELECT prefecture, name, area_code, local_government_code
    FROM latest
    WHERE city_kind = 'designated_city' AND valid_to IS NULL
),
-- 今のコードを、区ならその市に読み替える
current_city AS (
    SELECT l.area_code, coalesce(d.local_government_code, l.local_government_code) AS local_government_code
    FROM latest l
    LEFT JOIN designated d
        ON l.city_kind = 'ward' AND d.prefecture = l.prefecture AND d.name = l.parent_name
    WHERE l.valid_to IS NULL
)
SELECT
    l.local_government_code,
    l.area_code AS city_code,
    l.prefecture_code,
    l.prefecture,
    l.parent_name,
    l.name,
    l.city_kind,
    s.valid_from,
    s.valid_to,
    -- 区は属する市 (今の市) に、それ以外は引き継いだ今の市区町村 (区なら市) にする
    CASE WHEN l.city_kind = 'ward' THEN coalesce(c.local_government_code, d.local_government_code) ELSE c.local_government_code END
        AS current_local_government_code
FROM latest l
JOIN span s USING (area_code)
LEFT JOIN current_city c ON c.area_code = l.current_area_code
LEFT JOIN designated d
    ON l.city_kind = 'ward' AND d.prefecture = l.prefecture AND d.name = l.parent_name
ORDER BY l.local_government_code
