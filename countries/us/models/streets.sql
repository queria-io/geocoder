with names as (
 {% if env_var('REGION','US') == 'GX' %}
 select distinct street from '.cache/grid/*.parquet'
 {% if env_var('GRID_PARCEL_TRIAL','') == '1' %}
 union select street from '.cache/support.parquet'
 {% endif %}
 {% if env_var('GRID_SUFFIX_TRIAL','') == '1' %}
 union select distinct street from '.cache/points/st=*/*.parquet'
 where regexp_full_match(house,'[0-9]+-[0-9]{1,2}')
 {% endif %}
 {% else %}
 select street from '.cache/points.parquet'
 union select street from '.cache/roads.parquet'
 {% if env_var('DIRECTIONAL_PAIRS','') == '1' %}
 union select street from '.cache/support.parquet'
 {% endif %}
 {% if env_var("WI_EDGES","") == "1" %}
 union select street from read_csv('.cache/frontage.csv',header=true,all_varchar=true)
 {% endif %}
 {% if env_var('TIGER_NAMES','') %}
 union select street from {{ tiger_name_rows() }}
 {% endif %}
 {% endif %}
), routes as (
 select street,regexp_replace(regexp_replace(regexp_replace(regexp_replace({{clean('street')}},
 '^(US|FM)[ -]+(ROUTE |HIGHWAY |HWY |RTE )?([0-9])','\1 \3'),
 '^STATE (ROUTE|HIGHWAY|HWY|RTE) ','SR '),'^COUNTY (ROAD|RD|ROUTE) ','CR '),
 '^(SR|CR)-','\1 ') as route from names
), words as (
 select street,string_split(route,' ') as tokens from routes
)
select street,array_to_string(list_transform(tokens,lambda x,i:
 case when len(tokens)>1 and (i=1 or i>=len(tokens)-1 or regexp_matches(x,'(TH|FIRST|SECOND|THIRD)$'))
 then coalesce(a.aliases[x],x) else x end),' ') as name_key
from words cross join (select map_from_entries(list(struct_pack(key:=key,value:=json_extract_string(value,'$')))) aliases
 from json_each((select content::json from read_text('src/aliases.json')))) a
