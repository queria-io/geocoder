create temp table registers as
select * replace (lon::double as lon,lat::double as lat)
from (
    select 'reggio' as source, '035033' as code,* from read_csv('.cache/reggio.csv',all_varchar=true)
    union all
    select 'padova','028060',* from read_csv('.cache/padova-selected.csv',all_varchar=true)
    union all
    select 'rimini','099014',* from read_csv('.cache/rimini-selected.csv',all_varchar=true)
);
select if(count(distinct source)=3 and count(*)=count(distinct (source,id))
          and countif(id is not null and street is not null and num::integer>0 and road_id is not null
          and case source when 'padova' then lon between 11 and 12 and lat between 45 and 46
                          when 'reggio' then lon between 10 and 11 and lat between 44 and 45
                          when 'rimini' then lon between 12 and 13 and lat between 43 and 45 end)=count(*),
          true,error('Review municipal identifiers and coordinates')) from registers;
copy (from registers order by source,id) to '.cache/registers.parquet' (format parquet,compression zstd);

create temp table genova as
select 'genova' as source,'010025' as code,*
from read_csv('.cache/genova-selected.csv',all_varchar=true);
select if(count(*)>0 and count(*)=count(distinct id)
          and count(distinct road_id)=count(distinct (road_id,street)),
          true,error('Review Genova street identities')) from genova;
copy (from genova order by id::integer) to '.cache/genova.parquet' (format parquet,compression zstd);
