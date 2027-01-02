"""Internal matching only. Separate municipalities by deterministic hash."""

import duckdb, hashlib
from pathlib import Path

db = duckdb.connect(config={"threads": 4, "memory_limit": "6GB"})
for name, op in [("dev", "<>"), ("check", "=")]:
    path = Path(f".cache/{name}.jsonl")
    db.execute(f"""copy (
      with p as (select address_key id, municipality_number region, postal_code postal,
        coalesce(address_name_fin,address_name_swe) street, address_name_swe sv,
        coalesce(postal_office_fin,postal_office_swe) locality,
        concat(number_part_of_address_number,subdivision_letter_of_address_number,
          if(number_part_of_address_number2 is null,'','-'),number_part_of_address_number2,
          subdivision_letter_of_address_number2) house, latitude lat, longitude lng
        from read_parquet('.cache/ryhti-20260930/*/*.parquet', hive_partitioning=false)
        where number_part_of_address_number is not null and regexp_full_match(postal_code,'[0-9]{{5}}')
        and postal_code <> '00000' and municipality_number is not null
        and left(sha256('fi-42:'||municipality_number),1) {op} '0')
      select * from p where street is not null
      qualify row_number() over(partition by region order by sha256('fi-42:'||id))<=20
      order by region,id) to '{path}' (format json)""")
    print(
        name,
        len(path.read_bytes().splitlines()),
        hashlib.sha256(path.read_bytes()).hexdigest(),
    )
