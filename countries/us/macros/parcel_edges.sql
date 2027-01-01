{% macro parcel_edges() %}
, range_spellings as (
 -- Only borrow a spelling from the same county, ZIP, number and parity.
 select p.id,p.zip,p.street,p.house,'TIGER2026 ADDRFEAT:'||r.id as evidence,
   left(p.house,-1) as num,right(p.house,1)||' '||r.name_key as target
 from locations p join {{ref('streets')}} s using(street)
 join (select r.*,n.name_key from '.cache/roads.parquet' r join {{ref('streets')}} n using(street)) r
   on r.zip=p.zip and r.geoid=right(split_part(p.id,':',2),5)
   and try_cast(left(p.house,-1) as bigint) between least(r.a::bigint,r.b::bigint) and greatest(r.a::bigint,r.b::bigint)
   and (r.parity='B' or r.parity=if(try_cast(left(p.house,-1) as bigint)%2=0,'E','O'))
 where regexp_full_match(p.house,'[0-9]+[NSEW]')
   and r.name_key<>s.name_key
   and (regexp_replace(r.name_key,' [NSEW]$','')=s.name_key
        or s.name_key=regexp_replace(r.name_key,' ([A-Z]+)$','S \1'))
 qualify count(distinct target) over(partition by p.id)=1
), observations_by_site as (
 select p.id,p.zip,p.street,p.house, f.evidence,
   regexp_replace(p.house,'[NSEW]$','') as num,
   case when f.evidence='WLIP V12 SITEADRESS' then s.name_key
        else trim(regexp_extract(p.house,'[NSEW]$')||' '||s.name_key) end as target
 from locations p join read_csv('.cache/frontage.csv',header=true,all_varchar=true) f using(id)
 join {{ref('streets')}} s on s.street=f.street
 -- Do not repeat a compass already present on the Census name.
 where (f.evidence='WLIP V12 SITEADRESS' and regexp_full_match(p.house,'[0-9]+[NSEW]?') and p.zip is not null)
    or (f.evidence<>'WLIP V12 SITEADRESS' and split_part(s.name_key,' ',1) <> regexp_extract(p.house,'[NSEW]$'))
 union all select * from range_spellings
), evidence as (
 select * from observations_by_site f
 -- Require corroboration at another number on the same street in this ZIP.
 qualify f.evidence='WLIP V12 SITEADRESS'
      or count(distinct num) filter(where f.evidence<>'WLIP V12 SITEADRESS') over(partition by f.zip,f.street,target)>1
), site_directions as (
 -- Keep either recorded compass when the full site line contains two.
 select e.* replace (d.spelling as target)
 from evidence e, unnest([substr(e.target,3),left(e.target,2)||substr(e.target,5)]) d(spelling)
 where e.evidence='WLIP V12 SITEADRESS'
   and regexp_matches(e.target,'^[NSEW] [NSEW] .+ ')
   and left(e.target,1)=right(e.house,1)
), occupied as (
 select house,zip,name_key from locations join {{ref('streets')}} using(street)
 union all select house,zip,name_key from alternate
 union all select house,zip,name_key from trunks
), frontage as (
 select p.* replace(e.num as house, e.target as street, p.provider||' + '||e.evidence as provider),
        e.target as name_key
 from locations p join (select * from evidence union all select * from site_directions) e using(id)
 anti join occupied o on o.house=e.num and o.zip=p.zip and o.name_key=e.target
 window k as (partition by e.num,p.zip,e.target)
 qualify count(distinct p.id) over k=1 and row_number() over(partition by e.num,p.zip,e.target order by e.evidence)=1
)
{% endmacro %}
