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
  resource requirements or accuracy claims for these alternatives.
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

## Source audit for general engines

The following findings come from source review only.

|Source|Observation|Consequence for DK|
|---|---|---|
|[Nominatim d871eb6](https://github.com/osm-search/Nominatim/blob/d871eb62321605dfb8db701141f501a7499ed448/src/nominatim_api/search/geocoder.py)|Direction penalties for token assignments and language-aware reranking of alternate names|Preserve ordered fields and exact Danish spelling alongside folded retrieval|
|[Photon 1b102de](https://github.com/komoot/photon/blob/1b102def31a5d284da249ddc996fc652d2bb497c/src/main/java/de/komoot/photon/opensearch/AddressQueryBuilder.java)|Separate boosts for house, postcode, street and city, with fuzzy city and district queries|Keep postal evidence distinct from municipal identity. The weights do not transfer directly|
|[Pelias API 48f7c88](https://github.com/pelias/api/blob/48f7c88f8b3dd0ebf9d5bd8b0243093890779500/middleware/confidenceScore.js)|Relative score distribution and explicit mismatch checks, including postal code|Expose postal relaxation explicitly|
|[libpostal 25099c5](https://github.com/openvenues/libpostal/blob/25099c506612b34b23b1bfe286ca6321fcf06f35/src/address_parser.c)|Postcode-context features, dispatch to averaged perceptron or CRF|Keep country-specific syntax small and deterministic. No model is bundled|

## Additional data checks

Aarhus [coordinate register](https://www.opendata.dk/city-of-aarhus/koordinatsatte-adresser-i-aarhus)
points to the national address service. [Municipal SAVE](https://www.opendata.dk/city-of-aarhus/bevaringsvaerdige-bygninger-i-aarhus-kommune)
exposes actual polygons and addresses. The WFS geometry field was used
instead of looking up address coordinates. [Vejle housing](https://www.opendata.dk/city-of-vejle/bbr-bygning-helarsbeboelse)
lists BBR usage codes, but its linked layer metadata returned a server
error and sufficient licensing and geometry evidence was unavailable.
[Copenhagen schools](https://www.opendata.dk/city-of-copenhagen/skoler)
identifies the administrative system, without proving how locations
were measured. No such lists enter the search index.

## Public client and local comparator follow-up

[Klimadatastyrelsen Adressevælger 5.0.2](https://github.com/Klimadatastyrelsen/adressevaelger/blob/ab5bdb0/src/api.js)
(MIT) requires a token for both text searches and detail resolution.
The client limits encodeURIComponent(query) to 73 characters, so Danish
letters and punctuation affect admissibility. The server ranking is
outside the client. Do not infer service accuracy from input validation.

The national [heritage map terms](https://slks.dk/omraader/kulturarv/databaserne/rettigheder-til-data/)
include noncommercial and no-derivatives restrictions on documentation.
Separate redistribution rights for the vector layer remain unverified.
The Aarhus BBR building schema includes a road code but lacks the
independent street label needed here. A borehole in the GEUS Jupiter
survey cannot stand in for a residential entrance. These sources do
not contribute to either the lookup or benchmark.

[DK Property Trades](https://github.com/frederikhoengaard/dk-property-trades/tree/b7a82ede2fc078e8be74ce0c7863c376a0eb533d)
describes over a million transactions with BBR coordinates. The
coordinate generation method and database redistribution rights
remain unresolved. The national [INSPIRE BBR feed](https://www2.sdfe.dk/INSPIRE/feeds/BBR.xml)
is another lead. The [secondary schema description](https://github.com/kasperjunge/danish-building-years/tree/2e9fe12)
suggests addressRepresentation, currentUse and building points.
Neither source was ingested. The public GSearch replacement also
requires credentials. No private addresses were sent to public APIs.

## Building point lineage

GeoDanmark describes [municipal alignment of BBR points and GeoDanmark
buildings](https://www.geodanmark.dk/home/vejledninger/geokoderen_vejledning/).
The [2025 workshop, pp. 7–8](https://www.geodanmark.dk/wp-content/uploads/2025/05/Praesentation-webinar-geokodning-og-et-GeoDanmark-perspektiv-19.-maj-2025.pdf)
explains that the initial point can be the automatically assigned parcel
centroid. The [2026 workflow, pp. 15–16](https://www.geodanmark.dk/wp-content/uploads/2019/10/Geokodning-i-GeoDanmark-perspektiv-2026.pdf)
describes moving the point and changing its quality class. Even a point
inside a footprint need not represent an entrance. A high confidence
classification alone does not identify who placed the point.

For an authorized snapshot, run the read-only inspection in BENCHMARK.md.
The ISO point and GeoPackage checks count malformed, missing, empty,
unsupported, inconsistent-CRS, zero and non-finite geometries separately
from usable numeric XY pairs. Inspect the source, quality and position
counts together. Some exports may omit all three fields.

The working interpretation from [secondary code lists](https://github.com/Byggerne/fagproject-02122/blob/a4ff9d982f4a8fa89974e8939671cada4c938f5b/bbrcodes.json)
and a [generated BBR model](https://github.com/JO-Informatik-ApS/DAWA-Replication/blob/ccce75eb3f4982ed31183f26f85e265613699de6/JOInformatik.DawaReplication.DataAccess/GeneratedTypes/Bbr_bygning.cs)
is subject to provider verification.

|Field|Meaning|Provisional code to review|
|---|---|---|
|byg133KildeTilKoordinatsæt|Source|L, land surveyor|
|byg134KvalitetAfKoordinatsæt|Quality|1, secure placement|
|byg135SupplerendeOplysningOmKoordinatsæt|Position|11, inside the above-ground building or facility|

The audit counts this combination only for manual review. Never infer a
surveyed entrance from it. Verify individual survey provenance, residential
use, address assignment independent of the indexed register, property IDs
and rights before creating an evaluation panel. A house-number UUID joined
to DAR would reuse the labels being tested. A [research example](https://github.com/adivea/MELICA/blob/604bab04b3b526496b46b4130fe1133b21869e11/scripts/08_GeocodingBBR.R)
also illustrates how a coordinate can acquire a reverse-geocoded label.
That workflow cannot supply independent addresses.

## Historical public search engine

The official [Klimadatastyrelsen GSearch repository](https://github.com/Klimadatastyrelsen/gsearch/tree/1e917d0ed6a1d88c061138a8f7112cc5dd7dc000)
(MIT, Dataforsyningen) announces closure on 1 November 2026.
The former REST API cannot be assumed available to new token holders.
Its PostgreSQL implementation is public. The house-number search builds
prefix queries from whitespace-separated tokens and a phonetic variant.
Three text-search vectors cover literal, unaccented/synonym and phonetic
forms. The normal path combines text ranks with a phonetic tie-breaker,
then number and display text. A separate frequent-prefix path can bypass
full ranking. The API serves numbered registry objects, without range
interpolation. The standalone local SQL experiment does not establish
operational service behavior or the performance of Adressevælger.

## Residential evidence screening

The Royal Danish Library's [aerial photography service](https://www.kb.dk/find-materiale/tjenester/danmark-set-fra-luften)
describes roughly three million images from 1890 through 2010.
Volunteers place images and can edit the street address using an external
reverse lookup. A verified image position cannot establish independent
address provenance. No images or address records were collected.

The Danish Energy Agency's [EMOData guidance](https://ens.dk/analyser-og-statistik/energimaerkningsdata)
requires an access request. Some certificates cover several buildings.
The [published 2.0.1 schema](https://ens.dk/media/7285/download)
includes BBRAddress and BBRNumber. Inspection of its 31 archive entries
did not establish independent surveyed coordinates. Exclude both sources
from the benchmark and the index.

## Household equipment

The [Danish Energy Agency's public wind register](https://ens.dk/analyser-og-statistik/data-oversigt-over-energisektoren)
documents both projected coordinates and a coordinate source. It explicitly
excludes those fields and parcel identifiers for household turbines.
The solar map covers installations above 1 MW. Neither is a residential
position control. Energinet's [dataset metadata](https://api.energidataservice.dk/meta/dataset)
identifies municipality aggregates without the required building link.

## Testing geographic tie breaks

Run `python bench/prior.py` after preparing the development panels.
This SQL diagnostic models exact-key collisions with literal spelling,
registration count, then the tested tie break. It does not replay the
entire Worker. Preferring the postal street with the most registrations
raised the SAVE development hit count from 492 to 533 within 100 m,
but lowered the national dk2 training count from 3,441 to 3,350 and
the local list development count from 1,697 to 1,672. Municipality
size alone was even more sensitive to sampling. Neither rule shipped.

## Building assessment geometry

[GeoDanmark's GeoFA view 6205](https://github.com/GeoDanmarkGeoFA/Database/blob/7a4ad6ff0768eaa0c7667784f18ef295c1c76822/_data/meta/fkg.t_6205_bygningsvurdering.json)
covers buildings assessed for conservation planning. Its instructions
start with a GeoDanmark building polygon, adjusted as necessary to the
building or part under assessment. BBR use is recorded at registration.
An object can be historical and can describe only part of an entrance's
building. The navigation coordinate columns are excluded.

The same specification identifies the road code as DAR and describes
automatic address ID completion. Of 349,309 public records on 2026-12-30,
348,745 had an address registry ID and 345,826 had a road code. Absence
of an ID is insufficient evidence of independent origin. These polygons
support a separate external geometry check. No GeoFA rows enter the index.
The [Copenhagen catalog entry](https://www.opendata.dk/city-of-copenhagen/fredede-og-bevaringsvaerdige-bygninger-save)
alone supplied a map link without clear dataset terms. It was not
imported as a separate source.

[Public read API](https://github.com/GeoDanmarkGeoFA/Vejledninger/blob/55d0a9bdc0bab3d5981099453f948f4d3cab0b72/api.md)
queries are restricted to public fields and use no credentials.
Source [@geodanmark](https://www.geodanmark.dk/home/vejledninger/vilkaar-for-data-anvendelse/),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Changes include column selection, centimetre rounding of projected
geometry, filtering and conversion of representative points to WGS84.

### Residential histories

[Perspectives on environment and health research in Denmark](https://pmc.ncbi.nlm.nih.gov/articles/PMC11308320/)
reports over 55 million residential address histories since 1971 with 99.41% geocoded.
The researchers assigned DAR coordinates to civil registration addresses. This is coverage
of a linkage process and cannot establish independent positional accuracy against DAR.
No person-level records are needed or used. The [FBB inventory](https://www.kulturarv.dk/fbb/omfbb.html)
also synchronizes building details with BBR. It would need independent address provenance
before inclusion in a strict control.

### Road names used by legacy systems

The [DAR NavngivenVej definition](https://grunddatamodel.datafordeler.dk/objekttypekatalog/Danmarks%20Adresseregister/NavngivenVej.html)
specifies a shortened *vejadresseringsnavn* of at most 20 characters.
It agrees with the full name for roads up to 20 characters. A shortened
name need not be a simple prefix. The current point extract lacks the
pair. A licensed [DAR road extract](https://confluence.kds.dk/spaces/DML/pages/187105632/GraphQL%2BDAR)
could supply this evidence without learning street aliases from evaluation labels.

The [CPR road register](https://www.cpr.dk/kunder/gratis-download/vejregister)
offers a nationwide download and history. The [customer conditions](https://www.cpr.dk/Media/639171960402317815/vk30-vejregistret_pr_20260616-.pdf)
restrict redistribution in sections 3–4. We could not establish a separate
open grant for the downloadable copy and did not import it.

### Historical farm photography

The [Bornholm rural address study](https://cst.dk/DHN2019Pro/papers/32_ReconstructinghistoricalruraladdressesFINAL.pdf)
reports about 5,000 distinct locations but fewer than 100 photographs
with street addresses. Volunteer coordinates can refer to the farm or
the camera position. Neither property names nor the photographs enter
the residential benchmark.

### Abbreviating a long registered road name

The Danish [road spelling guide](https://www.danmarksadresser.dk/media/2919511/ds-vejledning-retskrivning.pdf)
(pp. 9–10) recommends retaining the beginning of the name and representing
every word. It lists conventional contractions and allows removal of
abbreviation dots. Those recommendations inform the word checks. A prefix
at the field length limit is a retrieval heuristic, not proof of an official
name. The national point extract remains the only input for these keys.

[Landsbyggefonden's AlmenGIS](https://lbf.dk/nyheder/lbf-orienterer/lbf-orienterer-867-almengis-med-bygninger)
covers social housing. The publisher describes its reliance on BBR and
the [public guide](https://lbf.dk/media/1bnf2v0u/brugervejledning-almengis-offentlig-17122025.pdf)
identifies GeoDanmark building geometry. Independent street labels and
redistribution rights remain unverified. No records were imported.

### Additional household sources

Section 3.1 of the [Danish Business Authority's published network model manual](https://erhvervsstyrelsen.dk/sites/default/files/2021-01/R%20model%20manual%20FINAL.pdf)
describes a household address database with UTM 32N coordinates and
AAID building aggregation. Satellite imagery was used to check a
sample. This does not establish independent measurement of each point
or redistribution rights to the input. No household data were imported.

Aalborg University's [Parcelhusatlas 2023](https://vbn.aau.dk/en/publications/parcelhusatlas-2023/)
describes detached housing at parish level. It cannot validate individual
street numbers.

### Housing information as a caller-supplied hint

The Danish [road name and address order, p. 6](https://www.retsinformation.dk/api/pdf/200564#page=6)
describes omitting floor and door designations for single-family houses,
row houses and similar buildings with just one assigned address. The
converse does not follow. A building without a recognized unit label
can be an apartment block or a non-residential property.

The official [BBR file service](https://datafordeler.dk/dataoversigt/bygnings-og-boligregistret-bbr/bbr-fildownload/)
lists buildings, units, floors and entrances. The provider requires
a registered system with an API key or other supported authentication.
No BBR classification was added to the index.

### Street spelling and historical address sources

Page 6 of the [Danish street spelling guide](https://www.danmarksadresser.dk/media/2919511/ds-vejledning-retskrivning.pdf)
discusses abbreviation dots and spacing, including the treatment of
initials. The national point file contains distinct registered forms
that collapse to the same search key. Use retained characters only as
ranking evidence, since input formatting can change during export.

Section 2.2 of the [OIS migration plan](https://gammelt.ois.dk/Documents/PDFPrint/OIS%20Tilpasningsplan%20version%202.1.pdf)
describes transferring BBR 1.8 addresses to DAR and feeding updates
back during migration. An older extract alone does not establish
independent origins for residential address labels.
