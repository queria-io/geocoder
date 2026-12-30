-- Restrict the optional estimate to one city release with postal and district support.
-- No widening of a suffix, no extrapolation and no estimate in the reverse index.
create temp table hh_numbers as
select street, try_cast(house as int) n, min(plz) plz, min(locality) district,
       avg(lat) lat, avg(lon) lon, string_agg(oid,',' order by oid) ids,
       countif(coalesce(suffix,'')='') plain,
       count(*) size_of_group,
       count(distinct plz)=1 and count(plz)=count(*) and count(distinct locality)=1
         and min(locality) like 'Hamburg-%'
         and (max(lat)-min(lat))*111320 <=40
         and (max(lon)-min(lon))*67000 <=40 as compact
from address_points
where state='HH' and regexp_full_match(house,'[1-9][0-9]{0,3}')
group by street,house;
create temp view estimated as
select street,n,plz,district,lat,lon,ids,'F' kind from hh_numbers
where compact and plain=0 and size_of_group between 1 and 6
union all
select a.street,a.n+2,a.plz,a.district,(a.lat+b.lat)/2,(a.lon+b.lon)/2,
       a.ids||','||b.ids,'I'
from hh_numbers a join hh_numbers b
 on b.street=a.street and b.n=a.n+4 and b.plz=a.plz and b.district=a.district
anti join hh_numbers c on c.street=a.street and c.n=a.n+2
where a.compact and b.compact and a.plain=1 and b.plain=1
  and a.size_of_group=1 and b.size_of_group=1
  and ((a.lat-b.lat)*111320)^2 + ((a.lon-b.lon)*67000)^2 <= 80*80;
