{% macro nad_pairs(sparse=false) %}
-- Only interpolate between two distinct, consecutive structure numbers.
, numbered as (
 select zip,name_key,try_cast(house as bigint) n,min(id) site_id,
        min(lng) x,min(lat) y,count(*)=1
        {% if sparse %}and bool_and(starts_with(placement,'Structure - ')){% endif %} singleton
 from locations join {{ ref('streets') }} using(street)
 where regexp_full_match(house,'[0-9]{1,9}') and regexp_full_match(zip,'[0-9]{5}')
   and regexp_full_match(id,'[0-9]+') {% if not sparse %}and starts_with(placement,'Structure - '){% endif %}
   and isfinite(lat) and isfinite(lng)
 group by zip,name_key,n
), neighbors as (
 select *,lead(n) over w hi,lead(site_id) over w last_id,lead(singleton) over w last_singleton,
        lead(x) over w u,lead(y) over w v
 from numbered window w as (partition by zip,name_key,n%2 order by n)
), segments as (
 select distinct r.id,r.zip,r.a,r.b,r.parity,s.name_key,r.line
 from '.cache/roads.parquet' r join {{ref('streets')}} s using(street)
 where r.parity in ('E','O')
), bracketed as (
 select r.*,p.n,p.hi,p.x,p.y,p.u,p.v,p.site_id,p.last_id
 from segments r join neighbors p using(zip,name_key)
 where p.singleton and p.last_singleton and p.hi-p.n>2
   and p.n%2=if(r.parity='E',0,1)
   and p.n>=least(r.a::bigint,r.b::bigint) and p.hi<=greatest(r.a::bigint,r.b::bigint)
   -- Keep the two sites within the kilometre used to flag distant errors.
   and 111195*sqrt((p.y-p.v)^2+((p.x-p.u)*cos(radians((p.y+p.v)/2)))^2) between 0.001 and 1000
 qualify count(*) over(partition by p.zip,p.name_key,p.n)=1
), envelopes as (
 select *, list_transform(line::double[][],lambda pt: pt[1]) xs,
           list_transform(line::double[][],lambda pt: pt[2]) ys
 from bracketed
), distances as (
 select *,cos(radians((y+v)/2)) scale_x,
        list_min(xs) west,list_max(xs) east,list_min(ys) south,list_max(ys) north,
        greatest(west-least(x,u),greatest(x,u)-east,0) dx,
        greatest(south-least(y,v),greatest(y,v)-north,0) dy
 from envelopes
)
{% if sparse %}
-- All numbered sites break gaps. Only structures can anchor a correction.
-- Screen on the straight chord at build time, leaving the actual road geometry intact.
, screened as (
 select *, (n-a::bigint)::double/(b::bigint-a::bigint) t,
           (hi-a::bigint)::double/(b::bigint-a::bigint) w,
           xs[-1]-xs[1] sx,ys[-1]-ys[1] sy
 from distances
)
{% endif %}
, supports as (
 select id,zip,a,b,parity,name_key,
        list(struct_pack(lo:=n,hi:=hi,x:=x,y:=y,u:=u,v:=v,first_id:=site_id,
                         last_id:=last_id,source:='NAD') order by n) bounds
 from {% if sparse %}screened{% else %}distances{% endif %}
 -- Reject remote namesakes. Neither site may extend beyond the road envelope
 -- by more than its diagonal or one kilometre, whichever is smaller.
 where (dx*scale_x)^2+dy^2 <= least(((east-west)*scale_x)^2+(north-south)^2,(1000/111195)^2)
 {% if sparse %}
 -- At least one endpoint must disagree with the chord by the 100 m accuracy target.
 and greatest(((x-xs[1]-t*sx)*scale_x)^2+(y-ys[1]-t*sy)^2,
              ((u-xs[1]-w*sx)*scale_x)^2+(v-ys[1]-w*sy)^2) >= (100/111195)^2
 {% endif %}
 group by id,zip,a,b,parity,name_key
)
{% endmacro %}
