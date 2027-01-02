create temp table trento as
select 'trento' as source,'022205' as code,* replace (lon::double as lon,lat::double as lat)
from read_csv('.cache/trento-selected.csv',all_varchar=true);
select if(count(*)>0 and count(*)=count(distinct id)
          and countif(street is not null and num::integer>0 and road_id is not null
          and regexp_full_match(cap,'[0-9]{5}') and lon between 10 and 12 and lat between 45 and 47)=count(*)
          and not exists (select 1 from trento group by street,num,suffix
                          having countif(tipo_num='principale')<>1),
          true,error('Review Trento entrances')) from trento;
copy (from trento order by id::integer) to '.cache/trento.parquet' (format parquet,compression zstd);

create temp table messina as
select 'messina' as source,'083048' as code,id,odonimo as street,civico as num,
       esponente as suffix,long::double as lon,lat::double as lat,
       data_rilevazione
from read_csv('.cache/messina.csv',all_varchar=true);
select if(count(*)>0 and count(*)=count(distinct id)
          and countif(street is not null and num::integer>0 and lon between 15 and 16
                      and lat between 38 and 39 and data_rilevazione::timestamptz is not null)=count(*),
          true,error('Review Messina survey')) from messina;
copy (from messina order by id) to '.cache/messina.parquet' (format parquet,compression zstd);
