{#- 逆引きで重なりを見る公共座標の筆の市区町村 (5 桁)。地番図のある市区町村と、その隣りの市区町村。
    町字の代表点の外接矩形を 0.1 度ずつ広げ、地番図のある市区町村のものと重なる市区町村を選ぶ。
    全国の筆の表は市区町村の順に並んでいるので、定数の IN で絞ると読むファイルと行グループを飛ばせる
    (結合の条件では飛ばせず、毎回 2 億筆の形を全部読んでいた) -#}
{% macro reverse_parcel_city_codes() %}
    {%- if not execute -%}{{ return([]) }}{%- endif -%}
    {%- set sql -%}
        WITH box AS (
            SELECT left(local_government_code, 5) AS city_code,
                min(latitude) - 0.1 AS y0, max(latitude) + 0.1 AS y1,
                min(longitude) - 0.1 AS x0, max(longitude) + 0.1 AS x1
            FROM {{ ref('towns') }}
            WHERE latitude IS NOT NULL AND longitude IS NOT NULL
            GROUP BY 1
        ),
        mapped AS (
            SELECT b.*
            FROM box b
            -- stg_municipal_chibanzu_parcel_match は ephemeral で run_query から参照できないので、同じ表を直接読む
            SEMI JOIN (SELECT DISTINCT city_code FROM municipal_chibanzu.main.parcel_match) m USING (city_code)
        )
        SELECT DISTINCT b.city_code
        FROM box b
        JOIN mapped m ON b.y0 <= m.y1 AND b.y1 >= m.y0 AND b.x0 <= m.x1 AND b.x1 >= m.x0
        ORDER BY 1
    {%- endset -%}
    {{ return(run_query(sql).columns[0].values() | list) }}
{% endmacro %}
