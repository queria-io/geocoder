{% macro eas_aliases() %}
-- Keep the canonical payload. Reject colliding short forms even across ZIPs.
select candidate as k, json_merge_patch(v, '{"requiresLocality":true}')::varchar as v from (
 select *, count(*) over(partition by candidate) as matches from (
  select regexp_replace(regexp_replace(k,' (N|S|E|W)$',''),' PARK$',' PK') candidate,v
  from points
  where starts_with(v::json->>'id','LOCAL:sf-eas:')
  and regexp_matches(k,' (PARK|(AVE|ST|BLVD|RD|DR|LN|WAY) (N|S|E|W))$')
 )
) a anti join points p on p.k=a.candidate
where matches=1
{% endmacro %}
