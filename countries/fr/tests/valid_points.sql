select department, source_row from {{ ref('adresses') }}
where latitude not between -90 and 90 or longitude not between -180 and 180
   or latitude is null or longitude is null or length(source_sha256) <> 64
   or not regexp_full_match(code_insee, '[0-9AB]{5}')
