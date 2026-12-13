{{ config(materialized='table') }}

-- index_area の途中の表。計算はこの表で並列に行い、index_area は並べ替えて書くだけにする
-- (index_area は分けて書くために 1 スレッドで動く。dbt_project.yml)。index_area を作ったあとに消すので、公開されない

-- 照合の索引の区域。住所の名前の部分（大字・町、丁目、小字）を、出典の名前のまま 1 行ずつ持つ。
-- Worker は市区町村 1 つ分の行を読み、住所と同じ正規化を名前に当てて最長一致で引く。
-- 番号は index_number を区域の番号 (area_id) で引く。区域の点は、番号まで読めなかったときに返す点
-- 大字・町の無い町字 (町字の無い市区町村の町字と、市区町村のすぐ下の小字) も入れる。大字・町の名前は空として扱い、
-- 町字の無い市区町村の町字は名前の無い区域になる (住所の市区町村名のすぐ後ろの番号をこの区域で引く)。
-- 大字・町のある市区町村では、小字から名前の無い区域を作らない (どの住所の頭にも当たってしまうため)
WITH town AS (
    SELECT
        * REPLACE (coalesce(larger_section_town, '') AS larger_section_town),
        -- 大字・町の無い市区町村か。こうした市区町村だけ、小字の地番を市区町村 (名前の無い区域) で振る
        NOT bool_or(larger_section_town IS NOT NULL) OVER (PARTITION BY local_government_code) AS no_oaza_city
    FROM {{ ref('towns') }}
),
abr AS (
    -- 京都の通り名の町字は、小字の欄に通り名を書く。区域の名前には入れない
    SELECT
        local_government_code,
        street_address_id,
        larger_section_town || coalesce(chome, '') || CASE WHEN is_kyoto_street THEN '' ELSE coalesce(small_administrative_unit, '') END AS name,
        -- 起番でない小字の地番は、大字・町（丁目まで）の区域で振られている
        CASE
            WHEN small_administrative_unit IS NOT NULL AND NOT is_kyoto_street AND land_numbering IS DISTINCT FROM 'here' AND (larger_section_town <> '' OR no_oaza_city)
            THEN larger_section_town || coalesce(chome, '')
        END AS numbering_name,
        point_level = 'town' AS has_own_point,
        longitude,
        latitude
    FROM town
    -- 大字・町があっても、町字のない住所に住居表示や地番が登録されていれば、名前の無い区域から番号を引く
    WHERE larger_section_town <> '' OR chome IS NOT NULL OR (small_administrative_unit IS NOT NULL AND NOT is_kyoto_street) OR no_oaza_city
        OR (street_address_type = '4' AND (residence_count > 0 OR parcel_count > 0))
),
-- 丁目に分かれた大字・町は、丁目を省いた名前 (「学園南」) も区域にする。町字 ID は大字・町の頭 4 桁に 000 を付けたもの、
-- 点は丁目の町字の点の平均。ABR に大字・町そのものの行があれば、そちらを使う。
-- 同じ市区町村に同じ名前の大字・町が 2 つ以上あれば、どちらか決まらないので区域にしない
oaza AS (
    SELECT
        local_government_code,
        min(left(street_address_id, 4)) || '000' AS street_address_id,
        larger_section_town AS name,
        NULL AS numbering_name,
        false AS has_own_point,
        avg(longitude) AS longitude,
        avg(latitude) AS latitude
    FROM town
    -- 大字・町の無い丁目から、丁目を省いた名前の無い区域を作らない
    WHERE chome IS NOT NULL AND larger_section_town <> ''
    GROUP BY local_government_code, larger_section_town
    HAVING count(DISTINCT left(street_address_id, 4)) = 1
),
-- ABR に町字の行が無い大字・町（丁目まで）も区域にする。点はその下の町字の点の平均
parent AS (
    SELECT
        local_government_code,
        NULL AS street_address_id,
        larger_section_town || coalesce(chome, '') AS name,
        NULL AS numbering_name,
        false AS has_own_point,
        avg(longitude) AS longitude,
        avg(latitude) AS latitude
    FROM town
    -- 大字・町のある市区町村では、そのすぐ下の小字から名前の無い区域を作らない
    WHERE small_administrative_unit IS NOT NULL AND NOT is_kyoto_street AND (larger_section_town <> '' OR no_oaza_city)
    GROUP BY local_government_code, larger_section_town || coalesce(chome, '')
),
-- 位置参照情報（過去の版を含む）にだけある名前も区域にする。点は持たず、番号の点だけを引く
isj AS (
    SELECT DISTINCT local_government_code, oaza_chome_name || coalesce(koaza_name, '') AS name
    FROM {{ ref('stg_nlftp_block') }}
    WHERE local_government_code IS NOT NULL
    UNION
    SELECT DISTINCT local_government_code, oaza_chome_name || coalesce(koaza_name, '') AS name
    FROM {{ ref('stg_nlftp_block_history') }}
    WHERE local_government_code IS NOT NULL
)
-- area_id は区域の名前ごとの番号。index_number はこの番号で区域を指す (名前の文字列より並べ替えが軽い)
SELECT dense_rank() OVER (ORDER BY local_government_code, name) AS area_id, *, left(local_government_code, 2) AS prefecture_code FROM (
    SELECT * FROM abr
    UNION ALL
    SELECT o.* FROM oaza o ANTI JOIN abr a USING (local_government_code, name)
    UNION ALL
    SELECT p.* FROM parent p ANTI JOIN abr a USING (local_government_code, name) ANTI JOIN oaza o USING (local_government_code, name)
    UNION ALL
    SELECT i.local_government_code, NULL, i.name, NULL, false, NULL, NULL
    FROM isj i
    ANTI JOIN abr a USING (local_government_code, name)
    ANTI JOIN parent p USING (local_government_code, name)
    ANTI JOIN oaza o USING (local_government_code, name)
)
