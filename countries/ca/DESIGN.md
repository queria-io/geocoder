# Forward and spatial lookup

The Worker uses a provincial partition (two-letter code), a locality, a named street and a civic number. A unit can prefix the number. An exact civic site does not establish the unit. Preserve alphanumeric suffixes. Treat an optional postal code as secondary evidence and never synthesize one. Postal towns and CSDs can differ. Use both when present. Keep ambiguous matches in the response up to the requested limit.

Fold case and Latin diacritics, normalize punctuation, expand directional and street-type variants through a shared vocabulary. Keep the relative token order for French and English. No inference from a PO box, landmark or intersection alone. The source spelling travels with each candidate.

SDB exact lookups group point rows by street, locality and numeric band. Road keys group by street and locality. Prefer matching points over parity-compatible bracketing ranges. Estimate a position along a sampled polyline using first and last numbers oriented with the geometry. Never extrapolate. An interpolated number does not prove a property exists. Return evidence identifying the regional source row. Use a separate spatial key for near-point searches and a short prefix key for street suggestions. No database or remote geocoding service is needed at request time.

Budget before measurement for ten million sites and 2.5 million segments is several GB including spatial duplicates. Target one manifest, directory and block per lookup with concurrent independent keys. Limit candidate lists, input lengths and batch concurrency. Profile request CPU and isolate memory separately from build consumption.

## Regional coverage and aliases

Use the first comma to delimit a street. Later commas can belong to the official locality. If no comma is present, test up to five trailing words as locality labels. Require a matching street and locality key. Preserve direction and reject house suffixes when interpolating. If all requested keys are empty, try the other spelling of a leading numeric or ordinal street token. This handles grid streets without dropping street type or direction. An ordinal fallback carries an alias field.

GeoYukon fills a missing ODA partition. Active NGUIDs qualify when the number, street and an incorporated or unincorporated locality are available. The locality is an address authority label, with no inferred CSD code. Retain tentative records only in the upstream extract. Building polygons lack a reliable civic link and do not alter coordinates.

The sort order prefers a matching postal code among point rows, then other exact sites, then the shortest eligible interval by house-number span. Equal top priorities mark ambiguity after deduplication by displayed address and coordinates. A road location uses the start, halfway and end coordinates in digitized order with the corresponding first and last numbers. The three samples can cut corners. Reverse lookup searches the surrounding 3 by 3 cells of 0.0025 degrees. It does not guarantee a global nearest result.

## Segment-only results and read limits

A number between the bounds of the opposite parity is insufficient to identify the house. Only when there is no numbered result, return the segment midpoint with street match depth and road_segment coordinate depth. Outside the range do not extrapolate. Do not choose a different town merely to return a result.

One request shares a client per region, including during batch processing. Across requests SDB can reuse its regional manifest and directory. At most 4 MiB of completed range bytes per bucket are retained in insertion order. Never cache pending reads across requests. Each range includes the immutable SDB revision in its path. Publish new files before updating a manifest and retain previous revisions through the manifest lifetime. A missing or partial block is a storage error.

## December register layer

A second SDB directory per region allows the release to retain the original references while varying the presence of the register. It shares the point, prefix and grid keys. Read both SDBs concurrently, sending road keys only to the base layer. A regional lookup may need two manifests and two sets of directory and data ranges. The byte cache is shared across the layers. Across the country 26 directory caches may be live. An unqualified reverse query may therefore be substantially more expensive than a regional one.

The register projection keeps the building coordinates only. A building reference can be the driveway. Group unit records by location, civic address, postal code, municipality and coordinates. Retain the minimum address GUID to trace the result. This does not choose a specific unit. Use street type before name in QC and after name elsewhere. Use the census subdivision as a primary locality and accept the postal municipality as another key. The source table preserves the French CSD label even when only the English label is selected for search.

Prefer matching postal codes and retain base order on ties. Two distinct top-priority coordinates are ambiguous. The address code includes the year of the CSD classification. The Worker does not interpolate from blockface centroids, identify residents or associate units with businesses. The original index can be scored separately using REGISTER=0 in the local evaluation harness.

A trailing unit marker must introduce a token containing a digit. A letter-only suffix is too ambiguous with locality names and street names beginning with a marker. This can leave genuine alphabetic unit labels unresolved.

## Secondary retrieval

