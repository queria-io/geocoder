create macro norm(s) as regexp_replace(lower(nfc_normalize(s)), '[^a-z0-9åäöšžéüáčđŋŧ-]', '', 'g');
