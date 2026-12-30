# Housing, component matching and road estimates

Experimental snapshot prepared 2026-12-30 UTC. These records supplement the existing GB address index. UK coverage is incomplete. The three tables have different meanings and must not be summed as additional dwellings.

## Housing completions

[Highland Council house completions](https://www.arcgis.com/home/item.html?id=ff1578bcc166404287aa4f2969328da0), layer 225. Contains Highland Council information licensed under the Open Government Licence 3.0. The [OGL](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/) excludes personal data and third-party rights outside the grant. Do not infer occupants, ownership or entrance positions.

From 30,823 completion rows, the build uses plot addresses, explicit identifiers, postcode and coordinates. It rejects conflicting label links and repeated identifiers across selected labels. It requires the same postcode and district S12000017 in the September 2026 ONS UPRN Directory and a distance of at most 25 m from the reported point. The result contains 8,537 unique UPRNs across 1,399 postal units. Of these, 6,655 labels start with a number and optional suffix. A completion record does not guarantee current residential status.

The API returns a directory point with evidence `housing_completion_uprn`. Request `include=codes` for the UPRN. Provide the complete label. With no postcode, only 7,611 keys are eligible under the locality filter. It checks the end of the label against OS Locator place tokens in the north plus Inverness and Fort William. This is a heuristic. With a supplied postcode it must match the linked postal unit. Preserve [directory and postcode credits](REGISTERS.md) and [Locator credits](STREETS.md).

## Component matching

The [UK Address Matcher cleaning notes](https://github.com/moj-analytical-services/uk_address_matcher/blob/42fdb4eb3d89d089c0d52ee19b0d80184c2f045b/uk_address_matcher/cleaning/README.md) informed the separation of unit and building numbers. No model, source code or address corpus is bundled. For example, the fictional `Flat2, 14 Example Rd, Sampleton` keeps unit 2 and building 14. The parser handles ONE and TWO only after a unit marker and before a separate building number. It preserves letters and avoids swapping numeric roles.

The Copeland register has 10,455 additional lookup keys that tolerate missing commas inside a multi-component label. These keys retain the final comma before the town. A second group of 38,082 aliases accepts a full label with all commas removed and no postcode. This includes numbered, named and non-residential properties. Require an exact normalized sequence including town and any unit identifier, unique across all town splits in the selected register. The ending only gates the index lookup. Return evidence `register_full_label_without_commas`. The match does not establish uniqueness outside the register. Run `node --import tsx bench/unpunctuated.mjs` against the built snapshot. Only a full unique token sequence is eligible. These are aliases of existing properties. They do not add UPRNs.

## Estimates

[OS Open Roads, mature support snapshot](https://www.arcgis.com/home/item.html?id=7514ab2371b642ac93275a10f8611dbc), 7,882 named links in a bounding box covering the former Copeland district. Contains Ordnance Survey data © Crown copyright and database right 2026. Contains public sector information licensed under the Open Government Licence v3.0. Copeland Borough Council, [LLPG notices](README.md#property-points). The road service is historical and may be retired. Review replacements before updating inputs.

For a plain number with town and no postcode, after higher precision lookups, the API can return a street estimate. It requires two numbered residential anchors on the same street in the same town, of the same parity, with a gap of 4, 6 or 8. Both must have the same closest named road link and compatible setback directions. The projected span must be 6–70 m, with limited curvature and setbacks no greater than 35 m. The estimate follows the road and interpolates both setback vectors. No extrapolation. No inference of a particular unit.

The 236 possible gaps on 142 links in 25 localities may include deliberately skipped numbers. Their existence has not been established. Responses use `match_level=street`, `coordinates_level=interpolated` and no target UPRN. Source identifiers refer only to the road and the two anchors. Keep estimates separate from address data.

## Rebuild and checks

[Input URLs and SHA-256](scripts/housing.json). The main build runs `scripts/housing.py` after the directory projection and council imports. Original files are needed because live services change. Compare input terms and hashes on every update. Keep the cache and generated files private.

Run `npm test` and `node --import tsx bench/housing.mjs` after building. Snapshot retrieval tests exercise the actual SDB. For interpolation the build hides numeric residential UPRNs divisible by five before creating brackets. It compares the estimated position with the hidden council point in British National Grid metres. It also measures a straight-line estimate on exactly the same eligible cases. This check uses one register and does not establish independent accuracy or the existence of missing addresses.

## Named properties with two places

The postcode-free fallback accepts a complete registered short name followed by the council locality and a second place, separated by commas in that order. The first two fields must identify one named Copeland register property. The second place must have at least five distinct registered coordinate pairs within approximately 2 km of the property. The build uses an equirectangular distance approximation. Reject a competing primary name in the second place, including raw records excluded from short-name lookup. Unit markers are not accepted in this route.

The result has evidence `register_name_with_nearby_locality`. Proximity does not establish an official postal town or prove that the input refers to this property. Use the evidence field to exclude these suggestions when an exact postal match is required. This adds no source properties or identifiers. Source and attribution are the same [Copeland register](README.md#property-points). Run `node --import tsx bench/localities.mjs` after building the snapshot.

## Stirling numbered labels

[Stirling Council short-term lets register, layer 0](https://www.arcgis.com/home/item.html?id=566fe58c18774c38a192d00e30df5468), also listed by [Open Data Scotland](https://opendata.scot/datasets/stirling%2Bcouncil-short-term%2Blets%2B%2528licensing%2529%2B-%2Bopen%2Bdata/). The council warns of missing identifiers and inaccurate derived locations. Use only the original spreadsheet identifier and a label reconstructed from components and checked against the full spreadsheet address. Do not use the council's inferred identifiers, gazetteer address or map point.

Of 579 records with a supplied identifier, retain 164 distinct numbered labels from granted applications. Require an unambiguous label, identifier and postcode, an exact postcode and Stirling district S12000030 in the September 2026 ONS UPRN Directory, and a valid directory point. Preserve the town and postal town in order, writing an identical town only once. The Worker returns evidence `short_let_register_uprn`. These are licensed accommodation records. They do not establish current use, a permanent residence, an occupant or an entrance. No contact information is included.

Stirling Council. Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Contains Ordnance Survey data © Crown copyright and database right 2026. For coordinates retain the [directory credits](REGISTERS.md). Preserve the attribution and source identifiers on reuse. Personal data and third-party rights outside the grant are excluded. Run `node --import tsx bench/housing.mjs` after the build.

## One-word Copeland house names

For a single alphabetic name of four or more letters require an exact locality, no postcode, a dwelling class RD, RD02, RD03 or RD04, no primary number or secondary unit and a normalized primary name occurring once in the entire source extract. Exclude an indexed same-town street and locality-name collisions. An optional second locality requires the same proximity and conflict tests as the two-place route above. These 857 aliases and 2,736 contextual keys identify existing properties. Evidence is `single_name_locality` or `single_name_with_nearby_locality`. Uniqueness is limited to the extract. Run `node --import tsx bench/housenames.mjs`.

## Scottish short-term let application records

[Scottish Government release FOI/202600536843](https://www.gov.scot/publications/foi-202600536843/) covering all 32 councils through December 2025, released 25 November 2026. Use the [pinned CSV](scripts/housing.json) with scripts/scotlets.py. [Re-use terms](https://www.gov.scot/crown-copyright/) and [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Scottish Government, © Crown copyright 2026. Contains public sector information licensed under the Open Government Licence v3.0. Contains Ordnance Survey data © Crown copyright and database right 2014. Retain the [directory credits](REGISTERS.md) and [historical street credits](STREETS.md). The licence excludes personal data and third-party rights outside its scope.

Of 40,434 application records, keep 12,513 additional numbered addresses in 29 districts. Require a supplied numeric UPRN, an exact postcode and district match to the September 2026 ONS UPRN Directory and a directory point. Strip only leading zeros from the identifier. Accept [granted status 01 or 02](https://www.gov.scot/publications/short-term-lets-data-collection-specification/pages/application-details/) for houses and self-contained flats. Keep all supplied address components in order, including Scottish floor and door identifiers. Exclude conflicting identifiers or normalized labels and addresses already in the housing index. No identifier was inferred. Source record numbers start at 1 after the CSV header. The response evidence is `scottish_let_application_uprn`. A grant does not establish current use, occupancy, or an entrance.

10,291 labels support postcode-free requests. An explicit town normally qualifies. If the town column is missing, require an unambiguous OS Locator street and locality split in the label within approximately 500 m of the directory point. A unique matching street centre more than 1 km away requires a postcode even with a town. No street coordinate replaces the directory point. Supply a postcode for the remaining 2,222 labels. Distances are heuristic and historical streets can be incomplete.

Use a fresh build directory for the added homes.district field. Rebuild the generated client and SDB together. Run `python bench/scotlets.py` and `node --import tsx bench/scotlets.mjs` for parsing and lookup checks. These checks use the source snapshot and do not measure independent accuracy.
