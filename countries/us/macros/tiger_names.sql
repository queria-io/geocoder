{% macro tiger_name_rows() -%}
read_csv('.cache/names.csv',header=true,all_varchar=true,delim=',',quote='"',escape='"')
{%- endmacro %}

{% macro tiger_names() %}
-- Link an address to alternative spellings only on its numbered street side.
, feature_keys as (
 select geoid,tlid,linearid,name_key
 from {{ tiger_name_rows() }}
 join {{ref('streets')}} using(street)
), road_names as (
 select r.geoid,r.id,r.zip,r.a::bigint lo,r.b::bigint hi,r.parity,
        n.name_key,f.name_key as other,f.linearid
 from '.cache/roads.parquet' r
 join {{ref('streets')}} n using(street)
 join feature_keys f on f.geoid=r.geoid and f.tlid=left(r.id,-1)
), links as (
 select *,name_key as src,other as dst from road_names
 union all
 select *,other as src,name_key as dst from road_names
), source_points as (
 select l.*,n.name_key
 from locations l join {{ref('streets')}} n using(street)
 where l.zip in (select zip from road_names)
), alternate_keys as (
 select p.*,replace(t.dst,'-',' ') as target,
        'TIGER2026:'||t.geoid||':'||t.id||':'||t.linearid as evidence
 from source_points p join links t on p.zip=t.zip
    and replace(p.name_key,'-',' ')=replace(t.src,'-',' ')
    and try_cast(p.house as bigint) between least(t.lo,t.hi) and greatest(t.lo,t.hi)
    and (t.parity='B' or t.parity=if(try_cast(p.house as bigint)%2=0,'E','O'))
 where regexp_full_match(p.house,'[0-9]+') and p.zip is not null
   and t.dst is not null and not regexp_matches(t.dst,'[0-9]-|-[0-9]')
), unique_keys as (
 select a.* from alternate_keys a
 anti join source_points p on a.zip=p.zip and a.house=p.house and a.target=p.name_key
 window k as (partition by a.house,a.target,a.zip)
 qualify count(distinct a.id) over k=1
     and row_number() over(partition by a.house,a.target,a.zip order by a.evidence)=1
)
{% endmacro %}
