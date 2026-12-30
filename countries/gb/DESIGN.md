# UK postcode baseline

Use unit postcodes as the first measurable level. Preserve raw units and quality indicators outside the index. Use quality 1 through 3 for Open Postcode Geo. The alternate Code-Point input uses PQI 10 and 20. Never infer a dwelling from a unit. Unmatched premise text has no influence on the point. Even contradictory locality text can produce the unit's point. Postal evidence alone cannot establish a street, a council for a premise or a door. No verified ranges are available for interpolation.

Normalize Unicode width, case and postcode whitespace. Require a single terminal unit with optional country suffix. Reject common non-physical routing forms. A missing code yields no result. Do not silently substitute a nearby spelling. Consult [research](RESEARCH.md) for address types outside this baseline.

Use one SDB exact index. P keys retrieve units. A keys store up to 20 lexical completions per prefix of at least two characters. G keys group units by floor of degrees times 100 on each axis. Read the surrounding nine cells together and return at most five representative points within 500 m, ordered by rounded distance then postcode. At 62 degrees a longitude cell spans about 522 m. This search never determines polygon containment. Check maximum group sizes before release.

For N eligible units the index input has at most 8N records before compression (two spatial and postal entries plus up to six prefixes). A request submits one logical multi-key lookup per input. Physical ranges, manifest reads, serial depth, transfer size, CPU and peak memory require measurement. Limit batch concurrency to four and scope clients to a request. The SDB build budget is 1.8 GB. This is independent of the Worker memory budget.

## Snapshot-specific checks

Accept a constituent country after a postcode only if the directory agrees, including Cymru and Alba. The alternate Code-Point adapter lacks the same country labels and abstains on these suffixes. Country names before the unit are ordinary address text. The country in the Open Postcode Geo projection is used internally for grouping. It is never returned as a district code.

Keep one SDB metadata map per isolate and one client per request. Only completed metadata reads cross request boundaries. The batch shares an in-flight lookup per unit within that request. The client and the source metadata must be released together with an immutable index. Reverse ranks lightweight point references before formatting up to five responses. The 25-row cap limits simultaneous decoding and response growth. No reverse point establishes a postal boundary.

## Number and street evidence

An additional SDB exact table uses the primary number with optional single-letter suffix and the normalized street. Preserve directions, remove apostrophes and periods, and expand selected final street abbreviations. Retain source spelling for display. Reject explicit ranges, groups and apartment prefixes from this route. Postal fallback can still apply. There are 65,314 keys and at most 122 rows per key.

With a valid postal unit, fetch the postal and designation keys concurrently. Require the same country and at most 100 rounded meters from the unit point. This conservative distance covers about 92% of the development sites at postcode precision and limits collisions across common streets. Rank by distance, breaking ties by source reference. A nearby point does not prove postcode membership. Locality tokens preceding a code are not checked. Without a postcode require the exact locality supplied by the register. English heritage records have no locality labels. Copeland uses the council street town. Sort ties deterministically and return at most five candidates.

A designation can cover an entire complex. A property point represents a register entry. Neither identifies an entrance. An individual result includes a source record, its release digest and attribution. For postcode-assisted results retain both sources. Do not infer number ranges or interpolate. Version 1675daa uses five SDB files totaling 91,021,663 bytes.

Revision 92f699a extends the same two tables to 85,593 numbered records. The 25,345 additional records add 974,204 bytes to the preceding snapshot. Total size is 91,995,867 bytes. The five files include the manifest. Of the numbered records, 49,126 have a locality label. Multiple candidates can share a locality and key. A label does not guarantee unique resolution.

## Expanded register

The property export keeps one row per accepted UPRN without lookup aliases. The SDB projection adds 3,863 secondary keys for multi-word building names that are unique with the street town among all 38,259 input records. Exclude properties with a primary number or secondary label from that shorter lookup. Keep unit labels and building names separated by commas for the full lookup. A number is never interpolated. Treat a property point shared by several units as a property-level location.

Keys beginning with Q encode the complete compound label. Keys beginning with N include both the building name and town. Neither route can omit the town. The original numbered route can use the postcode proximity check. Each source label remains inspectable on the result. The initial five-file index occupied 92,627,091 bytes.

## Recorded ranges and two localities

Retain ascending, unsuffixed primary ranges as literal Q labels, including any unit. Reject secondary ranges. The 162 additional records include 50 with a secondary label. The five files total 92,636,195 bytes. The projection has 98,330 source records and 3,863 aliases.

A failed full-label lookup can incur one further exact read for a number and street followed by two distinct place names without a postcode. Both places compete against the same key. Require exactly one matching row across both places and require that row to come from the local register. The unmatched place is unverified. A unique result in a partial index does not imply a unique national match.

## English built-up areas and identifiers

The files scripts/bua.json and scripts/links.json pin all additional downloads by URL and SHA-256. Use the same source archives when rebuilding the Worker and its SDB. The local designation build generates .cache/outlines.ts before bundling.

Intersect the 36,467 numbered English designation points with 7,147 statistical built-up areas in EPSG 27700. Keep an area only if the point lies strictly within one polygon and the normalized name is unique across those areas. Drop area labels where the street key and locality collide in the index. This adds 31,991 place labels and zero invented points. The five SDB files total 92,773,018 bytes.

For each of three council outline snapshots, retain a unique numeric national list reference with one unique UPRN across the extracts. Count identifiers even within multi-ID fields when rejecting duplicates. Reject ended records, invalid polygons, multiple rings and distances over one metre between the official point and its outline. The threshold is a consistency filter, not a claim of positional accuracy. An identifier lookup uses the list reference, never nearest-neighbour assignment. Only report the identifier with codes requested.
