create macro norm(s) as regexp_replace(
 replace(replace(replace(replace(lower(nfc_normalize(s)), 'ä','ae'),'ö','oe'),'ü','ue'),'ß','ss'),
 '[^a-z0-9]','','g');
create macro cell(y,x) as 'g:'||floor(y*100)::int||':'||floor(x*100)::int;
create table places as
select norm(locality) city, plz, cell(lat,lon) grid,
 json_array(state, source_row::varchar, locality, plz, lat, lon)::varchar v
from '.cache/DE.parquet' where state is not null;
create view homes as
select state='BY' and starts_with(oid,'LOD2-') as lod2,
 norm(case when state='NI' then regexp_replace(municipality,
 ', (Stadt|Flecken|Landeshauptstadt|Hansestadt|Klosterflecken|Nordseebad|Inselgemeinde)$','')
 else coalesce(municipality,locality) end) city, norm(locality) postal, regexp_replace(norm(street),'str$','strasse')||':'||lower(replace(house||coalesce(suffix,''),' ','')) street_key,
 case when lod2 and contains(oid,':multi:') then null
      else cell(round(lat,6),round(lon,6)) end grid,
 case when state='MV' and ags is not null then
 json_array(state,oid,municipality,plz,round(lat,6),round(lon,6),street,house||coalesce(suffix,''),quality,locality,ags,gmk)
 else json_array(state,oid,coalesce(municipality,locality),plz,round(lat,6),round(lon,6),street,house||coalesce(suffix,''),
 case when state='MV' and municipality is null then 'D' else quality end) end::varchar v
from address_points
where quality in ('A','B','G','P') and state in (select state from enabled);
copy (
 select unnest(['i:hamburg:'||suffix_key,'i:'||norm(district)||':'||suffix_key]) k,
 json_array('HH',ids,'Hamburg',plz,round(lat,6),round(lon,6),street,n::varchar,kind)::varchar v
 from (select *, regexp_replace(norm(street),'str$','strasse')||':'||n suffix_key from estimated)
 union all
 select unnest(['c:'||city,'p:'||plz,grid]) k,v from places
 union all
 select 'a:'||left(city,i::int),v from places,range(2,least(length(city),8)+1) t(i)
 union all
 select unnest(list_filter(case
   when lod2 and contains(street_key,'platz:') then
    ['h:'||city||':'||street_key,'h:'||city||':'||replace(street_key,'platz:','pl:'),grid]
   when postal is not null and postal<>city then
    ['h:'||city||':'||street_key,'h:'||postal||':'||street_key,grid]
   else ['h:'||city||':'||street_key,grid] end, lambda k: k is not null)),v from homes
) to '.cache/entries.parquet' (format parquet, compression zstd);
