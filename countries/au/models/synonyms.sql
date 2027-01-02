-- One synonym link, one eligible principal site and at least one child.
with unique_links as (
  select alias_pid, min(principal_pid) as linked_parent
  from read_parquet($synonyms)
  group by alias_pid
  having count(*)=1 and min(alias_type)='SYNONYM' and min(principal_pid)<>alias_pid
), qualified as (
  select alias_pid, linked_parent, state as region, postcode as pc,
         latitude as lat, longitude as lon
  from unique_links join read_parquet($principals) p on p.gnaf_pid=linked_parent
  where p.confidence>=0 and p.level_number is null and p.flat_number is null
    and p.geocode_type in ('PROPERTY CENTROID','PROPERTY CENTROID MANUAL',
                           'BUILDING CENTROID','BUILDING CENTROID MANUAL')
    and linked_parent in (select primary_pid from read_parquet($links)
                          where primary_pid<>secondary_pid)
  qualify count(*) over (partition by alias_pid)=1
), linked_aliases as (
  select a.*, q.linked_parent
  from read_parquet($paths) a left join qualified q
          on a.gnaf_pid=q.alias_pid and a.flat_number is null
          and a.state=q.region and a.postcode=q.pc
          and pow(sin(radians(a.latitude-q.lat)/2),2)
             + cos(radians(a.latitude))*cos(radians(q.lat))
               *pow(sin(radians(a.longitude-q.lon)/2),2) <= pow(sin(30.0/12742000),2)
)
