create macro norm(s) as trim(regexp_replace(
 replace(replace(strip_accents(lower(s)),'œ','oe'),'æ','ae'),
 '[^a-z0-9]+',' ','g'));
