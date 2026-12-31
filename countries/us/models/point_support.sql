{{ config(enabled=env_var('POINT_SUPPORT','') != '', materialized='external',location='.cache/point_support.parquet',format='parquet') }}
-- Restrict the trial to ZIPs served by the selected county, while checking
-- competing keys against all state roads and active points in those ZIPs.
with roads as (
 select r.geoid,r.id,r.zip,n.name_key,least(r.a::bigint,r.b::bigint) lo,
        greatest(r.a::bigint,r.b::bigint) hi,r.parity
 from '.cache/roads.parquet' r join {{ref('streets')}} n using(street)
 where zip in (select zip from '.cache/roads.parquet' where geoid='{{ env_var("POINT_SUPPORT","") }}')
), towns as (
 select upper(city) town,min(zip) hint
 from read_csv('.cache/zbp-cities.csv',header=true,all_varchar=true)
 where st='{{ env_var("REGION") }}'
 group by town having count(distinct zip)=1
), sites as (
 select p.id,p.house,p.house::bigint num,p.zip,n.name_key,p.city,p.postal,
        if(p.zip is null,t.hint,null) hint
 from '.cache/points.parquet' p join {{ref('streets')}} n using(street)
 left join towns t on upper(p.city)=t.town
 where coalesce(p.zip,t.hint) in (select zip from roads)
 and regexp_full_match(p.house,'[0-9]+') and try_cast(p.house as bigint) is not null
 and coalesce(upper(p.lifecycle),'') not in ('RETIRED','INACTIVE','DELETED')
), numbered as (
 select p.*,r.id side,r.geoid
 from sites p join roads r on coalesce(p.zip,p.hint)=r.zip and p.name_key=r.name_key
 and p.num between r.lo and r.hi and (r.parity='B' or r.parity=if(p.num%2=0,'E','O'))
 where r.geoid='{{ env_var("POINT_SUPPORT","") }}'
), shortened as (
 select *,regexp_replace(name_key,'^[^ ]+ ','') target
 from numbered
 where zip is not null and len(string_split(name_key,' '))>=3
 and (regexp_matches(name_key,'^(N|E|W|S|NE|NW|SE|SW) ')
   or split_part(name_key,' ',1) in (select upper(city) from '.cache/points.parquet' union select upper(postal) from '.cache/points.parquet'))
 window segment as (partition by geoid,side,zip,name_key,num%2)
 qualify min(num) over segment < num and num < max(num) over segment
), candidates as (
 select s.id,s.house,s.zip,s.target,s.geoid,s.side,null::varchar hint from shortened s
 semi join roads r on s.zip=r.zip and s.target=r.name_key and s.num between r.lo and r.hi
 and (r.parity='B' or r.parity=if(s.num%2=0,'E','O'))
 union all
 select id,house,hint,name_key,geoid,side,hint from numbered where hint is not null
 union all
 -- Join two words of the road name only when the address point spells
 -- them together. ZIPs can span counties. The side supports the spelling
 -- and number only, never the location of the building.
 select p.id,p.house,p.zip,r.name_key,r.geoid,r.id,null::varchar
 from sites p join roads r on p.zip=r.zip
 and p.name_key=regexp_replace(r.name_key,' ','')
 and p.num between r.lo and r.hi and (r.parity='B' or r.parity=if(p.num%2=0,'E','O'))
 where regexp_full_match(r.name_key,'[A-Z]+ [A-Z]+ [A-Z]+')
 and split_part(r.name_key,' ',1) not in ('N','S','E','W','NE','NW','SE','SW')
)
select a.id,a.target,a.hint,a.geoid||':'||a.side evidence
from candidates a anti join sites p on a.zip=p.zip and a.house=p.house and a.target=p.name_key
window k as (partition by a.zip,a.house,a.target)
qualify count(distinct a.id) over k=1 and row_number() over(partition by a.zip,a.house,a.target order by a.side)=1
