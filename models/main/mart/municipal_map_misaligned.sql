{{ config(materialized='ephemeral') }}

-- 地番図の座標系の取り違えを防ぐ。ABR にも点のある筆で、地番図の重心と ABR の点の距離 (m) の中央値が
-- 30m を超える市区町村の地番図 (municipal_chiban・municipal_chibanzu) は使わない
-- extra_parcel と reverse_parcels が読む
SELECT source, local_government_code
FROM {{ ref('extra_parcel_matched') }}
WHERE source IN ('municipal_chiban', 'municipal_chibanzu') AND abr_lng IS NOT NULL
GROUP BY source, local_government_code
HAVING median(
    111320 * sqrt(power(latitude - abr_lat, 2) + power((longitude - abr_lng) * cos(radians(latitude)), 2))
) > 30
