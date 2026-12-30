# Denmark (DK) • evidence reviewed 2026-12-30

[Municipalities maintain DAR](https://danmarksadresser.dk/om-adresser/danmarks-adresseregister-dar).
Its roughly 3.8 million addresses and 110,000 road names cover Denmark.
Exclude Greenland (GL) and the Faroe Islands (FO), which have separate ISO codes
and are outside the DK extract. Follow the [official rendering rules](https://danmarksadresser.dk/om-adresser/saadan-gengives-en-adresse).

A named road, unpadded number and optional attached capital letter identify
a house in context. A comma can introduce floor (st, kl or a number), dot
and door (th, tv, mf or a number). A supplementary locality can precede
the four-digit postal code and postal town. Preserve directional letters
in towns and digits in road names. Postal districts cross municipal
boundaries. A supplementary name can distinguish roads within a district.
A shared staircase can serve many units. No unit-level geometry follows
from parsing a door. Accept separated letters with care around floor markers.
Treat Danish æ, ø, å as distinct letters even when offering ae, oe, aa
retrieval. Historic names, mergers, misspellings and translations need
dated or corroborated aliases. PO boxes, intersections, unnamed buildings
and ranges alone do not establish a registered house.

## Implementations and transferability

* [DAWA 42efdd8](https://github.com/DanmarksAdresser/Dawa/tree/42efdd8), MIT,
  archived. In packages/server/apiSpecification, adresseRegex.js encodes strict
  order and punctuation. datavask/sqlModel.js rewrites kld, stueplan and
  sal, generates candidates by text distance in PostgreSQL, compares
  Levenshtein distances per field and ranks rendered strings. Missing fields
  weaken disambiguation. A local regex test isolates parsing only. The old
  endpoint returned 401. Avoid sending lists there.
* [notdawa 286d926](https://github.com/karbowiak/notdawa/tree/286d926)
  imports DAR, DAGI and related registers via authenticated FileDownloads
  into PostgreSQL/PostGIS. See internal/datafordeler/fildownload.go and
  migrations/010_dar_husnummer.sql. No license assumed for reuse.
  Both services motivate using registered points before interpolation.
* [Nominatim](https://github.com/osm-search/Nominatim) (GPL, PostgreSQL/PostGIS)
  uses tokenized place hierarchy and can interpolate mapped ranges.
  [Photon](https://github.com/komoot/photon) (Apache 2.0) uses Nominatim
  exports with OpenSearch for partial/fuzzy retrieval. [Pelias](https://github.com/pelias)
  combines multiple indexes including OpenAddresses via Elasticsearch.
  [libpostal](https://github.com/openvenues/libpostal) (MIT code) labels
  components with a trained CRF and expands variants. These need offline
  services or models. No OSM-derived inputs are eligible here. No measured
  resource requirements or accuracy claims for these unpinned alternatives.
* [OpenAddresses DK recipe](https://github.com/openaddresses/openaddresses/blob/master/sources/dk/countrywide.json)
  identifies a single DAR GraphQL CSV, EPSG:25832. The
  [Overture attribution](https://docs.overturemaps.org/attribution/#denmark)
  also names OpenAddresses. They cannot validate each other. Use only the
  unmerged Danish extract with [provider terms](https://dataforsyningen.dk/terms)
  and [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  Preserve attribution and identify transformations. No personal enrichment.
* [Cayo & Talbot](https://doi.org/10.1186/1476-072X-2-10) studied residential
  positional error. [Geographic disparity study](https://doi.org/10.1080/19475683.2015.1085437)
  motivates stratifying errors and reporting missing responses. Neither
  gives a Danish accuracy estimate. Seek independently surveyed buildings
  with independently assigned address links. Exclude geocoded facility lists.

The Danish [AirGIS study](https://doi.org/10.1016/j.atmosenv.2018.10.036)
evaluates exposure modelling. That endpoint cannot substitute for surveyed
entry-point errors. Official [supplementary names](https://danmarksadresser.dk/om-adresser/supplerende-bynavn)
can identify villages, neighborhoods or islands.

## Offline comparator

[Addok 1.3.2](https://github.com/addok/addok) (MIT) uses Redis for term,
pair, edge n-gram, geographic and document retrieval. In helpers/text.py,
flag_housenumber marks an initial numeric token. helpers/search.py removes
such tokens for retrieval and helpers/results.py compares their joined
form against prepared house keys before substituting the point. A Danish
street-first request therefore needs an adapter. Test the default and
a second run moving a trailing numeric house number before the street.
The second run does not parse compact strings, normalize apartment fields
or split lettered house numbers. Street-only output uses the mean of
house positions per street, postal town and municipal polygon. No range
interpolation. The service is a useful same-data baseline. Its Redis
dependency precludes direct deployment on a stateless Worker.
