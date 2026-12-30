# Belgium (ISO 3166-1 BE)

## Registers and address notation

The [Dutch](https://opendata.bosa.be/index.nl.html) and [French](https://opendata.bosa.be/index.fr.html) federal inventories link the authentic sources, Digitaal Vlaanderen AR, Paradigm Brussels and Wallonia ICAR. Together they cover all three Belgian regions, including German-speaking municipalities in Wallonia. No separate overseas register is in scope. Use the weekly regional OpenAddress CSVs under CC BY 4.0. The linked non-commercial GeoPackage and WMS are excluded. Preserve both the identifier and region. These are publisher positions with no uniform entrance guarantee. Check the actual headers for EPSG codes, since an older archive uses Lambert 72.

The useful order is street, civic number, optional bus/boîte/box, four-digit postcode and locality. A Belgian postal locality need not be the municipality. Keep NIS municipality codes separate from postcodes and postnames. Brussels can have two official forms of one street. Keep German Straße and French accented names, Dutch compounds, articles, directional words and ordinals in display. A digit inside a street name need not be the house number. Preserve ranges and suffixes. A letter box in a building is distinct from a post office box. Building names, floors, intersections and unnumbered sites alone do not prove a civic point. For mergers use the [Flemish ID crosswalks](https://www.vlaanderen.be/digitaal-vlaanderen/onze-diensten-en-platformen/gebouwen-en-adressenregister/heradressering-bij-vrijwillige-gemeentefusies) only after checking their terms and effective dates.

## Search systems inspected

* [Federal BeSt v2](https://best.pr.fedservices.be/api/opendata/best/v1/belgianAddress/v2/doc/openapi.yaml), OpenAPI 1.12.12, supports structured address, street, postal and municipality lookup, B- prefix removal, wildcard and fuzzy options. Its national data overlaps the CSV. BOSA also lists a standalone Docker image. Neither the schema nor the download license establishes bulk service rights.
* [Pelias parser](https://github.com/pelias/parser/tree/1cd1a23/solver) (MIT) scores house number position by language including Dutch and German. [API](https://github.com/pelias/api/blob/48f7c88/query/search.js) (MIT) boosts by focus. Elasticsearch and multiple possible sources including OpenAddresses make a default installation a poor control for parser-only comparisons. Use the same CSV for such a control.
* [Nominatim](https://github.com/osm-search/Nominatim/blob/d871eb6/src/nominatim_api/search/db_searches/address_search.py) (GPL-3.0+) applies ranking penalties and uses PostGIS line interpolation for range evidence. An arbitrary sequence of numbered points is insufficient evidence of a traversable segment. No OSM input or derived rows are used here.
* [Photon](https://github.com/komoot/photon/blob/1b102de/src/main/java/de/komoot/photon/opensearch/AddressQueryBuilder.java) (Apache 2.0) combines fuzzy city and district fields with separate boosts in OpenSearch. Exact aliases can be precomputed for SDB without a running search cluster. Country-wide fuzzy expansion risks conflating repeated street names.
* [libpostal](https://github.com/openvenues/libpostal) is a parser/normalizer, not a coordinate reference. Avoid loading its models in a Worker. OpenAddresses and Overture are discovery sources only. No third-party address aggregation is required.

## Evidence limits

[City of Brussels catalog](https://opendata.brussels.be/api/explore/v2.1/catalog/datasets?limit=100) lists permit totals (permis-urbanisme-delivres-vbx, CC0) without individual buildings. French schools (ecoles-scholen-fr-vbx, CC BY 4.0) have coordinates per site but the metadata does not establish survey independence. Do not score them as truth. Investigate [Flemish heritage polygons](https://inventaris.onroerenderfgoed.be/downloads) and [cadastral products](https://finances.belgium.be/fr/experts-partenaires/donnees-ouvertes-patrimoine) for independently measured building geometry and independent address links.

No measured Belgian accuracy, resource equivalence or superiority follows from this code review. A useful methodological reference is Zandbergen (2008), [A comparison of address point, parcel and street geocoding techniques](https://doi.org/10.1016/j.compenvurbsys.2007.11.006). Keep location definition and rural stratification explicit.

[bpost addressing instructions](https://www.bpost.be/fr/tout-sur-les-adresses) require street before number, postcode and municipality. They recommend one language, distinguish bte, bus, box and boîte from a number suffix and preserve hyphens in ranges. Treat number-first as a separate nonstandard input class. [BOSA terms section 6](https://opendata.bosa.be/download/best/bestinabox/bestinabox_gebruiksvoorwaarden.pdf) explicitly confirm CC BY 4.0 for reuse across all three registers.

## Additional Belgian implementations

[geo6/addok-be-data](https://github.com/geo6/addok-be-data/tree/923cf77) separates Urbis FR and NL exports, with aliases and per-number positions, and groups CRAB street numbers for Flanders. The repository contains no Wallonia exporter. No code or address data were imported from it. [BelAdVal](https://github.com/rwidev/BelAdVal/blob/60ee62f/src/addressAPI.js) routes structured fields to regional services including the Wallonia geocodeWS, Flemish basisregisters, Urbis and bpost. [bpost](https://github.com/bpost/AddressValidation-QuickAddressSearchBar/tree/c1123ab) supplies an autocomplete client. These clients are not self-contained national databases. Reuse permissions for their service results have not been established.

[Addok 1.3.2](https://github.com/addok/addok/tree/f2cd74b/addok) (MIT) uses Redis. helpers/search.py separates number tokens from meaningful, common and unmatched tokens. helpers/text.py flags a number only if the first token is numeric. helpers/results.py joins number tokens in input order for an exact dictionary check and can retain a street result on failure. This makes both the stock configuration and a number-first adapter important controls. Match by official street alias first and look for a number within the street group. A single SDB lookup does not implement Addok's full token search.

Additional methodological references for separating accuracy and repeatability are [Whitsel et al.](https://doi.org/10.1093/aje/kwh310) and [Whitsel et al. (2006)](https://doi.org/10.1186/1742-5573-3-8). No Belgian accuracy estimates were extrapolated from those studies.

## Additional municipal evidence

[Ville de Namur buildings](https://data.namur.be/explore/dataset/namur-les-batiments/) carry address labels on footprints.
[Municipal addresses](https://data.namur.be/explore/dataset/namur-les-adresses/) include housing classes, approximate entrance locations and ICAR references. Both catalogs specify CC BY 4.0. Use geometry-derived positions as a separate related-source diagnostic. The address linkage and possibly the original geometry can overlap regional data. Never import these records for search.

[Archived Wallonia CSV](https://opendata.bosa.be/download/best/archive/lambert72/openaddress-bewal-20261007.zip) uses EPSG:31370. Its zero planar coordinates transform into plausible-looking latitude and longitude inside a broad Belgium bounding rectangle. Check planar coordinates before trusting archived points. Do not reinstate a withdrawn position based solely on matching IDs.

## Municipal centerlines

[Ville de Namur](https://data.namur.be/explore/dataset/namur-filaire-des-voiries-par-section/)
publishes intersection-to-intersection geometry, ICAR street references and
start and end civic numbers per side. Remarks include decreasing ranges.
[Ville de La Louvière](https://www.odwb.be/explore/dataset/voiries-la-louviere/)
publishes lines, speed regimes and direction flags without civic ranges.
Both catalogs specify [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The geometry and ranges may predate current street naming. Neither catalog
establishes independent surveyed residential coordinates.

## Postal street assignments

The [federal French catalog](https://opendata.bosa.be/index.fr.html) separates
current streets with at least one address from empty streets including bridges
and rural roads. The second export assigns the numerically lowest postcode in
merged municipalities. Keep it out of address matching. The addressed export
contains slash-delimited postal names in Flanders and city parts in Wallonia.
A postal alternative describes a zone and need not locate the street within a
specific village.

## Position lineage and practical spellings

The [Walloon ICAR catalog](https://geoportail.wallonie.be/catalogue/2998bccd-dae4-49fb-b6a5-867e6c37680f.html)
describes linking municipal registrations to PICC building centroids. A
second copy of PICC geometry cannot independently validate those positions.
The [NGI POI specification](https://ac.ngi.be/remoteclient-open/ngi-standard-open/Specifications/Vectordata/POI_spectech_EN.pdf)
section 5.1 describes mixed sources, aerial checks and field observations.
It does not give a per-address independent survey reference for residences.

[bePelias](https://github.com/SmalsResearch/bePelias/tree/4b9f67bf3c3e27f5aded844cc1efc03abaab2277/src/bepelias)
(MIT) tries structured and unstructured requests. Its config.py and
bepelias.py describe a sequence that can remove city information and clean
house numbers. The result checker compares postcode prefixes (two digits
by default) and uses similarity tests. Requiring all supplied postcode digits
and an exact registered site for a spelling retry reduces geographic risk.
The documented default import includes OpenStreetMap and Who's On First.
No service comparison is inferred from this source review.

[bpost in French](https://www.bpost.be/fr/tout-sur-les-adresses),
[Dutch](https://www.bpost.be/nl/alles-over-adressen) and the
[2025 addressing guide](https://www.bpost.be/sites/default/files/commercial/masspost/2025/Masspost_EN_1_Addressing_and_franking_2025_01.pdf#page=17)
document street-type abbreviations. The operator recommends full forms
when space permits. Test shortened spellings separately from locality typos.

### Walloon roads and civic extensions

The regional [road markers](https://geoportail.wallonie.be/catalogue/b1882436-3016-421e-9dfd-0326cca998f2.html)
use distance along a numbered road. These measures cannot serve as house
numbers. The [Namur WFS](https://www.odwb.be/explore/dataset/wfs-filaire-de-voiries-par-sections/information/)
covers the same city as the existing municipal source.

The [BeSt working document, section 4](https://www.belgif.be/downloads/best/20240318_BEST_Address_WG_werkdocument.pdf#page=9)
describes single-letter extensions following a principal number.
A shared principal number suggests a possible street reference.
It does not imply a shared entrance or identify the requested building.

### Residential development boundaries

The Walloon [Plan Habitat Permanent](https://metawal.wallonie.be/geonetwork/srv/api/records/c0d28bbb-d396-44ec-86a9-37bd53af2573/formatters/xml)
maps designated sites using cadastral and sector plans. The
[subdivision and urban planning permits](https://metawal.wallonie.be/geonetwork/srv/api/records/4572f901-7d5e-4fe6-931e-ac19c8fc04fe/formatters/xml)
describe a different administrative process. Both metadata records specify
CC BY 4.0. The geometry downloads returned HTTP 503 during this review.
Neither a planning polygon nor a suggestive street name proves that an
individual dwelling occupies a particular point. Do not use those names
to infer residency or assign an estate centroid to individual numbers.
