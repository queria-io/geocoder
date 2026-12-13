{{ config(materialized='table') }}

-- index_number の途中の表。計算はこの表で並列に行い、index_number は並べ替えて書くだけにする
-- (index_number は分けて書くために 1 スレッドで動く。dbt_project.yml)。index_number を作ったあとに消すので、公開されない

-- 照合の索引の番号。町字の表 (residential_addresses・parcel) に無い番号の点を、区域（index_area の名前）と番号と
-- 出典ごとに 1 行持つ。町字に付いた住居表示の号・街区と地番の点は、Worker が町字の表から引く。
-- 番号を振る区域の名前で引く地番、地番の親番、位置参照情報（過去の版を含む）の街区・地番がここに入る。
-- 同じ区域と番号の行は point_priorities の順（地価公示の地点で測った誤差の小さい順）に並べる。
-- 番号は「12-3」のように区切りを「-」にした形で持ち、半角カナは全角にする。
-- Worker は区域 1 つ分の行を読むので、区域の番号 (index_area の area_id) の順に並べる
-- 町字の名前と番号を振る区域の名前は index_area と同じ規則で決める (ABR の町字の行は street_address_id を持つ)
WITH town AS (
    SELECT local_government_code, street_address_id, name, numbering_name
    FROM {{ ref('index_area') }}
    WHERE street_address_id IS NOT NULL
),
parcel AS NOT MATERIALIZED (
    SELECT
        p.local_government_code,
        p.street_address_id,
        t.name,
        t.numbering_name,
        p.land_number AS number,
        p.land_number_1,
        p.land_number_2,
        p.longitude,
        p.latitude
    FROM {{ land_number_parts(ref('parcels')) }} p
    JOIN town t USING (local_government_code, street_address_id)
),
-- 番号を振る区域で引くのは、その区域で同じ番号を持つ町字が 1 つのときだけ。
-- 起番フラグと違って小字ごとに番号を振っている所（同じ番号が複数の小字にある）では引かない。
-- 区域そのものの町字（大字・町の町字）に同じ番号の地番があるときも、どちらの点か決まらないので引かない
numbering_unique AS (
    SELECT local_government_code, numbering_name, number
    FROM (
        SELECT local_government_code, numbering_name, number, street_address_id
        FROM parcel
        WHERE numbering_name IS NOT NULL
        UNION ALL
        SELECT p.local_government_code, p.name, p.number, p.street_address_id
        FROM parcel p
        SEMI JOIN (SELECT DISTINCT local_government_code, numbering_name AS name FROM town WHERE numbering_name IS NOT NULL) n
            USING (local_government_code, name)
    )
    GROUP BY local_government_code, numbering_name, number
    HAVING min(street_address_id) = max(street_address_id)
),
candidate AS (
    -- 地番を、番号を振る区域の名前でも引けるようにする (ABR)
    SELECT
        p.local_government_code,
        p.numbering_name AS area_name,
        p.number,
        'land_number' AS point_type,
        'address_br' AS source,
        p.street_address_id,
        p.longitude,
        p.latitude
    FROM parcel p
    SEMI JOIN numbering_unique u USING (local_government_code, numbering_name, number)
    WHERE p.longitude IS NOT NULL
    UNION ALL
    -- 地番の親番 (ABR)。枝番の地番の点の平均。point_candidates と同じく、
    -- 枝番の点が約 500m 以上離れて散らばる親番は使わない
    -- 同じ名前の町字が複数あるとき (京都の通り名の町字など) に、ビルドごとに町字 ID が変わらないよう min で決める
    SELECT local_government_code, name, land_number_1, 'parent_land_number', 'address_br', min(street_address_id), avg(longitude), avg(latitude)
    FROM parcel
    WHERE longitude IS NOT NULL AND land_number_2 IS NOT NULL
    GROUP BY local_government_code, name, land_number_1
    HAVING max(longitude) - min(longitude) < 0.005 AND max(latitude) - min(latitude) < 0.005
    UNION ALL
    -- 地番と地番の親番 (市区町村の地番図、登記所備付地図の筆の推定位置)。町字の名前と番号で引けるようにする
    SELECT e.local_government_code, t.name, e.land_number_1 || coalesce('-' || e.land_number_2, '') || coalesce('-' || e.land_number_3, ''),
        'land_number', e.source, e.street_address_id, e.longitude, e.latitude
    FROM {{ ref('extra_parcel') }} e
    JOIN town t USING (local_government_code, street_address_id)
    UNION ALL
    SELECT e.local_government_code, t.name, e.land_number_1, 'parent_land_number', e.source, e.street_address_id, avg(e.longitude), avg(e.latitude)
    FROM {{ ref('extra_parcel') }} e
    JOIN town t USING (local_government_code, street_address_id)
    WHERE e.land_number_2 IS NOT NULL AND NOT e.abr_parent
    GROUP BY e.source, e.local_government_code, t.name, e.land_number_1, e.street_address_id
    HAVING max(e.longitude) - min(e.longitude) < 0.005 AND max(e.latitude) - min(e.latitude) < 0.005
    UNION ALL
    -- 街区・地番の親番 (位置参照情報)。名前は位置参照情報のまま。同じ名前と番号が離れた
    -- 複数の地点にあるときは、代表フラグの行の点。住居表示の街区符号と地番の親番は同じ番号でも
    -- 別の点なので (location_reference_blocks と同じ)、分けたまま残す
    SELECT
        local_government_code,
        oaza_chome_name || coalesce(koaza_name, ''),
        {{ half_width(full_width_katakana('block_number')) }},
        CASE WHEN is_residential_address THEN 'block_number' ELSE 'parent_land_number' END,
        'nlftp',
        NULL,
        longitude,
        latitude
    FROM {{ ref('stg_nlftp_block') }}
    WHERE local_government_code IS NOT NULL
    QUALIFY row_number() OVER (
        PARTITION BY local_government_code, oaza_chome_name, koaza_name, block_number, is_residential_address
        ORDER BY is_representative DESC, latitude, longitude
    ) = 1
    UNION ALL
    -- 今の版から消えた街区・地番 (位置参照情報の過去の版)。最後に載った版の点
    SELECT
        local_government_code,
        oaza_chome_name || coalesce(koaza_name, ''),
        {{ half_width(full_width_katakana('block_number')) }},
        'history',
        'nlftp',
        NULL,
        longitude,
        latitude
    FROM {{ ref('stg_nlftp_block_history') }}
    WHERE local_government_code IS NOT NULL
        AND last_edition_year < (SELECT max(last_edition_year) FROM {{ ref('stg_nlftp_block_history') }})
)
-- 同じ区域と番号に出典が複数あれば、その全部を優先順に並べて持つ。Worker は先頭の行の点を使う。
-- 町字の表の点と合わせて 1 行に絞るのも Worker で行う (point_priorities の rank の小さいもの)
SELECT
    a.area_id,
    c.local_government_code,
    c.number,
    c.point_type,
    c.source,
    pr.rank,
    c.street_address_id,
    c.longitude,
    c.latitude
FROM candidate c
JOIN (SELECT DISTINCT area_id, local_government_code, name FROM {{ ref('index_area') }}) a
    ON a.local_government_code = c.local_government_code AND a.name = c.area_name
JOIN {{ ref('point_priorities') }} pr USING (point_type, source)
