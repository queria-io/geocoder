-- 町字のない住所に番号がある場合、町字のある市区町村でも番号を引ける区域が必要
SELECT t.local_government_code, t.street_address_id
FROM {{ ref('towns') }} AS t
WHERE t.street_address_type = '4' AND (t.residence_count > 0 OR t.parcel_count > 0)
    AND NOT EXISTS (
        SELECT 1 FROM {{ ref('index_area') }} AS a
        WHERE a.local_government_code = t.local_government_code
            AND a.street_address_id = t.street_address_id AND a.name = ''
    )
