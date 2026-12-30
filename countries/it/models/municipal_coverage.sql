-- Assign census denominators only on an exact code or official Sardinia crosswalk.
-- Keep unmatched historical rows separate rather than treating missing data as zero.
copy (
    with census as (
        select coalesce(new_code,lpad(pro_com,6,'0')) as code,
               sum(pop21) as population, sum(abi21) as dwellings, sum(edi21) as buildings
        from loc left join sard on cod_reg=20 and old_code=lpad(pro_com,6,'0')
        group by 1
    ), observed as (
        select code,count(*) as points,count(distinct (road,civic)) as addresses
        from usable group by code
    )
    select code,city,province,region,population,dwellings,buildings,
           coalesce(points,0) as indexed_points,coalesce(addresses,0) as indexed_addresses,
           0 as indexed_road_ranges,
           coalesce(points,0)/nullif(dwellings,0) as per_dwelling,
           coalesce(points,0)/nullif(buildings,0) as per_building
    from cities full join census using(code) left join observed using(code)
    order by city is null,points is not null,population desc nulls last,code
) to '.cache/municipal-coverage.csv' (header);