Only after a numbered miss, try direct word ordinals and type or direction variants. For a single locality split reuse the autocomplete prefix to check spacing, type and a single edit of a name of at least five characters. Preserve numeric tokens and reject opposing direction suffixes. Skip expansion above twelve labels to bound fan-out. The locality remains fixed. Alternate street types may refer to genuinely different roads. Record the reason and retain competing results.

AUX uses the same SDB schema per province. A b key holds the NAR blockface point for a civic number lacking a building point. An s key holds a representative NRN segment for a street whose bounding diagonal is at most one kilometre. The bound limits the scale of the estimate, without guaranteeing a maximum error against the input. Prefer a matching blockface over a street-only answer.

For numbered Manitoba mile roads, decode the section rows in alternating directions. Convert Web Mercator quarter centres to WGS84. Average four neighbours per corner and retain edges 1.2–2 km long, allowing for variation around one mile and excluding discontinuities. Key by axis and signed integer mile origin. Join intersecting municipalities before indexing. Interpret the civic thousands as a crossing mile and the remainder as a fraction of 160 increments per mile. Try both sides of the principal meridian for north-labelled roads unless a quadrant resolves it. Require a matching municipality and expose quarter identifiers. The municipality can intersect only part of the theoretical edge. Never count an estimate as an observed point. Polygon interiors can be hundreds of metres from the road.

### Manitoba route extensions

Four-digit civic numbers may omit the leading zero of a crossing mile. A separate bearing can qualify a north road. For a numbered highway, intersect named NRN roads with the survey edges, pair consecutive crossings for the same route, and keep 1.2–2.25 km chords. The upper bound approximates a diagonal across a one-mile square. Keep the NRN feature IDs at both ends and require the supplied municipality. A chord ignores curves, and junctions or disconnected stretches can create more than one pairing. Return competing candidates. A grid match can precede a blockface found only through an alternate label.

On a remaining numbered miss in Manitoba, use the two nearest bracketing address points of equal parity in the same 100-number band, from the same provider and subdivision. Reject duplicated endpoint numbers with conflicting positions and spans above 200 m to stay on short blocks. No extension beyond the two observed numbers is permitted. Return both record identifiers and mark the coordinate as interpolated. Do not infer property existence from this estimate.

### Civic spelling evidence

For a numbered miss in Manitoba, try written English ordinals through twentieth in both directions. Reuse the ordinal suffix validator, preserve the direction in generated variants, then allow a missing direction as an alternate. Do not map an explicit opposite direction. Resolve the American spelling of centre to the Canadian form. Within the existing same-town prefix candidates, allow a single adjacent transposition of a stem of at least five characters with identical street type, direction and numeric tokens. No new index or regional lookup is required. These rules are limited to Manitoba because only that province was assessed for their effect.

### Ontario road locality labels

Ontario NRN side records often use legal names such as City of Kingston. After point, numbered road and blockface misses, try City, Town, Township, Municipality and Village followed by “of” and the supplied town. Use a single SDB multi-key call on the existing regional road layer. Only consider a single street/locality split and a numeric civic token matching the range and parity. The sum of distances from start to midpoint and midpoint to end must be at most 1 km. This limits the extent of interpolation when inferring a locality. It cannot limit error caused by selecting a different street. Preserve the original label in evidence.municipality_label, expose municipal_prefix as the alias, and flag competing results. Retain original labels on ordinary exact queries.

### Manitoba street references

On a miss with a single locality split, check the existing street prefix entries for equivalent village suffixes (Vill, Villge, Village) after removing spaces in the stem. Preserve the suffix class and all digits. This reuses the bounded candidate lookup.

When stronger evidence fails, a point on the exact street and in the same hundred band can locate the street. Use an unsigned civic number from 1 to 9999, excluding long rural grid numbers. Allow a difference of at most four, equivalent to two usual same-side increments. Skip alternate street labels and any road hit. Require tied nearest points to agree on provider and census subdivision and lie within 100 m of the first point. Return their mean, both levels set to street, with source IDs and the numeric gap. Neither the house number nor the postal code of the neighbour appears in the result. A small numeric gap does not guarantee short physical distance. No new index or range request is needed for this step.

### Street spread and census subdivision labels

The neighbouring-point rule above was revised after observing disconnected number ranges. Reject this fallback if any numeric point in the same hundred band lies more than 1 km from the nearest witness, the severe-error threshold. For a compact band, permit up to ten numbers of separation (five typical same-side increments). This requires at least two different numbers, a single census subdivision and all points within the existing 200 m block scale of the witness. Keep the 100 m tie check and return street precision only. These tests reuse points already read.

