create table cities as select * from read_csv('.cache/cities.csv',types={'code':'VARCHAR'});
create table localita as select * exclude(point_x,point_y),
replace(point_x,',','.')::double point_x,replace(point_y,',','.')::double point_y
from read_csv('.cache/loc.tsv',delim='\t',quote='',types={'point_x':'VARCHAR','point_y':'VARCHAR','pro_com':'VARCHAR','loc_id':'VARCHAR'});
create table points as
select source,id,code,street,num,suffix,cap,lon,lat from '.cache/trento.parquet'
where tipo_num='principale'
union all
select source,id,code,street,num,suffix,null as cap,lon,lat from '.cache/messina.parquet'
union all
select source,id,code,street,num,suffix,cap,lon,lat from '.cache/registers.parquet'
union all
select source,id,code,street,num,suffix,null as cap,lon,lat from '.cache/parma.parquet'
union all
select source,id,code,street,num,suffix,null as cap,lon,lat from '.cache/palermo.parquet'
union all
select source,id,code,street,num,suffix,null as cap,lon::double as lon,lat::double as lat
from read_csv(['.cache/uvs.csv','.cache/faentina.csv'],all_varchar=true)
union all
select * from '.cache/lombardy.parquet' where lon is not null and lat is not null and code is not null
union all
select 'bologna' as source,id_civ as id,'037006' as code,denominazi as street,regexp_replace(civico,'\.0+$','') as num,subciv as suffix,cap,
split_part(geo_point_2d,',',2)::double as lon,split_part(geo_point_2d,',',1)::double as lat
from read_csv('.cache/bcsv',delim=';',all_varchar=true)
union all
select 'ferrara',regexp_replace(id_civ,'\.0+$',''),'038008',via_nome_u,
regexp_replace(numero,'\.0+$',''),esponente,null,x::double,y::double
from read_csv('.cache/ferrara.csv',all_varchar=true)
union all
select 'verona',id_oggetto,'023091',nome_via,num_civ,esp,null,x::double,y::double
from read_csv('.cache/verona.csv',all_varchar=true)
union all
select 'ascot',id,istat_comu,denominaz2,num_civico,esponente_,null,
regexp_extract(the_geom,'[(]([0-9.]+) ([0-9.]+)',1)::double,
regexp_extract(the_geom,'[(]([0-9.]+) ([0-9.]+)',2)::double
from read_csv(['.cache/fvg0', '.cache/fvg50000', '.cache/fvg100000', '.cache/fvg150000', '.cache/fvg200000', '.cache/fvg250000', '.cache/fvg300000', '.cache/fvg350000'],all_varchar=true)
union all
select 'iternet',cod_civ,cod_istat,indirizzo,civico,nullif(concat(esponente,colore),''),null,x::double,y::double
from read_csv('.cache/tuscany.csv',all_varchar=true)
union all
select 'ctn',code||':'||feature,code,street,num,suffix,null,lon::double,lat::double
from read_csv('.cache/sicily.csv',all_varchar=true,quote='"',escape='"');
select if(count(distinct code)=count(*) and count(distinct region)=20,true,error('Boundary keys')) from cities;
select if(count(distinct loc_id)=count(*) and count(distinct cod_reg)=20,true,error('Locality keys')) from localita;
select if(count(*)=count(distinct (source,id)) and countif(id is null or lon is null or lat is null or lon not between 5 and 19 or lat not between 35 and 48)=0,true,error('Invalid civic points')) from points;
copy (with totals as (
select cod_reg,sum(pop21) population,sum(abi21) dwellings,sum(edi21) buildings from localita group by all
), evidence as (
select case source when 'trento' then 4 when 'messina' then 19 when 'padova' then 5 when 'reggio' then 8 when 'rimini' then 8 when 'parma' then 8 when 'palermo' then 19 when 'uvs' then 8 when 'faentina' then 8 when 'lombardy' then 3 when 'verona' then 5 when 'ascot' then 6 when 'iternet' then 9 when 'ctn' then 19 when 'bologna' then 8 when 'ferrara' then 8 else error('Unknown source') end region,count(*) points,count(distinct (code,street,num,suffix)) addresses from points group by 1
)
select totals.*,coalesce(points,0) points,coalesce(addresses,0) addresses,0 as indexed_road_ranges,
coalesce(points,0)/dwellings per_dwelling,coalesce(points,0)/buildings per_building
from totals left join evidence on cod_reg=region order by population desc)
to '.cache/coverage.csv' (header);
