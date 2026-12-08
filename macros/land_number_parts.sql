{#- 地番の表 (land_number は「45-11」の 1 列) に、本番・枝番・枝番の枝番の列を足して読む -#}
{% macro land_number_parts(relation) -%}
(
    SELECT
        *,
        nullif(split_part(land_number, '-', 1), '') AS land_number_1,
        nullif(split_part(land_number, '-', 2), '') AS land_number_2,
        nullif(split_part(land_number, '-', 3), '') AS land_number_3
    FROM {{ relation }}
)
{%- endmacro %}
