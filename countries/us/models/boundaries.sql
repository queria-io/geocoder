{{ config(materialized='external',location='.cache/boundaries.parquet',format='parquet') }}
select * from read_csv('.cache/areas.csv',all_varchar=true,header=true,quote='"',max_line_size=64000000)
