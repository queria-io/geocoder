create or replace macro norm(s) as trim(regexp_replace(
    strip_accents(replace(lower(s),'ñ','nxxn')), '[^a-z0-9]+', ' ', 'g'));
