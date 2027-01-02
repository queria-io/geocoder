{% macro clean(column) -%}
trim(regexp_replace(replace(upper(strip_accents({{column}})),'.',''),'\s+',' ','g'))
{%- endmacro %}
