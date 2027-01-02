# UK address evidence

[GB](https://www.gov.uk/government/publications/open-standards-for-government/country-codes) includes Northern Ireland. The Channel Islands, Isle of Man and overseas territories have separate country codes. Exclude them even when they share postal conventions. Great Britain products cover only England, Scotland and Wales.

## What identifies a location

A [unit postcode](https://www.ons.gov.uk/methodology/geography/ukgeographies/postalgeography) combines an outward district and an inward digit and two letters. It may describe several premises. A post town is a routing label. Derive council codes from a consistent boundary release for evaluation. Keep a postcode's assigned district distinct from the authority containing an individual property.

Preserve sub-building, building name, number including suffix or range, dependent thoroughfare, thoroughfare, dependent locality, town and postcode. Do not globally expand St (Saint or Street), strip directions, convert ordinals to house numbers or merge flat numbers with building suffixes. Prefer source aliases to translation, historical guesses or accent removal. Preserve original Unicode. Some relevant cases:

- [Edinburgh](https://www.edinburgh.gov.uk/downloads/file/24357/statutory-addressing-charter) floor and door labels such as GF1 and 1F1 have their own numbering conventions.
- [Welsh naming policy](https://www.monmouthshire.gov.uk/app/uploads/2022/04/Polisi-Enwi-a-Rhifo-Strydoedd-Welsh-b.pdf) allows rural addresses without a street. Keep Welsh and English forms associated with their feature.
- [Pointer](https://www.nidirect.gov.uk/articles/pointer) records townlands and approved alternative street names. Do not infer missing townlands from a postal town.
- [Military routing](https://www.gov.uk/bfpo/how-to-address-bfpo-mail), PO boxes and non-geographic units provide insufficient physical evidence. Intersections require two identified intersecting features. Unnumbered buildings require independent identity evidence.

## Data and evaluation

[Code-Point Open](https://docs.os.uk/os-downloads/products/areas-and-zones-portfolio/code-point-open/code-point-open-overview) provides representative points, quality and administrative codes. Preserve PQI. [Open identifiers](https://www.gov.uk/government/publications/open-standards-for-government/identifying-property-and-street-information) alone cannot associate a written address with its UPRN. [Open Names](https://www.data.gov.uk/dataset/4949c88e-89b7-49b5-a0cf-8a3a2a4dac9d/os-open-names1) provides street and place evidence. [Open USRN](https://osdatahub.os.uk/downloads/open/OpenUSRN) supplies simplified lines without verified number ranges. Review rights independently for each product. Exclude BT from ONS postcode ingestion pending separate rights. Exclude [transaction addresses](https://www.gov.uk/government/statistical-data-sets/price-paid-data-downloads) with restricted third-party rights.

[ONS working paper 17](https://www.ons.gov.uk/methodology/methodologicalpublications/generalmethodology/onsworkingpaperseries/onsworkingpaperseriesno17usingdatasciencefortheaddressmatchingservice) motivates testing the joint selectivity of number and postcode, especially for flats. [Harper et al.](https://ijpds.org/article/download/1674/3300) evaluated property identifier linkage against local labels. Neither establishes coordinate error. [Historic England](https://historicengland.org.uk/content/docs/listing/listing-data-download-faqs-pdf/) documents map scale and possible shifts. Check upstream mapping, group listings and dwelling bias before admitting any references.

## Implementation review

These are code observations. See BENCHMARK.md for the subsequent local runs. Keep comparator data, caches and predictions outside build inputs.

|Reference|Mechanism and limits|
|---|---|
|[UK Address Matcher](https://github.com/moj-analytical-services/uk_address_matcher/blob/42fdb4eb3d89d089c0d52ee19b0d80184c2f045b/uk_address_matcher/data/splink_model.json) MIT|DuckDB and Splink generate candidates by postcode, numeric tokens, ranges and rare terms. Swapped numbers may retrieve a candidate but cannot confirm a flat. Requires reference addresses.|
|[Postcodes.io](https://github.com/ideal-postcodes/postcodes.io/tree/c611053a7a5a9d0e04730ee97a87ce6bac238dac) MIT|PostGIS postcode baseline. Check directory rights separately. No premise evidence.|
|[Nominatim](https://github.com/osm-search/Nominatim/blob/d871eb62321605dfb8db701141f501a7499ed448/lib-sql/functions/interpolation.sql) GPL-2.0-only|Interpolate inside explicitly supported segments with step and parity. Never infer ranges from street shape.|
|[Photon](https://github.com/komoot/photon/blob/1b102def31a5d284da249ddc996fc652d2bb497c/src/main/java/de/komoot/photon/opensearch/AddressQueryBuilder.java) Apache-2.0|OpenSearch scopes house phrases by locality and street, with numbered hamlet support and soft postcode handling.|
|[Pelias](https://github.com/pelias/api/blob/master/query/search.js) MIT, query blob fd1a048|Elasticsearch filters country and source, then uses focus, population and popularity. These priors could hurt rural recall.|
|[libpostal](https://github.com/openvenues/libpostal/blob/25099c506612b34b23b1bfe286ca6321fcf06f35/src/address_parser.c) MIT|Sequence labelling and phrase handling. Parser only. Evaluate offline before considering added runtime cost.|

Compare on identical inputs, including postcode deletion, with local services and no external address submission. Measure import footprint and peak resources on the target machine. No resource or accuracy estimates from these projects are treated as local measurements.

## Source selection for the first build

[Open Postcode Geo](https://www.getthedata.com/open-postcode-geo) redistributes ONS directory fields with postal components. Its ZIP includes a license file. Northern Ireland requires separate commercial rights. Restrict ingestion to the three named countries in Great Britain. The directory quality scale differs from Code-Point Open. Values 1 and 2 locate the building nearest the mean of matched addresses, with visual assessment for 2. Value 3 is approximate to 50 m. Lower quality, sector means and expired entries cannot support this lookup. Do not use the directory as independent truth for Code-Point Open or vice versa.

The MIT [postcode](https://www.npmjs.com/package/postcode/v/5.1.0) library searches free text with a case-insensitive pattern. Its match function can extract multiple hits and accepts arbitrary final letters. Evaluate first-hit extraction separately from the decision to return a coordinate.

## Numbered listed features

Reviewed December 29, 2026. Each feature can mark one part of a wider designation. Use the point for locating the feature only. No source establishes an entrance, cadastral extent or mail delivery point.

|Area|Source and reuse evidence|Selected rows|
|---|---|---:|
|England|[Planning Data](https://www.planning.data.gov.uk/dataset/listed-building), Historic England, OGL 3.0. Active authoritative entries with point geometry.|36,467|
|Scotland|[Historic Environment Scotland](https://portal.historicenvironment.scot/apex/f?p=PORTAL:downloads:::::DATASET:LB), OGL as specified in Listed_Buildings.txt. Digitized on OS MasterMap with stated precision within 10 m or better.|18,030|
|Wales|[Cadw](https://datamap.gov.wales/layers/inspire-wg:Cadw_ListedBuildings), OGL 3.0. Domestic, designated, one point only. Some single points still represent a group.|2,618|
|Northern Ireland|[DfC register](https://www.data.gov.uk/dataset/e5354413-a97c-4f1b-92e5-cebf0ca824b5/listed-buildings-northern-ireland), [OGL 2.0 distribution](https://www.arcgis.com/home/item.html?id=073026f2b3e64c3d9bcddd5b6ccb15fb). Retain grades A, B+, B, B1 and B2. Use the first address line and the following locality line only. Exclude BT codes.|3,133|

The Northern Ireland digest covers the eight JSON responses concatenated in ascending offset order. The other digests cover individual upstream files. Scottish references pair DES_REF with ENT_REF. Northern Ireland references pair HB_ref with the release-specific OBJECTID. These sources are independent of the council application table used in evaluation. Shared national base mapping may introduce correlated spatial errors.

## Residential gazetteer

[Copeland Borough Council](https://www.arcgis.com/home/item.html?id=31facb17eb3a439f9ac93ae6106018e3) describes its local land and property gazetteer as council-maintained data supplied to GeoPlace. The distribution explicitly grants OGL 3.0. Retrieved December 29, 2026. Last layer edit April 13, 2023. Obtain only the council fields in scripts/listings.py. Never use postal_address or postcode from this register.

The earlier 15 pages contained 28,283 records with logical status 1 for the property and identifier, state 2 and a primary number. Require a unique UPRN within that selection, dwelling classification RD, RD02, RD03 or RD04, a single number, no secondary address, a street and a street town. Project eastings and northings from EPSG:27700. Exact parsing retains 25,345 records across 49 street town labels. The release digest covers raw pages in offset order. Do not use this source for independent validation.

### Expanded council extract

The 20-page snapshot covers 38,259 active-status rows, including 38,162 distinct UPRNs. Concatenating the files in increasing offset order gives SHA-256 d5339c4eecc58cd2c895c0725c2e2d33f43b1aa36a918f340b7d29767d139050. The first expansion rejected repeated UPRNs, ranges, incomplete labels and collisions after normalization. The resulting 37,920 address records include 34,318 with RD class prefixes. Of these 37,920 entries, 4,201 have secondary labels and 9,936 lack a primary number. These categories overlap. Two previously included labels collided with other properties in the broader selection and were removed.

The [England and Wales EPC licence](https://get-energy-performance-data.communities.gov.uk/guidance/licensing-restrictions) includes UPRNs under OGL but limits address reuse to specified purposes. [Scottish extracts](https://www.scottishepcregister.org.uk/CustomerFacingPortal/DataExtract) also restrict address use. No EPC-derived address or postcode is used. A catalog listing alone does not establish redistributable access to a council register.

The next extraction accepts 162 of the 166 records with a primary end number. It excludes the four suffix cases. This brings the local total to 38,082 unique address labels and UPRNs from the same 2023 release. No new licence or data vintage is implied.
