-- Canonical source fields for the point projection only. These localities are
-- from address authorities. Leave census codes and postal codes unset.
select NGUID id, latitude, longitude, null::varchar postal_code, null::varchar csduid,
       'Government of Yukon' provider,
       concat(ADD_NUMBER, ADDNUM_SUF) street_no,
       concat_ws(' ', ST_PRETYP, ST_NAME, ST_POSTYPE, ST_POSDIR) street,
       coalesce(nullif(INC_MUNI, 'TBD'), UNINC_COMM) csdname, UNINC_COMM city
from civic
where STATUS='Active' and ADD_NUMBER <> '0' and ADDNUM_PRE is null
