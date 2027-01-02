"""Generate only explicit district inputs from the Palermo register."""
import duckdb

db = duckdb.connect(config={"threads":1,"memory_limit":"1GB"})
db.execute("""
copy (
    with p as (
        select *, count(*) over (partition by odonimo,civico,esponente) as copies
        from read_csv('.cache/palermo.csv',delim=';',all_varchar=true)
    )
    select odonimo||' '||civico||coalesce('/'||esponente,'')||', '||localita||', Palermo PA' as address,
           progressivo_accesso as input_id, codice_istat as code, 'palermo' as source,
           replace(coord_y_comune,',','.')::double as lat,
           replace(coord_x_comune,',','.')::double as lon,
           if(copies>1,'repeated','single') as kind
    from p where localita is not null order by progressivo_accesso
) to '.cache/district.json' (format json,array true)
""")
