# Address retrieval

Address evidence belongs to the allocated unit or civic number on a named road, then suburb and town. A territorial authority describes the physical point. It can differ from a postal town. Use only Current LINZ records, including outlying islands as supplied. Keep source spelling and identifiers through every path. AIMS locations do not promise entrance or rooftop precision.

Build one SDB SSTable using two key namespaces. The civic key is the literal compact unit/number and four folded road characters. This shares one lookup with numbered autocomplete, keeps typographic aliases at query time, and avoids enumerating suffix splits over the network. Retain letters, slashes and range hyphens in the number. Normalize Māori vowel length, apostrophes, case and spaces in the text. Compare the complete road and locality evidence after retrieval. Validate abbreviation expansion at road boundaries. Preserve competing localities and deterministic address ID order for ties. Never silently remove a unit. A postcode and RD route alone have no corresponding field. Never geocode a box or private bag. Do not invent numbers between sites or snap to nearby buildings without a source relationship.

Reverse lookup uses 0.003 degree buckets and their eight neighbours. Within NZ extend only to 150 metres, less than the narrowest bucket width there. Use the shared distance approximation. This is nearest-address evidence, not polygon containment.

Plan for roughly five million entries with both keys, below 1 GB at 200 bytes per entry before compression. A warm civic lookup targets one 128 KiB uncompressed block plus metadata on cold requests. Block splits may require additional reads. Per request use a new SDB client and share completed metadata only. Bound batch concurrency at four. Target 14 ms CPU and 128 MB per isolate. See measurements before relying on these estimates.

## Decisions after development tests

* Abbreviate whole type words even when followed by a direction. An abbreviation in the first position is expanded on miss only when followed by another abbreviated type. This avoids interpreting every leading St as Street.
* An exact locality, postal town label present in the physical register, or territorial authority can constrain the candidate set. Unrecognized locality text prevents a confirmed result. Numeric postcode evidence is stripped and never validates a match. Both abbreviated and complete road names require the complete remainder to match an allowed locality sequence.
* If tied candidates have the same town and authority, use a second SDB table keyed by folded town to prefer the site closer to the median latitude and longitude of the town within the authority. Keep the ambiguity flag and alternatives. This heuristic can favour central sites over outlying ones.
* For an absent plain number, accept a midpoint only if the two same-parity neighbours at ±2 are unique, on the same named road, in the same locality and authority, with explicit locality evidence. Require a separation of at most 200 m so the midpoint is at most about 100 m from either endpoint. This bounds the geometry only. No road curvature, unit placement or actual allocation is established. Report street evidence and both source IDs.
* Numbered autocomplete applies the four-character retrieval key before matching a prefix. Very short prefixes have incomplete recall. Reverse returns nearby records and the rounded distance, even when several units share a point.
* After the original freeze, a failed literal lookup can join a separated single-letter suffix or interpret a spaced dash as a unit separator. A compact dash keeps its range meaning. A successful retry must have register evidence and exposes the interpretation. No general rule converts a range to either endpoint.

## Range evidence and read size

After the literal and unit retries fail, read both numeric endpoints together. A spaced dash with only the second number supported by explicit place evidence can identify the parent. Always mark this ambiguous. Do not report a unit ID. A compact dash never takes this path. Two unique ascending same-parity endpoints on the same road, suburb, town and authority within 200 m can support a midpoint. It carries street-level evidence and both IDs. This does not establish an allocated range.

Set the main SDB compressed block budget to 16 KiB. This splits many 128 KiB input blocks, reducing decompression work at the cost of a larger first directory read. The budget does not cap directory size or total bytes per request. Keep the small place index unchanged.

## Road annotations

Only after a literal forward miss, retry the same SDB rows without a parenthesized PVT or SH route tag and optional parenthesized hyphenated section. Require a unique registered point with an explicit locality, town or authority match. Mark this interpretation as road_variant=annotation. Never remove arbitrary parenthesized words, interpolate from the simplified text or change the stored road label.

## Numeric routes and district context

