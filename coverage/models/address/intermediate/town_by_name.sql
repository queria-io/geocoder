{{ config(materialized='ephemeral') }}

-- 町字を名前で引く表。地番図・登記所備付地図の筆の町字 (市区町村コード 5 桁・大字と小字をつないだ名前・丁目の番号) を
-- 町字 ID に付け直す。名前は oaza_key でそろえる。
-- 名前で 1 つに決まらない町字と、地番が町字の中で 1 つに決まらない町字 (is_parcel_unique が false) は使わない
SELECT
    left(local_government_code, 5) AS city_code,
    {{ oaza_key("larger_section_town || coalesce(small_administrative_unit, '')") }} AS oaza,
    coalesce(chome_number, '') AS chome_number,
    any_value(local_government_code) AS local_government_code,
    any_value(street_address_id) AS street_address_id
FROM {{ ref('stg_geocoder_town') }}
WHERE larger_section_town IS NOT NULL AND is_parcel_unique IS NOT FALSE
GROUP BY ALL
HAVING count(*) = 1
