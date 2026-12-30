# Canadian address evidence

Scope is ISO CA, all ten provinces and three territories. Use provincial or territorial codes as partitions. Census subdivisions (CSDs) are geographic units, while postal municipalities describe delivery. Annexations and former municipalities make the relationship many-to-many. Preserve both source names and dates. The first three postal characters describe a forward sortation area. Even the whole code can serve multiple properties. A rural route, general delivery or PO box alone cannot identify a building.

[Canada Post](https://www.canadapost-postescanada.ca/cpc/en/support/articles/addressing-guidelines/civic-address.page) distinguishes a unit before a hyphen from the civic number and its suffix. Keep direction, numbered street and civic suffix distinct. The street type often precedes the name in French and follows it in English. Ouest and West can denote the same direction. Saint and Street can both appear as St. Keep French articles and allow accent folding. Do not translate names or infer a building from a floor, intersection, lot description or postal code. Indigenous syllabics need attested aliases for transliteration.

## Data selection

* Statistics Canada [ODA](https://www.statcan.gc.ca/en/lode/databases/oda), [BDOA](https://www.statcan.gc.ca/fr/ecdo/bases-donnees/bdoa), [methods](https://www.statcan.gc.ca/en/lode/databases/oda/metadata). Early 2021 municipal, regional and provincial open data, WGS84 with five decimal places. The compiler harmonized, hashed and deduplicated records and spatially assigned 2016 CSDs. Coordinates can differ by provider. Retain the supplied Data_Sources.csv attribution statements and the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada). No NL, YT or NU archive.
* [National Road Network / Réseau routier national](https://open.canada.ca/data/en/dataset/3d282116-e556-400c-9306-ca1a3cada77f) has 13 separate packages, side names, direction flags and house bounds. Prefer the current GeoPackage series over archived GeoBase shapefiles. A range cannot establish existence or the distance from a driveway to a house.
* [National Address Register](https://www150.statcan.gc.ca/n1/pub/46-26-0002/462600022026002-eng.htm) is a stronger residential candidate. Its building point can be a driveway. The catalogue links the guide. See the separate distribution page below for bulk access. Do not infer rights from the manual.
* [Education](https://www.statcan.gc.ca/en/lode/databases/odef) includes a geocoding source field. [Health](https://www.statcan.gc.ca/en/lode/databases/odhf) includes geocoded gaps. Neither establishes independent surveyed truth across the file. Municipal permit and assessment points also need a lineage check against the source municipalities behind ODA and NRN. Building footprints alone lack a verified civic link.

## Methods reviewed

Source revisions are short Git hashes. No reference code or database is bundled.

|Project|Evidence and implications|
|---|---|
|[BC Address Geocoder](https://github.com/bcgov/ols-geocoder/tree/2de8286), Apache 2.0|BlockFaceInterpolator looks up access points on a block face and narrows interpolation bounds using nearby sites. Preserve segment orientation. Running the Java service needs the matching BC site and street export. Its bundled examples cannot measure provincial coverage.|
|[Pelias API](https://github.com/pelias/api/tree/48f7c88), MIT|middleware/confidenceScore.js combines relative search scores and parsed components. A sole candidate still needs locality evidence. Elasticsearch and separate interpolation data are offline reference dependencies.|
|[Nominatim](https://github.com/osm-search/Nominatim/tree/d871eb6), Python GPLv3+|search/db_search_builder.py combines token assignment penalties and optional postcode searches. PostGIS and an OSM import are required. Keep ODbL data outside the pipeline.|
|[Photon](https://github.com/komoot/photon/tree/1b102de), Apache 2.0|PhotonDoc preserves a separate house number. Prefix search over an imported multilingual OpenSearch index is useful for suggestions. A prefix hit does not confirm a number.|
|[libpostal](https://github.com/openvenues/libpostal/tree/25099c5), MIT|src/address_parser.c loads trained sequence models including CRF. This is a parser with no coordinates. Avoid model loading on each isolate.|
|[OpenAddresses](https://github.com/openaddresses/openaddresses)|Source discovery by jurisdiction. Individual upstream terms and lineage matter. The same applies to Overture addresses.|

[Accuracy and Repeatability of Commercial Geocoding](https://doi.org/10.1093/aje/kwh310) motivates testing positional error independently of repeatability. [Spelling variants from queries](https://doi.org/10.5220/0007685700530059) suggests evaluating aliases on unseen inputs. Neither supplies a Canadian baseline for these releases. The benchmark reports a regional Photon control. Resource requirements and relative accuracy of the remaining systems have not been measured here.

## National register and postal geography

The [NAR distribution page](https://www150.statcan.gc.ca/n1/pub/46-26-0002/462600022022001-eng.htm) has national ZIPs including December 2026. The guide and archive have different catalogue entries. Statistics Canada describes the published addresses as non-confidential. The [Statistics Canada Open Licence](https://www.statcan.gc.ca/en/terms-conditions/open-licence) permits distribution, sale and value-added products, requires attribution and prohibits linking to identify an individual, business or organization. Assess the reference point and blockface fields separately. No NAR data entered the initial measurement.

The [Ontario postal study](https://doi.org/10.1111/cag.12262) reports that its estimates were closer to residential areas by about 25 m in urban settings and 300 m in rural settings. [Nova Scotia work](https://doi.org/10.17269/cjph.107.5459) also considers incorrect assignment of census geography. A [national preprint](https://doi.org/10.20944/preprints202610.1204.v1) reports median PCCF+ errors of 65 m for urban letter-carrier addresses and 3.1 km for rural codes. Its reference mixes register, ODA and blockface points. These are postal allocation studies with different reference definitions. They support reporting rural results separately and avoiding a postal-only house match.

The [BC developer guide](https://bcgov.github.io/ols-geocoder/developer-guide/) describes a key tier of 3,000 requests per minute. The [FAQ](https://bcgov.github.io/ols-geocoder/getting-started/faq/) rules out using the service for a full provincial address download. A rate tier alone does not authorize submitting residential lists. No such lists were sent. The local project needs a compatible data store (see [installation](https://github.com/bcgov/ols-geocoder/blob/2de8286/INSTALL.md)). The open code does not supply a matching Manitoba service.

## Rural roads and external controls

Manitoba has mile roads named by distance and direction, with concurrent highway and municipal names. See the provincial [Original Survey Legal Descriptions](https://open.canada.ca/data/en/dataset/6c85b7ba-8211-c5ad-8606-6cad0afe4b61) and [municipalities](https://open.canada.ca/data/en/dataset/ca91c981-d6ed-edbc-1a03-00808f3d46a7). Their roles are geometry and locality screening. The survey gives quarter-section centres. It does not supply driveways. The offset model is an inference from number patterns in the register, with no guarantee of uniform adoption across municipalities. Northern settlements, river lots, correction lines and rerouted highways can violate the assumptions. Keep centroid and survey estimates visible to clients.

The [parcel evaluation notes](bench/README.md) separate Québec assessment reference points, Alberta parcels with residential assessment, Vancouver residential zoning, Manitoba dwelling counts and mixed Niagara Falls parcels. They describe licensing and split units. None is a verified national entrance survey.
