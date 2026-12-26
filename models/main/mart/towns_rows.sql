{{ config(materialized='table') }}

-- towns の途中の表。計算はこの表で並列に行い、towns は並べ替えて書くだけにする
-- (towns は分けて書くために 1 スレッドで動く。dbt_project.yml)。towns を作ったあとに消すので、公開されない

-- 町字ごとの名前・別名・代表点と、代表点が入る国勢調査の小地域。
-- local_government_code で絞って読むので、その順に並べる
WITH town AS (
    SELECT
        *,
        -- 一部だけ住居表示を実施した町字は、同じ町字 ID に住居表示 ('1') と地番 ('0') の
        -- 2 行がある (約 1,200 組、ほかの列は同じ)。1 行にまとめ、地番の住所もあることを残す
        count(DISTINCT displayed_address_flag) OVER (PARTITION BY local_government_code, street_address_id) > 1 AS has_land_numbers,
        -- 位置参照情報の大字・町丁目と突き合わせる名前 (頭の「大字」を外し、数字は漢数字)。
        -- 頭の「大字」は ABR と位置参照情報のどちらにも、書く所と書かない所があるので両方で外す
        {{ kanji_numerals("regexp_replace(larger_section_town, '^大字', '') || coalesce(chome, '')") }} AS isj_name
    FROM {{ ref('stg_address_br_town') }}
    -- 状態フラグ 3 は存在しない町字
    WHERE confirmation_status_code <> '3'
    QUALIFY row_number() OVER (
        PARTITION BY local_government_code, street_address_id ORDER BY displayed_address_flag DESC, effective_date DESC NULLS LAST
    ) = 1
),
-- 同じ大字・町に丁目のある行が 1 つでもあれば、その大字・町は丁目を持つ
oaza_has_chome AS (
    SELECT DISTINCT local_government_code, larger_section_town FROM town WHERE chome IS NOT NULL
),
-- 町字 ID の頭 4 桁が大字・町、末尾 3 桁が丁目・小字。代表点の無い小字 (大半がそう) は、
-- 同じ大字・町 (末尾 000) の代表点を使う
-- 大字・町の行に代表点が無い (または行が無い) ときは、同じ大字・町の小字などの代表点の平均を使う。
-- 頭 4 桁が 0000 の町字は大字・町を持たない小字で、互いに離れた場所にあるので平均しない
oaza_mean AS (
    SELECT
        local_government_code,
        left(street_address_id, 4) AS oaza_id,
        ST_Point(avg(ST_X(geometry)), avg(ST_Y(geometry))) AS geometry
    FROM town
    WHERE geometry IS NOT NULL AND left(street_address_id, 4) <> '0000'
    GROUP BY local_government_code, left(street_address_id, 4)
),
-- 大字・町にも小字にも代表点が無いときは、位置参照情報の大字・町丁目の点を名前で当てる。
-- 同じ市区町村に同じ名前が 2 つ以上あるものは、どちらか決まらないので使わない
isj_oaza AS (
    SELECT
        local_government_code,
        {{ kanji_numerals("regexp_replace(oaza_chome_name, '^大字', '')") }} AS name,
        ST_Point(any_value(longitude), any_value(latitude)) AS geometry
    FROM {{ ref('stg_nlftp_oaza') }}
    GROUP BY ALL
    HAVING count(*) = 1
),
-- それも無いときは、その町字の地番 (ABR) と街区・地番の親番 (位置参照情報) の点の平均を使う。
-- 町字に無ければ、同じ大字・町の町字の点の平均を使う (「侍浜町横沼」は小字「第9地割」などにだけ地番の点がある)。
-- 町字まで照合できた住所が、市区町村の点まで落ちないようにする
address_points AS (
    SELECT local_government_code, street_address_id, longitude, latitude FROM {{ ref('parcels') }} WHERE longitude IS NOT NULL
    UNION ALL
    SELECT local_government_code, street_address_id, longitude, latitude FROM {{ ref('location_reference_blocks') }}
),
address_mean AS (
    SELECT local_government_code, street_address_id, ST_Point(avg(longitude), avg(latitude)) AS geometry
    FROM address_points
    GROUP BY local_government_code, street_address_id
),
oaza_address_mean AS (
    SELECT local_government_code, left(street_address_id, 4) AS oaza_id, ST_Point(avg(longitude), avg(latitude)) AS geometry
    FROM address_points
    WHERE left(street_address_id, 4) <> '0000'
    GROUP BY local_government_code, left(street_address_id, 4)
),
located AS (
    SELECT
        t.*,
        coalesce(t.geometry, p.geometry, m.geometry, i.geometry, a.geometry, ao.geometry) AS point,
        CASE
            WHEN t.geometry IS NOT NULL THEN 'town'
            WHEN p.geometry IS NOT NULL THEN 'parent_town'
            WHEN m.geometry IS NOT NULL THEN 'oaza_mean'
            WHEN i.geometry IS NOT NULL THEN 'isj_oaza'
            WHEN a.geometry IS NOT NULL THEN 'address_mean'
            WHEN ao.geometry IS NOT NULL THEN 'oaza_address_mean'
        END AS point_level
    -- ON に左の表だけを見る条件 (t.geometry IS NULL など) を入れない。入れると DuckDB がハッシュ結合を
    -- 使えず、町字どうしの総当たりになる。代表点がある町字は coalesce と CASE が先に t.geometry を採る
    FROM town t
    LEFT JOIN town p
        ON p.local_government_code = t.local_government_code
        AND p.street_address_id = left(t.street_address_id, 4) || '000'
    LEFT JOIN oaza_mean m
        ON m.local_government_code = t.local_government_code
        AND m.oaza_id = left(t.street_address_id, 4)
    LEFT JOIN isj_oaza i
        ON i.local_government_code = t.local_government_code
        AND i.name = t.isj_name
    LEFT JOIN address_mean a
        ON a.local_government_code = t.local_government_code
        AND a.street_address_id = t.street_address_id
    LEFT JOIN oaza_address_mean ao
        ON ao.local_government_code = t.local_government_code
        AND ao.oaza_id = left(t.street_address_id, 4)
),
-- 住居表示の住所の数。番・号の段は、これが 0 の町字では住居表示の表を読まない
residence_count AS (
    SELECT local_government_code, street_address_id, count(*) AS residence_count
    FROM {{ ref('residential_addresses') }}
    GROUP BY local_government_code, street_address_id
),
-- 地番の数。地番の段は、これが 0 の町字では地番の表を読まない
parcel_count AS (
    SELECT local_government_code, street_address_id, count(*) AS parcel_count
    FROM {{ ref('parcels') }}
    GROUP BY local_government_code, street_address_id
),
-- 地番が振られる区域 (起番フラグ 1) が小字の大字・町。小字を省いた地番の住所は、この大字では
-- どの小字の地番か決まらない
koaza_numbered AS (
    SELECT DISTINCT local_government_code, left(street_address_id, 4) AS oaza_id
    FROM town
    WHERE small_administrative_unit IS NOT NULL AND land_numbering = 'here'
),
-- 地番を探す区域の町字。小字が起番でなければ地番は大字・町で振られているので、大字・町の町字 ID にする。
-- 地番の点の表は、町字そのものと、この区域の町字の両方で引く
numbering AS (
    SELECT
        t.local_government_code,
        t.street_address_id,
        CASE
            WHEN t.small_administrative_unit IS NOT NULL AND t.land_numbering IS DISTINCT FROM 'here' AND p.street_address_id IS NOT NULL THEN p.street_address_id
            ELSE t.street_address_id
        END AS land_numbering_street_address_id
    FROM town t
    LEFT JOIN town p
        ON p.local_government_code = t.local_government_code
        AND p.street_address_id = left(t.street_address_id, 4) || '000'
),
-- 区域の町字の中で地番が一意か。起番の小字か、起番の小字を持たない大字・町なら一意。
-- 大字・町と小字の両方が起番の所 (柏市藤心など) は、大字・町の番号が小字の番号と重なりうるので一意としない
numbering_area AS (
    SELECT
        n.local_government_code,
        n.street_address_id,
        n.land_numbering_street_address_id,
        (a.small_administrative_unit IS NOT NULL AND a.land_numbering = 'here') OR k.oaza_id IS NULL AS is_parcel_unique
    FROM numbering n
    JOIN town a ON a.local_government_code = n.local_government_code AND a.street_address_id = n.land_numbering_street_address_id
    LEFT JOIN koaza_numbered k ON k.local_government_code = n.local_government_code AND k.oaza_id = left(n.land_numbering_street_address_id, 4)
),
small_area AS (
    SELECT CAST(small_area_code AS VARCHAR) AS small_area_code, geometry FROM {{ ref('stg_e_stat_small_area') }}
),
-- ABR の町字マスタは多くの町字で郵便番号が空なので、japan_address_code の町字と郵便番号の対応で補う。
-- 町域名が一致したもの (name)、町域が細分されていて全部同じ番号のもの (sub)、ABR の番号 (abr) だけを使い、
-- 町字 1 つに番号が 1 つに決まるものに限る。町域名の前方一致 (prefix) と市区町村全体の番号 (city) は使わない
postal AS (
    SELECT local_government_code, street_address_id, any_value(postal_code) AS postal_code
    FROM {{ ref('stg_japan_address_code_town_postal_code') }}
    WHERE match_type IN ('abr', 'name', 'sub')
    GROUP BY local_government_code, street_address_id
    HAVING count(DISTINCT postal_code) = 1
)
SELECT
    t.local_government_code,
    t.street_address_id,
    t.street_address_type,
    t.prefecture,
    {{ half_width('t.county') }} AS county,
    {{ half_width('t.city') }} AS city,
    {{ half_width('t.ward') }} AS ward,
    {{ half_width('t.larger_section_town') }} AS larger_section_town,
    {{ half_width('t.chome') }} AS chome,
    {{ half_width('t.small_administrative_unit') }} AS small_administrative_unit,
    t.small_administrative_unit_common_name_code = '2' AS is_kyoto_street,
    {{ half_width('t.street_address_qualifier') }} AS street_address_qualifier,
    t.chome IS NOT NULL OR t.larger_section_town LIKE '%丁目' OR h.larger_section_town IS NOT NULL AS has_chome,
    coalesce(c.residence_count, 0)::INTEGER AS residence_count,
    coalesce(pc.parcel_count, 0)::INTEGER AS parcel_count,
    t.larger_section_town_alias,
    t.small_administrative_unit_alias,
    t.displayed_address_flag,
    t.has_land_numbers,
    t.land_numbering,
    na.land_numbering_street_address_id,
    na.is_parcel_unique,
    coalesce(t.postal_code, z.postal_code) AS postal_code,
    t.effective_date,
    ST_X(t.point) AS longitude,
    ST_Y(t.point) AS latitude,
    t.point_level,
    s.small_area_code,
    left(t.local_government_code, 2) AS prefecture_code,
    t.prefecture_en,
    t.county_en,
    t.city_en,
    t.ward_en,
    -- The registry has no romaji for about a fifth of the oaza and most small_administrative_unit. Those are written from the reading
    coalesce(t.larger_section_town_en, {{ kana_romaji('t.larger_section_town_kana', 't.larger_section_town') }}) AS larger_section_town_en,
    t.chome_number,
    coalesce(t.small_administrative_unit_en, {{ kana_romaji('t.small_administrative_unit_kana', 't.small_administrative_unit') }}) AS small_administrative_unit_en,
    (t.larger_section_town_en IS NULL AND t.larger_section_town_kana IS NOT NULL)
        OR (t.small_administrative_unit_en IS NULL AND t.small_administrative_unit_kana IS NOT NULL) AS en_from_kana
FROM located t
LEFT JOIN oaza_has_chome h ON h.local_government_code = t.local_government_code AND h.larger_section_town = t.larger_section_town
LEFT JOIN residence_count c ON c.local_government_code = t.local_government_code AND c.street_address_id = t.street_address_id
LEFT JOIN parcel_count pc ON pc.local_government_code = t.local_government_code AND pc.street_address_id = t.street_address_id
LEFT JOIN numbering_area na ON na.local_government_code = t.local_government_code AND na.street_address_id = t.street_address_id
LEFT JOIN postal z ON z.local_government_code = t.local_government_code AND z.street_address_id = t.street_address_id
LEFT JOIN small_area s ON ST_Contains(s.geometry, t.point)
-- 境界が重なる場所では代表点が 2 つの小地域に入る。町字 1 行に 1 つだけ残す
QUALIFY row_number() OVER (PARTITION BY t.local_government_code, t.street_address_id ORDER BY s.small_area_code) = 1
