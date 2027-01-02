# Spain standalone Worker design

The search unit is a portal, possibly shared by many dwellings. Store the official road class and street, municipality name and INE code, postal code, number including extension and original point key. See RESEARCH.md for shared territories and the difference between a cadastral centroid and a surveyed entrance.

Build from the pinned provincial Parquet files. Precompute exact SDB keys. A street groups number evidence so that an attempted number and a street fallback can use the same read. Keep city and postal evidence separate. Verify returned fields, including suffixes, before reporting a number. On ambiguity return distinct candidates with an explicit ambiguity flag. Prefer verified number, municipality and postal agreement, then deterministic identifiers. Do not guess a house from a PO box. If the requested number is absent use the bounded midpoint below when possible, otherwise a labelled street sample. No road interpolation without verified ranges and alignment.

Target one parallel group of lookup keys after loading the manifest and directory, with a second lookup only for indirect keys. Limit batch concurrency to four. At 64 KiB per block, four lookups per request and four active requests would account for roughly 1 MiB of raw blocks before decoding, excluding directories and runtime. A 100-byte point representation would cost 1.6 GB before compression per full copy. These are planning estimates. Measure directory growth, hot streets and workerd memory before deployment.

The k column is prefixed s: for city and street, z: for postal to city, m: for municipality alternatives and a: for three-character street prefixes in a city. Province 53 in the staging path is a code prefix for shared territories, not a province. The source can have multiple matching k rows. Each street value has a display municipality, INE code, road type, name, point type and an array of number plus extension, postal code, integer microdegrees and original ID. Latitude comes first. Longitude keeps its sign. A fallback samples the middle record in identifier order, not a geometric centre. A portal can be based on a parcel centroid.

## Retrieval and limits

Reverse search has its own SDB root. Each r: key represents the signed integer floors of 500 times latitude and longitude. At latitudes up to 44° the narrowest side of a 0.002° cell is about 160 m. Nine neighbouring keys therefore cover the 150 m search disk, including at cell edges. The shared distance function rounds to metres. Sort actual portal points by distance, then identifier. Exclude PK markers. This identifies a nearby record, not administrative containment.

Autocomplete uses the first three normalized street characters after the city or postal lookup. Filter the full prefix before fetching up to 20 names. For postal input without a named city, at most 32 municipalities and 96 street keys are inspected. These caps bound fan-out and may truncate coverage. Ties are flagged among retrieved results. The current service rejects postcode conflicts. It does not infer an unobserved number, use an external API or attempt a parcel lookup.

The standalone Hono entry reuses request accounting, error responses, parameter validation, concurrency control and geographic distance from the shared Worker. Keep completed SDB metadata separate per root, share one reader per batch and never cache a request promise across fetches. The local harness follows the earlier country harness, with an instrumented range reader. Its Japan mode reads only a fixture town table. It does not perform Japanese forward matching.

A comma-delimited floor or labelled building component after the portal is not part of the street. When no delimiter or postcode exists, try the last number before a text-only locality. Keep named municipalities strict first. Only when there is no street hit and both a postcode and a number are present, inspect municipality spellings attached to that postcode. Allow one edit, or two for names of at least eight characters to keep the proportion of changed characters small. A repair requires one such name and matching number and postal evidence. Report municipality_corrected on forward candidates. A typo elsewhere can still leave no match.

Use a 12 KiB SDB target for forward and 64 KiB for the separate reverse client. A row larger than the target is still read as a whole. Smaller forward blocks increase cold directory traffic. The build generates both client modules independently so that the last build cannot overwrite the other configuration.

## Missing portal numbers

For a missing positive integer n, use the midpoint of n−2 and n+2 only when both are unique in the filtered street group, have distinct IDs and share a known postcode. Limit the span to 200 m to keep the estimate within 100 m of each endpoint. This bounds the distance to the evidence, not the error to an unknown target. It assumes locally sequential odd or even numbering. Disconnected settlements, bends, irregular numbering and parcel centroids can break this assumption. No extrapolation, road geometry, suffix inference, suggestions or kilometre markers are involved.

Keep the street label and the original tie order. The estimate requires two linear scans over already fetched points and no index changes or additional reads. When the primary street is absent the separate section lookup below may apply.

## Census section lookup

The INE street directory assigns ranges to sections. Each join uses the municipality code and street code for VIAS, and municipality, district and section for CUSEC. The January 2026 inputs yield 1,323,317 eligible rows and 689,309 SDB keys. The exact key combines the postcode and street name after removing only recognized trailing particles in parentheses. Postal and municipality codes stay strings. A returned candidate must match the normalized municipality, road class, side parity and inclusive range. Skip suffixes, pseudo-streets, unnumbered ranges and kilometre posts. Multiple qualifying rows cause abstention with an ambiguity flag.

GDAL selects a point on the surface and checks containment before projection to WGS84. The distance to the farthest envelope corner in EPSG:25830 must be at most 1,000 m. This screens out broad sections at the evaluation threshold. Actual error can exceed it if sources disagree or section assignments change. No road alignment or individual building location is inferred.

The section-only SDB occupied 28,125,827 bytes before the line enrichment below. The client opens it lazily. Direct street hits skip it. A miss can trigger alias, postcode and section reads together. Primary aliases and spelling repairs retain precedence. A conflicting primary street suppresses a section answer. Avoid mixing these results with confirmed portal counts.

## Locating a range on a line

A unique eligible range can supply a line estimate even when the entire section is too large. The existing SDB row optionally carries a line type, coordinates, extent and source identifiers. This introduces no additional lookup. Order of preference:

