{{ config(materialized='incremental', incremental_strategy='replace_partitions') }}

-- 市区町村名を書かない住所 (「霞が関1-3-1」「本町1-2」) から、その住所を持つ市区町村を引く索引。
-- 町字ごとに 1 行で、大字・町の名前 (頭の「大字」を外し、「ヶ」を「ケ」にそろえる)、丁目の番号 (「5丁目」の 5)、
-- 小字の名前 (頭の「字」を外す) と、その町字にある番号の一覧を持つ。番号は住居表示の街区符号、地番の本番、
-- 位置参照情報の街区・地番の番号。ジオコーダーは、住所に書かれた小字・丁目・番号のうち実在するものが最も多い
-- 市区町村を候補にする。
-- ジオコーダーは住所の頭 2 文字 (name_key) で行グループを絞って読むので、その順に並べる。1 文字の町名 (「栄」) は
-- name_key もその 1 文字になる。
-- ファイルは name_bucket (name_key の 1 文字目の文字コードを 64 で割った余り) ごとに分ける。Worker も同じ式で
-- 読むファイルを決める
WITH town AS (
    SELECT
        local_government_code,
        street_address_id,
        replace(replace(regexp_replace(larger_section_town, '^大字', ''), 'ヶ', 'ケ'), 'ヵ', 'ケ') AS name,
        {{ chome_number('chome') }} AS chome,
        nullif(replace(replace(regexp_replace(small_administrative_unit, '^字', ''), 'ヶ', 'ケ'), 'ヵ', 'ケ'), '') AS small_administrative_unit
    FROM {{ ref('towns') }}
    WHERE larger_section_town IS NOT NULL
),
number AS (
    SELECT DISTINCT local_government_code, street_address_id, n
    FROM (
        SELECT local_government_code, street_address_id, TRY_CAST(block_number AS INTEGER) AS n FROM {{ ref('blocks') }}
        UNION ALL
        SELECT left(street_address_code, 6), substr(street_address_code, 7), TRY_CAST(land_number_1 AS INTEGER) FROM {{ land_number_parts(ref('parcels')) }}
        UNION ALL
        SELECT left(street_address_code, 6), substr(street_address_code, 7), TRY_CAST(block_number AS INTEGER) FROM {{ ref('location_reference_blocks') }}
    )
    WHERE n IS NOT NULL
),
numbers AS (
    SELECT local_government_code, street_address_id, list(n ORDER BY n) AS numbers
    FROM number
    GROUP BY local_government_code, street_address_id
)
SELECT
    left(t.name, 2) AS name_key,
    unicode(t.name) % 64 AS name_bucket,
    t.name,
    t.local_government_code,
    t.chome,
    t.small_administrative_unit,
    n.numbers
FROM town t
LEFT JOIN numbers n USING (local_government_code, street_address_id)
WHERE length(t.name) >= 1
ORDER BY name_key, t.name, t.local_government_code, t.chome, t.small_administrative_unit
