select * from read_parquet('.cache/points/*.parquet')
order by department, code_insee, source_row