1. **Street axis in Andalucía.** Require one non-empty geometry for the ten-digit INE street code, the same municipality prefix and the same normalized official name. Transform the line from EPSG:4258 into the section CRS and intersect it with the assigned polygon. No buffering or extrapolation. The source records the CDAU id_vial alongside both INE row IDs.
2. **Shared boundary in Spain.** Restrict the opposite parity to the same street code, municipality and postcode. Require a single overlapping opposite range in a different section that covers the interval allowing the one-unit offset between odd and even numbers. Intersect the two section boundaries. This is a proxy because the shared edge can extend beyond the street or follow a different feature. Return both section codes and both range row IDs.
3. **Section interior.** Keep the existing section rule when neither line can be used.

For either line, reject zero length and isolated tangent points. Sample the point on the geometry nearest to the envelope centre. Limit the most distant envelope corner to 1 km from the sample in projected metres. This limits the span of the evidence. It cannot bound error to the actual entrance. A sample does not infer house numbering direction or certify a number.

## Selecting an observed street sample

When exactly one record exists across the two adjacent same-parity numbers (n−2 and n+2), use that portal as the street sample if all filtered points share its known postcode. A suffix, kilometre marker or suggestion cannot trigger this selection. Preserve the prior tie key, street label and street_sample level. The source ID identifies the sampled portal. No coordinate is extrapolated or treated as a match to the requested number. If both neighbours exist, keep the existing midpoint safeguards. Duplicate adjacent evidence cannot trigger the single-neighbour rule.

## Sparse numbering

When the same-parity rule yields no estimate, search the already filtered street for the smallest absolute difference from the requested integer. Require one shared, known postcode and ignore suffixes. Except for consecutive numbers, require observed numbers on both sides of the request. This prevents a lone distant endpoint from winning simply because a query is outside the street's observed range.

Use a unique closest record. For a tie, accept only two different numbers with distinct IDs no more than 200 m apart, reusing the span bound of the midpoint rule. Select the lower number deterministically. More ties, a repeated number or a wider separation leave the default sample unchanged. Return the observed point as street_sample, preserving the previous ranking and source ID of the selected point. No additional SDB reads. A shared postcode and street name can still span several settlements. An observed range does not establish continuity or the existence of a portal.

## Explicit settlement names

One municipality and postcode can contain several settlements with the same street name. The ordinary key does not distinguish those places. Preserve that path for unqualified queries. For a numbered street followed by a comma-delimited settlement and a postal block, query only the locality SDB. This syntax requires both postcode and municipality. A settlement may start with a district number. Unit removal precedes this rule. Municipality commas after the postcode stay in the municipality field.

The street key groups normalized municipality and street (`l:city::street`). The empty component separates this revision from the earlier locality-specific key. Filter the resulting groups by normalized settlement before ranking. The build retains separate groups for different original labels and settlement IDs. Only Portal rows with a nonempty settlement distinct from the normalized municipality and a named street are eligible. One shared SQL macro handles primary and locality normalization. The locality label and ID follow the points in each group. The same postcode check, ranking, ambiguity detection and numeric guards apply inside these groups. Avoid guessing a different settlement from a matching number, a municipal alias or an INE range. This sacrifices some answers when a settlement has no usable neighbours. No reference settlement ID is passed into the matcher.

The Worker opens one additional SDB client lazily. Qualified requests start with one group of lookup keys in this index without a primary lookup. Ordinary requests do not read the locality index. For an incremental rebuild from the pinned provincial Parquet, run `LOCALITY=1 python scripts/entries.py` then `SUPPORT=1 python scripts/entries.py` and `LOCALITY=1 node_modules/.bin/sdb build`. Audit the complete root with `python scripts/audit.py`.

## Settlement fallback after a missing street

Include the support key with the street keys in a single SDB many lookup. Use its result only when the qualified street lookup is empty and no conflicting portal was found. The support key shares the municipality prefix with its street keys (`l:city::@postcode:settlement`). This groups related records in the same sorted key range. Never override a known street with conflicting postal evidence. Build these rows with `SUPPORT=1 python scripts/entries.py` before the locality SDB build. They use the same pinned CartoCiudad Parquet.

Keep one municipality and settlement ID per key. For each named street retain four coordinate extremes, their source IDs and a count. Cap a key at 128 street groups to bound work per miss. Exclude every queried street spelling before combining bounds. Require at least two points and two distinct contributing IDs. Reject a bounding rectangle whose diagonal exceeds 1 km to avoid reporting the centre of a widely dispersed group. The rectangle bounds the supporting data only. It cannot guarantee the distance to the requested address.

The result is the middle of the rectangle, which need not be a building or an accessible location. Label both the returned address and match as a locality. The source IDs are ordered south, north, west, east and can repeat. Excluding the requested street allows testing the complete absence of its point data without using its positions for the fallback.


## Conflicting locality evidence

For an explicit settlement, retain the groups for that settlement as candidates. Inspect the other retrieved groups for an exact number (including any suffix) and postcode. Whenever another settlement has that number, set `ambiguous=true`. Return only direct matches or bounded same-parity midpoints in the requested settlement. Withhold street samples and locality estimates, even if that leaves no result. The two surrounding numbers must already meet the midpoint safeguards above. A competing group is never a coordinate source. The check covers the same street-name alternatives as the normal lookup. It cannot detect conflicts with unrecorded places or places omitted from the locality index.

A separate N before a number may be a number marker or the end of the official street name. Try both spellings in one lookup. An explicit Nº or N. remains a marker. No changes to postcode checks or the ranking of verified numbers.

The combined read saves a round trip on misses. Successful queries also fetch the bounds and may read additional street groups. This increases bytes and CPU. Never install an index and Worker from different builds. Rebuild the derived locality index from the original Parquet when upgrading from the previous revision. The SDB file format and public source tables are unchanged.
