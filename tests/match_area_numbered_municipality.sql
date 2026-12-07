-- 町字のない住所に番号がある場合、町字のある市区町村でも番号を引ける区域が必要
SELECT t.lg_code, t.machiaza_id
FROM {{ ref('town') }} AS t
WHERE t.machiaza_type = '4' AND (t.rsdtdsp_count > 0 OR t.parcel_count > 0)
    AND NOT EXISTS (
        SELECT 1 FROM {{ ref('match_area') }} AS a
        WHERE a.lg_code = t.lg_code AND a.machiaza_id = t.machiaza_id AND a.name = ''
    )
