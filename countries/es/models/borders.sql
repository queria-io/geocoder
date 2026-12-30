-- Opposite sides of a street can belong to different sections.
-- Only consider a single opposite section covering the entire numeric interval.
with ranges as (
 select ine_mun,cvia,cpos,ine_mun||dist||secc as section,row_id,
 tinum,ein::int lo,esn::int hi
 from src_tram
 where tinum in ('1','2') and cein is null and cesn is null
 and cpos <> '00000' and cpsvia='00000' and lsecc is null and ein::int>0
)
select a.row_id,a.section,min(b.section) neighbor,min(b.row_id) opposite
from ranges a join ranges b using(ine_mun,cvia,cpos)
where a.tinum<>b.tinum and a.lo<=b.hi+1 and b.lo<=a.hi+1
group by a.row_id,a.section
having count(*)=1 and min(b.section)<>a.section and bool_and(b.lo<=a.lo+1 and b.hi>=a.hi-1)
