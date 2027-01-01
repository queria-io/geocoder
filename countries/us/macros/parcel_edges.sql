{% macro parcel_edges() %}
, evidence as (
 select p.id,p.zip,p.street,p.house, f.evidence,
   regexp_replace(p.house,'[NSEW]$','') as num,
   case when f.evidence='WLIP V12 SITEADRESS' then s.name_key
        else trim(regexp_extract(p.house,'[NSEW]$')||' '||s.name_key) end as target
 from locations p join read_csv('.cache/frontage.csv',header=true,all_varchar=true) f using(id)
 join {{ref('streets')}} s on s.street=f.street
 -- Do not repeat a compass already present on the Census name.
 where (f.evidence='WLIP V12 SITEADRESS' and regexp_full_match(p.house,'[0-9]+[NSEW]?') and p.zip is not null)
    or (f.evidence<>'WLIP V12 SITEADRESS' and split_part(s.name_key,' ',1) <> regexp_extract(p.house,'[NSEW]$'))
 -- Require corroboration at another number on the same street in this ZIP.
 qualify f.evidence='WLIP V12 SITEADRESS'
      or count(distinct num) filter(where f.evidence<>'WLIP V12 SITEADRESS') over(partition by p.zip,p.street,target)>1
), occupied as (
 select house,zip,name_key from locations join {{ref('streets')}} using(street)
 union all select house,zip,name_key from alternate
 union all select house,zip,name_key from trunks
), frontage as (
 select p.* replace(e.num as house, e.target as street, p.provider||' + '||e.evidence as provider),
        e.target as name_key
 from locations p join evidence e using(id)
 anti join occupied o on o.house=e.num and o.zip=p.zip and o.name_key=e.target
 window k as (partition by e.num,p.zip,e.target)
 qualify count(distinct p.id) over k=1 and row_number() over(partition by e.num,p.zip,e.target order by e.evidence)=1
)
{% endmacro %}
