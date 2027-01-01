"""worker/test/fixture-postal.parquet を作る。作業ディレクトリは worker/。"""

import duckdb

duckdb.sql("""
COPY (
    SELECT postal_code, '011011' AS local_government_code, kind,
           '○○県' AS prefecture, '○○市' AS city, town, town AS town_raw,
           NULL::VARCHAR AS prefecture_kana, NULL::VARCHAR AS city_kana,
           NULL::VARCHAR AS town_kana, building, floor, office_name,
           NULL::VARCHAR AS office_name_kana, address_detail
    FROM (VALUES
        ('0012345', 'area', '西', NULL, NULL, NULL, NULL),
        ('0012345', 'area', '東', NULL, NULL, NULL, NULL),
        ('0012346', 'area', '東', 'ビル', '１階', NULL, NULL),
        ('0012347', 'office', NULL, NULL, NULL, '試験局', NULL),
        ('0012348', 'po_box', NULL, NULL, NULL, '試験局', '（私書箱）')
    ) t(postal_code, kind, town, building, floor, office_name, address_detail)
) TO 'test/fixture-postal.parquet' (FORMAT parquet, COMPRESSION zstd)
""")
