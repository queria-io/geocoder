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
