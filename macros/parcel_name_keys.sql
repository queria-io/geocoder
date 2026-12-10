-- 地番図・登記所備付地図の筆を町字と地番に付け直すときの名前のそろえ方。extra_parcel と parcel_coverages で同じ規則にする

-- 大字・町 (と小字) の名前。頭の「大字」と途中の「字」を外し、「頰」を「頬」にそろえる
-- (地番図の「松川町水原字花折」と町字の大字「松川町水原」・小字「字花折」をそろえる)
{% macro oaza_key(col) -%}
translate(replace(regexp_replace({{ half_width(col) }}, '^大字', ''), '字', ''), '頰', '頬')
{%- endmacro %}

-- 地番を「12-3」の形にする。「12番3」「12番」は「12-3」「12」に読み、半角の「ｲ」「ﾛ」は全角にする
{% macro land_number_text(col) -%}
regexp_replace(replace(translate({{ half_width(col) }}, 'ｲﾛ', 'イロ'), '番', '-'), '-$', '')
{%- endmacro %}
