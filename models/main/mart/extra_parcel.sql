{{ config(materialized='ephemeral') }}

-- アドレス・ベース・レジストリ (ABR) の外から取る地番の点。出典ごとに町字 ID と地番の番号 3 つに付け直す。
-- - municipal_chiban: 市区町村が公開した地番図 (municipal_chiban)。筆の重心
-- - municipal_chibanzu: 任意座標系の登記所備付地図の筆と町字・地番で 1 対 1 に対応した市区町村の地番図の区画
--   (municipal_chibanzu の parcel_match)。区画の重心。町字と地番は登記所備付地図のもの。地番は「12-3」の形に加えて、
--   枝番が「イ」「ロ」で始まるもの (「12-イ」「12-ロ1」) も使う
-- - estimated_parcels: 任意座標系の登記所備付地図の筆を建物と道路に合わせて置いた推定位置 (estimated_parcels)。確信の持てた筆の重心。
-- 同じ筆に複数の出典があれば municipal_chiban、municipal_chibanzu、estimated_parcels の順に 1 つの出典を使う
-- どれも ABR に点のある筆とその親番には使わない (ABR の点を先にし、出典を混ぜない)
-- 町字は大字・町と小字をつないだ名前と丁目の番号で引く。名前は頭の「大字」と途中の「字」を外して比べる
-- (地番図の「松川町水原字花折」と町字の大字「松川町水原」・小字「字花折」をそろえる)。
-- 名前で 1 つに決まらない町字と、地番が町字の中で 1 つに決まらない町字は使わない。地番「12-3」は「-」で番号に分ける
WITH matched AS (
    SELECT * FROM {{ ref('extra_parcel_matched') }}
),
misaligned AS (
    SELECT * FROM {{ ref('municipal_map_misaligned') }}
)
SELECT source, local_government_code, street_address_id, land_number_1, land_number_2, land_number_3, longitude, latitude, abr_parent
FROM (
    SELECT *, CASE source WHEN 'municipal_chiban' THEN 1 WHEN 'municipal_chibanzu' THEN 2 ELSE 3 END AS source_order
    FROM matched
) m
WHERE abr_lng IS NULL
    AND NOT EXISTS (
        SELECT 1 FROM misaligned x WHERE x.source = m.source AND x.local_government_code = m.local_government_code
    )
-- 同じ筆に複数の出典があれば、municipal_chiban、municipal_chibanzu、estimated_parcels の順で最初の出典の行だけを使う
QUALIFY source_order = min(source_order) OVER (
    PARTITION BY local_government_code, street_address_id, land_number_1, land_number_2, land_number_3
)
