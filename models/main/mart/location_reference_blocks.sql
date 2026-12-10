{{ config(materialized='table') }}

-- 国交省の街区レベル位置参照情報の点を ABR の町字に付けた表。ABR に座標の無い地番の住所で、
-- 親番 (「28番地10」の「28」) の点を返すのに使う。住居表示の地域の行 (街区符号) も残す。
-- 町字は、大字・町丁目と小字をつないだ名前で突き合わせる。位置参照情報と ABR で大字・町と小字の区切りが
-- 違っても (ABR の「新里町丁」と位置参照情報の「新里町」「丁」、ABR の「西枇杷島町」「養和」と位置参照情報の
-- 「西枇杷島町養和」) 同じ名前になる。名前は両側とも次の形にそろえる。
-- - 大字・町の頭の「大字」「字」と、小字の頭の「字」「小字」を外す (ABR は「大字頃藤」「字イサノ」と書くことがある)
-- - 1〜99 の数字を漢数字にする (ABR の「東9条」「3丁」「16地割」、位置参照情報の「東九条」「三丁」「十六地割」)
-- そろえたことで同じ名前の町字が複数当たるときは、そろえる前の名前まで一致する町字を優先する。
-- 位置参照情報の小字が ABR に無い地番の親番の行は、大字・町の町字に付ける。
-- ジオコーダーは町字 1 つ分だけ読むので street_address_code の順に並べる
WITH town AS (
    SELECT DISTINCT
        local_government_code,
        street_address_id,
        {{ kanji_numerals("regexp_replace(larger_section_town, '^大?字', '') || coalesce(chome, '')") }} AS name,
        {{ kanji_numerals("regexp_replace(small_administrative_unit, '^小?字', '')") }} AS small_administrative_unit,
        larger_section_town || coalesce({{ chome_kanji('chome') }}, '') AS raw_name,
        small_administrative_unit AS raw_koaza
    FROM {{ ref('stg_address_br_town') }}
    WHERE confirmation_status_code <> '3' AND larger_section_town IS NOT NULL
),
block AS (
    -- 番号に全角の数字が混じる行がある (「２１」)。ジオコーダーは半角で引くのでそろえる
    SELECT
        local_government_code,
        {{ kanji_numerals("regexp_replace(oaza_chome_name, '^大?字', '')") }} AS oaza_chome_name,
        {{ kanji_numerals("regexp_replace(koaza_name, '^小?字', '')") }} AS koaza_name,
        oaza_chome_name AS raw_name,
        koaza_name AS raw_koaza,
        translate(block_number, '０１２３４５６７８９', '0123456789') AS block_number,
        is_residential_address,
        longitude,
        latitude
    FROM {{ ref('stg_nlftp_block') }}
    -- 同じ番号が離れた地点に分かれて入るものは、代表の 1 行だけ使う
    WHERE is_representative
),
full_name AS (
    SELECT *, name || coalesce(small_administrative_unit, '') AS full_name FROM town
),
-- 大字・町丁目と小字をつないだ名前で付ける。位置参照情報の小字を ABR の大字・町の名前の一部として付けるのは、
-- 位置参照情報の大字・町が ABR に無いときだけ (「中」＋小字「島」を、ABR に「中」があるのに大字・町「中島」に付けない)
by_full_name AS (
    SELECT
        b.*,
        t.street_address_id,
        row_number() OVER (
            PARTITION BY b.local_government_code, b.oaza_chome_name, b.koaza_name, b.block_number, b.is_residential_address
            ORDER BY (t.raw_name = b.raw_name AND t.raw_koaza IS NOT DISTINCT FROM b.raw_koaza) DESC, t.street_address_id
        ) AS rank
    FROM block b
    JOIN full_name t
        ON t.local_government_code = b.local_government_code
        AND t.full_name = b.oaza_chome_name || coalesce(b.koaza_name, '')
    WHERE b.koaza_name IS NULL
        OR t.small_administrative_unit IS NOT NULL
        OR NOT EXISTS (
            SELECT 1 FROM town o
            WHERE o.local_government_code = b.local_government_code AND o.name = b.oaza_chome_name AND o.small_administrative_unit IS NULL
        )
),
-- 小字が ABR に無い地番の親番の行 (ABR が大字・町だけを持つ「篠ノ井二ツ柳」に、位置参照情報が小字「大当」を
-- 付けている)。住居表示の街区符号の行は含めない (大字・町の中で番号が一意かを point_candidates で見ないため)
koaza_missing AS (
    SELECT b.*
    FROM block b
    WHERE b.koaza_name IS NOT NULL
        AND NOT b.is_residential_address
        AND NOT EXISTS (
            SELECT 1 FROM by_full_name f
            WHERE f.local_government_code = b.local_government_code
                AND f.oaza_chome_name = b.oaza_chome_name
                AND f.koaza_name = b.koaza_name
                AND f.block_number = b.block_number
                AND f.is_residential_address = b.is_residential_address
        )
),
matched AS (
    SELECT * EXCLUDE (raw_name, raw_koaza) FROM by_full_name
    UNION ALL
    -- 小字が ABR に無い行は、大字・町の町字に付ける。ただし同じ大字・町の同じ番号が別の小字にもあれば、
    -- どの小字の点か決まらないので、下の QUALIFY で使わない。大字・町の中で地番が一意かどうかは
    -- point_candidates が town.is_parcel_unique で見る
    SELECT
        b.* EXCLUDE (raw_name, raw_koaza),
        t.street_address_id,
        row_number() OVER (
            PARTITION BY b.local_government_code, b.oaza_chome_name, b.koaza_name, b.block_number, b.is_residential_address
            ORDER BY (t.raw_name = b.raw_name) DESC, t.street_address_id
        ) AS rank
    FROM koaza_missing b
    JOIN town t
        ON t.local_government_code = b.local_government_code AND t.name = b.oaza_chome_name AND t.small_administrative_unit IS NULL
)
SELECT
    local_government_code || street_address_id AS street_address_code,
    local_government_code,
    street_address_id,
    block_number,
    is_residential_address,
    longitude,
    latitude
FROM matched
WHERE rank = 1
-- 同じ町字・番号・種類の行は 1 行に絞る。小字の無い行があればそれを使う。
-- 小字の無い行が無く、別々の小字の行が残れば、どれか決まらないので使わない。
-- 住居表示の街区符号と地番の親番は同じ番号でも別の点なので、分けたまま残す
WINDOW w AS (
    PARTITION BY local_government_code, street_address_id, block_number, is_residential_address ORDER BY koaza_name NULLS FIRST
    ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING
)
QUALIFY row_number() OVER w = 1
    AND (
        bool_or(koaza_name IS NULL) OVER w
        OR min(koaza_name) OVER w = max(koaza_name) OVER w
    )
ORDER BY street_address_code, block_number
