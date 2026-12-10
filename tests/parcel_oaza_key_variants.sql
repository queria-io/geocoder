-- 地番図と ABR の町字表は異体字を含む表記でも同じ結合キーを持つ
SELECT '日野田頰町' AS town
WHERE {{ oaza_key("'日野田頰町'") }} IS DISTINCT FROM {{ oaza_key("'日野田頬町'") }}
   OR {{ oaza_key("'日野田頬町'") }} IS DISTINCT FROM '日野田頬町'
