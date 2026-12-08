{{ config(materialized='table') }}

-- 住所ごとの点の候補。出典ごとに 1 行。住所は町字・住所の仕組み (rsdt は住居表示、parcel は地番)・
-- 番号 3 つで決まる。座標のある行だけ (地番 2 億行の大半は座標が無く、入れると Sync のメモリに収まらない)。
-- 既定の点は address_point で選ぶ
WITH town AS (
    SELECT lg_code, machiaza_id, koaza, wake_num_flg, numbering_id, parcel_unique FROM {{ ref('town') }}
),
-- 小字ごとに地番を振った大字・町でも、ABR が大字・町の町字に直接付けている地番の番号は大字・町で一意。
-- ただし同じ大字・町の起番の小字にも同じ番号があれば、どちらか決まらないので使わない
oaza_parcel AS (
    SELECT DISTINCT p.lg_code, p.machiaza_id, p.prc_num1
    FROM {{ ref('parcel') }} p
    JOIN town t USING (lg_code, machiaza_id)
    WHERE NOT t.parcel_unique AND t.koaza IS NULL
),
-- 推定位置の筆。地番「12-3」を番号 3 つに分け、丁目 (「２丁目」) を数字にする
estimated AS (
    SELECT
        city_code,
        regexp_replace(oaza, '^大字', '') AS oaza,
        coalesce(CAST(TRY_CAST(regexp_extract(translate(chome, '０１２３４５６７８９', '0123456789'), '^([0-9]+)', 1) AS INTEGER) AS VARCHAR), '') AS chome_number,
        nullif(split_part(chiban, '-', 1), '') AS prc_num1,
        nullif(split_part(chiban, '-', 2), '') AS prc_num2,
        nullif(split_part(chiban, '-', 3), '') AS prc_num3,
        lng,
        lat
    FROM {{ ref('stg_estimated_parcels_parcel') }}
    WHERE chiban IS NOT NULL
),
-- 大字・町と丁目の名前で 1 つに決まる町字 (小字の無い町字)
estimated_town AS (
    SELECT left(t.lg_code, 5) AS city_code, t.oaza_cho AS oaza, coalesce(t.chome_number, '') AS chome_number,
        any_value(t.lg_code) AS lg_code, any_value(t.machiaza_id) AS machiaza_id
    FROM {{ ref('town') }} t
    WHERE t.koaza IS NULL AND t.oaza_cho IS NOT NULL
    GROUP BY ALL
    HAVING count(*) = 1
),
koaza_parcel AS (
    SELECT DISTINCT p.lg_code, left(p.machiaza_id, 4) || '000' AS oaza_id, p.prc_num1
    FROM {{ ref('parcel') }} p
    JOIN town t USING (lg_code, machiaza_id)
    WHERE t.koaza IS NOT NULL AND t.wake_num_flg = '1'
)
SELECT * FROM (
    -- 住居表示の号と街区 (アドレス・ベース・レジストリ)
    SELECT
        lg_code,
        machiaza_id,
        'rsdt' AS system,
        blk_num AS num1,
        rsdt_num AS num2,
        rsdt_num2 AS num3,
        CASE WHEN rsdt_id IS NULL THEN 'block' ELSE 'rsdt' END AS point_type,
        'abr' AS source,
        lng,
        lat
    FROM {{ ref('rsdtdsp') }}
    UNION ALL
    -- 地番 (アドレス・ベース・レジストリ)
    SELECT lg_code, machiaza_id, 'parcel', prc_num1, prc_num2, prc_num3, 'parcel', 'abr', lng, lat
    FROM {{ ref('parcel') }}
    WHERE lng IS NOT NULL
    UNION ALL
    -- 地番の親番 (アドレス・ベース・レジストリ)。枝番の付いた地番 (「5094-1」「5094-2」) だけがあり、
    -- 親番そのもの (「5094」) の地番が無い住所のために、枝番の地番の点の平均を親番の点とする。
    -- 親番の地番に点があれば、point_priority の順でそちらが選ばれる。枝番の点が約 500m 以上
    -- 離れて散らばる親番は、平均がどの筆からも遠くなりうるので使わない
    SELECT lg_code, machiaza_id, 'parcel', prc_num1, NULL, NULL, 'parcel_parent', 'abr', avg(lng), avg(lat)
    FROM {{ ref('parcel') }}
    WHERE lng IS NOT NULL AND prc_num2 IS NOT NULL
    GROUP BY lg_code, machiaza_id, prc_num1
    HAVING max(lng) - min(lng) < 0.005 AND max(lat) - min(lat) < 0.005
    UNION ALL
    -- 地番 (登記所備付地図の筆の推定位置)。任意座標系の地図の筆を建物と道路に合わせて置き、確信の持てた筆の重心。
    -- 町字は大字・町の名前 (頭の「大字」を外す) と丁目の番号で引く。小字ごとに地番を振った町字は名前で決まらないので使わない
    SELECT t.lg_code, t.machiaza_id, 'parcel', e.prc_num1, e.prc_num2, e.prc_num3, 'parcel', 'estimated', e.lng, e.lat
    FROM estimated e
    JOIN estimated_town t USING (city_code, oaza, chome_number)
    UNION ALL
    -- 地番の親番 (登記所備付地図の筆の推定位置)。アドレス・ベース・レジストリの親番と同じく枝番の筆の重心の平均
    SELECT t.lg_code, t.machiaza_id, 'parcel', e.prc_num1, NULL, NULL, 'parcel_parent', 'estimated', avg(e.lng), avg(e.lat)
    FROM estimated e
    JOIN estimated_town t USING (city_code, oaza, chome_number)
    WHERE e.prc_num2 IS NOT NULL
    GROUP BY t.lg_code, t.machiaza_id, e.prc_num1
    HAVING max(e.lng) - min(e.lng) < 0.005 AND max(e.lat) - min(e.lat) < 0.005
    UNION ALL
    -- 住居表示の街区 (街区レベル位置参照情報)
    SELECT lg_code, machiaza_id, 'rsdt', block_number, NULL, NULL, 'block', 'isj', lng, lat
    FROM {{ ref('isj_block') }}
    WHERE is_residential_address
    UNION ALL
    -- 地番の親番 (街区レベル位置参照情報)。地番が振られた区域の町字に付け直す。
    -- 小字ごとに地番を振った大字・町に付いた点は、その番号が大字・町に直接付いた地番にだけあるときに使う
    SELECT b.lg_code, t.numbering_id, 'parcel', b.block_number, NULL, NULL, 'parcel_parent', 'isj', b.lng, b.lat
    FROM {{ ref('isj_block') }} b
    JOIN town t USING (lg_code, machiaza_id)
    LEFT JOIN oaza_parcel o
        ON o.lg_code = b.lg_code AND o.machiaza_id = b.machiaza_id AND o.prc_num1 = b.block_number
    LEFT JOIN koaza_parcel k
        ON k.lg_code = b.lg_code AND k.oaza_id = b.machiaza_id AND k.prc_num1 = b.block_number
    WHERE NOT b.is_residential_address
        AND (t.parcel_unique OR (o.prc_num1 IS NOT NULL AND k.prc_num1 IS NULL))
)
