# New Zealand address evidence (2026-12-30)

[LINZ NZ Addresses](https://www.arcgis.com/home/item.html?id=3632c8130f034ff8bbfb122a50533550) is the national physical register. Territorial authorities notify the Surveyor-General under s319 of the Local Government Act 1974. LINZ maintains AIMS and publishes weekly on LDS. Check the service revision separately. Keep address_id for provenance. Road ID links to [addressing lines](https://www.arcgis.com/home/item.html?id=09ff3b0ab03f498f96170a8ee7d3ab5f). These lines can exist without addresses and do not supply left/right ranges. [Roof outlines](https://www.arcgis.com/home/item.html?id=ef40ae8beaff4b6eb43f3c6971b34d1b) come from aerial imagery. A nearest roof could be a shed. A facility boundary can span parcels. Neither establishes the street number.

Scope follows the NZ register including Chatham Islands across the antimeridian. Do not infer coverage of Cook Islands, Niue or Tokelau (CK, NU, TK). Retain Māori spelling. Compare without macrons and punctuation but preserve alternative candidates. Do not translate place names, expand an initial St as Street, drop directions or turn numbered highways into house numbers.

[NZ Post addressing guidance](https://www.nzpost.co.nz/personal/sending-in-nz/how-to-address-mail) distinguishes delivery from geography. A unit may precede a slash, the civic number may have a letter suffix or upper endpoint, followed by road, suburb/locality, town and four-digit postcode. A rural delivery route replaces the suburb and its mail town may differ from the physical town. Never infer the territorial authority from the mail town. A box, private bag, floor, building name or intersection alone does not establish an allocated address. Retired names need dated alias evidence. No postcode rights or boundaries inferred from AIMS.

## Code reviewed

|Source snapshot|Mechanism and transfer limits|
|---|---|
|[Nominatim](https://github.com/osm-search/Nominatim/blob/d871eb6/src/nominatim_api/search/db_search_builder.py) GPL, PostgreSQL/PostGIS|Token assignments build alternative searches with additive penalties, optional postcode and near constraints. Distinguish explicit and omitted evidence. Interpolation requires mapped ranges.|
|[Photon](https://github.com/komoot/photon/blob/1b102de/src/main/java/de/komoot/photon/searcher/QueryReranker.java) Apache 2.0|OpenSearch candidate retrieval followed by normalized prefix and alternate-name scoring. Accent-sensitive reranking can distinguish folded collisions. Use a separate local NZ dump for comparison only.|
|[Pelias API](https://github.com/pelias/api/blob/48f7c88/middleware/confidenceScore.js) MIT|Combines hit score distribution, parsed name and component checks. Relative confidence depends on which hits are returned. Prefer reporting ties. Separate interpolation service needs source geometry.|
|[libpostal](https://github.com/openvenues/libpostal/blob/25099c5/src/address_parser.c) MIT|Sequence prediction uses token features and label history. A parser does not supply coordinates. Avoid runtime model and training data dependencies.|
|[OpenAddresses](https://github.com/openaddresses/openaddresses) and [Overture](https://docs.overturemaps.org/guides/addresses/)|Discovery only. Importing another copy of LINZ would not create independent observations.|

These global search services require separate data imports. No hosted endpoint or third-party prediction feeds the register. No verified open national bulk locator emerged from searches for NZ geocoder, LINZ geocode, wāhitau and Aotearoa ingoa wāhi. Several apparent council services are restricted locator views. Search results are not evidence of permission to run bulk requests.

[Potential biases due to geocoding error](https://doi.org/10.1016/j.healthplace.2008.09.002) motivates stratifying by place. [Emergency dispatch geolocation](https://doi.org/10.1186/s12942-023-00347-2) motivates distinguishing location definitions. Neither supplies an NZ baseline here.

## Rural measurement

The [New Zealand analysis of official records](https://doi.org/10.1016/j.healthplace.2008.09.002) found 91% of urban and 38% of rural offences accurately mappable in the best year studied. These historical source-quality figures are specific to the records examined. [A rural disease surveillance study](https://doi.org/10.1111/j.1440-1584.2002.tb00015.x) reports ratios of unmapped notifications to rural notifications ranging from 1.3 to 10.2. Dropping missing answers can change regional comparisons. Retain all-input counts, stratify by plot size and seek separate evidence for rural access points.

Both [Stats NZ population](https://www.arcgis.com/home/item.html?id=89cdf6b91fe14593889dffbf64fb8bab) and [dwelling counts](https://www.arcgis.com/home/item.html?id=2c6d192fa68e48efb7cfa5ef25cc1282) are 2023 census products. Do not interpret current address counts divided by those dwelling counts as probabilities. Separate units, commercial premises, proposed sites and changes since the census affect this ratio.

## Waimakariri residential evidence

The [district numbering policy](https://www.waimakariri.govt.nz/consents-and-licences/property-and-lims/property-numbering) distinguishes rural RAPID and urban Australasian numbering. The council assigns both and reports new numbers to LINZ. A council rating extract can therefore share the origin of the register's street numbers, even where its physical boundaries and aerial measurements were obtained independently.

[LINZS30300, Appendix C, Tables 6 and 7](https://www.linz.govt.nz/sites/default/files/30300-Rating%2520Valuations%2520Rules%25202008-%2520version%2520date%25201%2520October%25202010%2520-%2520LINZS30300_0.pdf) specifies actual land use. Codes 91 and 92 denote residential single unit excluding bach and multi-unit respectively. Codes 21 and 22 are lifestyle single and multi-unit. These are rating-unit classifications. They do not establish occupancy, an individual apartment entrance, or an urban boundary. The separate valuation category is unsuitable for this purpose because it concerns highest and best use.

## Road access and routing labels

[Hurunui District Council](https://www.hurunui.govt.nz/property-rates/rapid-numbers) describes assigning the rural number from the distance in metres along the road to the main vehicle access, divided by ten and adjusted for parity. Several dwellings using a single access may receive letter suffixes. The council also notifies LINZ of changes. Inferring a particular roof or entrance from a plot centroid is unsafe. Council numbering and national register labels can overlap. The [NZ Transport Agency travel list](https://www.journeys.nzta.govt.nz/highway-conditions/traffic-and-travel-list-view?panel-type=filters) uses SH route labels. The route probes test generated shorthand, without importing traffic records.

## Official road bodies and alternative place names

[LINZ road data](https://data.linz.govt.nz/layer/123110-nz-addresses-roads/) separates the road body from its type and suffix. In a council assessment file the body may appear without the type. Retaining the official body avoids treating any final word as removable.

[LINZ suburbs and localities](https://www.linz.govt.nz/products-services/data/types-linz-data/suburbs-and-localities-data) and the [additional name table](https://data.linz.govt.nz/table/110593-suburb-locality-additional-name/) distinguish names in use from [major place names](https://data.linz.govt.nz/table/113014-suburb-locality-major-name/). The national [LINZ service](https://www.arcgis.com/home/item.html?id=cfe52bdf2a76491d86c4f433957f2460) provides combined attributes under CC BY 4.0. We interpret commas in additional_name as separators. This is a parsing assumption. Shared names and authority boundaries limit recall. The attributes include non-residential features such as bays and islands. No population estimate enters ranking.

The [Selwyn RAPID form](https://www.selwyn.govt.nz/property-And-building/property-numbering/document/Rapid-Number-Form.pdf) asks for the vehicle entrance coordinates and includes a field for notifying LINZ. The [Fire Service response on data.govt.nz](https://data.govt.nz/datasetrequest/show/21) describes the council to LINZ to emergency services data path. A form alone supplies no georeferenced observations. Do not count a second distribution of those addresses as independent evidence.

### Locality and authority evidence

[LINZ guidance on suburbs and localities](https://www.linz.govt.nz/guidance/place-naming/propose-place-name/suburb-and-locality-names) discusses the risk of confusion between similar place names. The [address guide](https://www.linz.govt.nz/sites/default/files/useful_info_for_working_with_addresses.pdf) also distinguishes delivery towns from physical locations. Treat a caller-supplied middle field as evidence with alternatives. A town label may also be a suburb elsewhere.

Nominatim's search geocoder adjusts result quality using name evidence and importance. On the NZ development data, replacing the first candidate with the one on the most populated street, in the largest locality or in the largest town caused additional errors. The population experiment used LINZ estimates where available. No OSM-derived importance data entered the Worker.

### Property centres and field order

The [LINZ description of locality boundaries](https://www.linz.govt.nz/products-services/data/types-linz-data/suburbs-and-localities-data) describes an administrative addressing record. A council street field may already contain the town. Appending a locality and authority can therefore reverse the usual locality and town order. This pattern was observed in Canterbury development data.

[Building Consents, Queenstown Lakes District Council](https://www.arcgis.com/home/item.html?id=63e6088babc544e3bebbbe2c93ad4847), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The council describes points at the centre of the associated property. We filtered, grouped by property, transformed NZTM2000 coordinates to WGS84 and computed aggregate distances. These centres may differ from entrances. The original parcel lineage and address allocation may overlap with government records. Use only as an external proxy, outside the index.

### Additional names with several possible localities

In the [LINZ locality layer](https://www.arcgis.com/home/item.html?id=cfe52bdf2a76491d86c4f433957f2460), Hauraki Gulf appeared on 363 Auckland features after expanding comma-separated names and authorities in the December snapshot. Even canonical names may recur in one authority. The [NZ Addresses service](https://www.arcgis.com/home/item.html?id=3632c8130f034ff8bbfb122a50533550) exposes locality text without a corresponding locality feature ID. A name-only join can assign a point to the wrong feature. The boundary check uses the same locality revision and selected WGS84 rings. Crown copyright (c) - Land Information New Zealand, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The geometry check supplies evidence about membership, with no guarantee that a label is used for postal delivery.