On an otherwise empty Manitoba lookup with one parse, try three qualified locality keys together in one SDB call. Manitoba's municipal boundaries use a single municipal name for some census labels ending in (North), (South) or (Part). Require the actual parenthesized suffix on the source subdivision, the same normalized base, street and exact civic number. Retain distinct locations, source subdivision label and original code. This avoids treating a plain directional place name as a subdivision. No new index is built.

### Manitoba spelling and directional ordinals

A query for a written ordinal and a numbered street with a trailing compass direction can miss both the original prefix and the literal ordinal alternate. On a miss, search the first three characters of each validated ordinal form together in one call. Only a query without a trailing direction may infer one from an indexed label. Prefer the other usable forms. A bearing inferred this way requires an exact civic number at a site or blockface. Allowing street-range interpolation after both transformations increased severe errors in development.

For local abbreviations, keep the suffix position and any trailing bearing intact. Try French leading types in suffix order and move a leading direction to the end only for a typed, non-numeric street. These candidates follow the existing bounded alternate lookup. CL is a local variant. Canada Post lists CLOSE for Close and PT for Point in its [street types](https://www.canadapost-postescanada.ca/cpc/en/support/articles/addressing-guidelines/symbols-and-abbreviations.page).

A prefix search cannot recover an early spelling error. Add a Manitoba AUX key `t|locality|ending` for the last three letters of the first street word from NAR building points. Require an alphabetic word of at least five letters. Omit groups over 64 labels to bound scanning on frequent endings. Fetch this key together with existing auxiliary keys when the original number band and road are empty. After stronger candidates fail, run the existing spelling and transposition checks and read up to 12 matching point keys in one call. Keep only exact civic numbers. The three-letter ending alone never justifies an answer. Every coordinate still refers to a source point.

The new 15,029 label rows grew AUX-MB from 2,120,356 to 2,241,532 bytes using the existing SDB exact engine. Older auxiliary indexes return no ending candidates. Rebuild AUX-MB before measuring the new path.

### Manitoba point labels across languages

The prefix suggestions use census subdivision names. The existing ending lookup also covers postal localities. Reuse it to find a missing or extra trailing direction on an otherwise identical label. Two different explicit directions still conflict. After earlier lookups return no hits, try a bounded list of municipal spelling and type variants. For example, a leading French type can occur after the name, with a direction at the very end. CH and PROM follow [Postes Canada](https://www.canadapost-postescanada.ca/scp/fr/soutien/sujet/directives-adressage/symboles-et-abreviations.page). The additional spellings and translations are candidate hypotheses. Each needs a point with the requested civic number in the same locality. None of these new variants can trigger range interpolation. Existing SDB files suffice.

For Manitoba point records only, when the normalized municipality supplied by the user equals the source subdivision after stripping a parenthetical North, South or Part, display that municipality and retain the source subdivision in evidence.subdivision_label. This also applies to exact postal-locality lookups. A supplied qualified label keeps its qualification. Coordinates and subdivision codes are unchanged by this display choice.

### Manitoba point bands

Point keys group civic numbers by hundreds. A nonempty band can consist
entirely of different numbers. Keep it available to the existing nearby
street estimate, then discard those unrelated points before attempting
locality and suffix variants. Keep road ranges eligible for interpolation.
After stronger evidence fails, try road allowance abbreviations, route
class order and joined words against civic points in the same locality.
The new road forms retain supplied compass directions. The lookup still
requires the requested civic number including any suffix. No extra index
or runtime data source is needed.

### Blockface-only streets in Manitoba

The main street suggestions do not include streets represented only by
blockface points. In AUX-MB the SDB key `u|locality|prefix` stores distinct
street labels under their first three characters, with the same 64-label
limit as the suffix directory. Request it alongside the existing auxiliary
keys. Only after stronger matches fail, compare the labels with the existing
street rules. For spacing, accept a split possessive s after the initial
word. Other word breaks were unreliable on long roads. Resolve at most
12 candidate labels with the complete civic number and locality against
the existing blockface keys. Report blockface coordinates and source
evidence. The old index remains readable with no extra matches.

### Ontario municipality names

If all usable variants would change the street type or infer a direction,
check the unmodified street against the existing legal municipality forms
before accepting a variant. Require a compatible address range and the
existing 1 km segment bound. Keep exact civic points first. Retain the
variant if no such range exists. This can trade building precision for
a more reliable street identification.