Expand SH at the beginning of the road field only when followed by one to three digits and an optional letter. Allow spacing and periods. Normalize before computing the SDB prefix, so SH and State Highway share one lookup. Keep directional and section information. State Hwy already matches a road type abbreviation.

Include town plus full authority among literal tails. Some inputs contain the district stem followed by the full district name. Accept this weaker evidence only for forward point lookup, after matching the road and number. Rank it below a registered locality or town match and exclude it from neighbour interpolation. Do not infer an authority from a bare stem. A repeated name can also be a real town, so exact town evidence takes precedence. Equally plausible district-only points retain deterministic ID order and ambiguity. No extra index or fallback read is needed for the stem comparison.

## Authority-scoped names

The national places SDB stores town medians and two disjoint key families. Uppercase discriminators cannot collide with lowercased town names. Context is optional. Rebuild the Worker together with the SDB trees to keep bundled manifests and version metadata aligned.

* For tR, join current address roads to NZ Addresses: Roads on ID and full name. Key by folded road_name_body and authority. Only accept groups of typed roads without a directional suffix. Every folded road must start with the body. For a short body, require one road because the four-character civic prefix could change with the road type. For longer bodies every competitor is in the same civic lookup. When the key changes, fetch the corrected prefix once.
* For tL, split both additional names and authority lists on commas, independently. The lookup key uses the folded additional name, authority and candidate suburb. Validate the original canonical suburb and require a single supported point with the exact full road and authority. The additional name alone can span hundreds of features. Major names alone remain insufficient.
* Only after literal failure, use the comma-delimited road and authority, or road, additional label and authority. Require exactly one matching point across all hints before returning an address ID. An unsuccessful context probe leaves previous recovery paths available. A missing address point does not establish that a competing typed road is impossible. Inspect the returned full address before acting on an inferred type.

The extra SDB lookup can add one serial round on a miss and another for a changed short prefix. Keep the 16 KiB read setting for both the point and places indexes. All context joins happen at build time. The API returns no geometry from a road or locality.

Keep one memory map per SDB destination. Version eviction in static-db-builder 0.22.0 removes keys belonging to other revisions in the same map. Sharing a map between the point and places clients can therefore repeatedly evict warm data. Splitting the maps leaves the lookup and scoring rules unchanged.

## Resolving collisions with a supplied locality

For point ties in a three-field forward query, stably prioritize candidates whose registered locality matches the middle field and whose authority matches the final field. Preserve existing town-centre ordering within tiers. Keep the ambiguity flag and lower-ranked candidates. This cannot distinguish two identical inputs with different intended destinations.

For missing road types, the same tR records now include the registered locality when several road IDs share the folded full name within one authority. Emit one record per distinct road and locality in that case. Avoid repeating locality information on unique roads. On literal failure query the tR and optional tL keys together. Prefer a unique documented alias with a complete road. Otherwise require the supplied place to match a registered suburb or town, then check the locality association on homonymous roads. Returning a point requires a single surviving point and road ID. No coordinates from evaluation data are used. The evidence is limited to current register coverage.

Rebuild the places tree and the Worker together. The extra association uses the existing nullable locality slot. No new storage format is required. The main civic and reverse index is unchanged.

### Street lines ending in a town

For a numbered street line followed by two comma-separated fields, compare the first field after number extraction to the registered road (or its standard abbreviation) plus the registered town. Compare the next two fields to the locality and territorial authority respectively. Require all three nonempty labels on the same direct candidate. This rank sits below conventional matches and repeated district matches. Preserve ties, including the ambiguity flag. The check uses the existing number bucket, adds no index entries or network calls and excludes neighbour interpolation and autocomplete. Folding removes internal spaces, so a word boundary within the first field is not guaranteed.

### Shared locality names

When the canonical name repeats within one authority the address text cannot identify a locality feature. The optional boundary pass groups current address points by the same exact name and authority. Keep an association only when every point is strictly inside the same LINZ polygon and none touches another polygon in that group. Ignore duplicate groups without geometry or current points. This criterion sacrifices recall when an outlier or boundary change affects a group. No polygon is read at request time. The engine probes the distinct candidate-specific locality keys together with the existing road hint. Conventional matches still take precedence.
