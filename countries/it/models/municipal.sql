create temp table palermo as
select 'palermo' as source, progressivo_accesso as id, codice_istat as code,
       odonimo as street, civico as num, esponente as suffix,
       replace(coord_x_comune, ',', '.')::double as lon,
       replace(coord_y_comune, ',', '.')::double as lat,
       metodo, progressivo_nazionale, codice_comunale, localita
from read_csv('.cache/palermo.csv', delim=';', all_varchar=true);

create temp table parma as
select 'parma' as source, civid::bigint::varchar as id, '034027' as code,
       nomeanncsu as street, civnr as num, subci as suffix,
       x::double as lon, y::double as lat, nomevia
from read_csv('.cache/parma.csv', all_varchar=true)
where if(civid::double=civid::bigint,true,error('Non-integer CIVID'));

select if(count(*)=count(distinct id) and count(*)>0 and
          countif(code='082053' and metodo='3' and lon between 13 and 14 and lat between 38 and 39
                  and length(trim(street))>0 and num::integer>0)=count(*),
          true,error('Review Palermo IDs, methods or coordinates')) from palermo;
select if(count(*)=count(distinct id) and count(*)>0 and
          countif(lon between 10 and 11 and lat between 44 and 45
                  and length(trim(street))>0 and length(trim(nomevia))>0 and num::integer>0)=count(*),
          true,error('Review Parma IDs or coordinates')) from parma;
