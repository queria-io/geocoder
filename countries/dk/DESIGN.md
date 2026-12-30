# DK lookup

Use the national registry because municipalities assign road names and
house numbers. Preserve source granularity in the shared table. Deduplicate
units sharing the same registered position only for lookup. Return a source
row for that entrance and never claim a floor or door match. A missing
registered point has no verified road range here, so do not interpolate.

Normalize punctuation, case, spaces and Danish transliterations for candidate
retrieval. Keep literal spelling for ranking. Split before the postal district,
then parse the final house token on the first line. Search nationally by
street and house, even without postal evidence. Filter by supplied postal
code. Prefer corroborated supplementary names and towns. Expose ties and
alternative candidates. No postal centroid masquerades as a house.

SDB exact keys cover the complete address token, nearby grid cells and
street suggestions. The estimate for 2.61M entrances at 100 bytes each
is 261 MB before secondary keys and compression. Target one batched search
per forward request after manifest and directory reads, 256 KiB per range,
bounded result lists and no cross-request addresses. Measure workerd before
drawing conclusions about CPU or the 128 MiB isolate limit.

Use the last postal token to avoid reading a four-digit door as the
district. When the compact form has lost separators, test each split of
the trailing digit run after the road. If the supplied code has no hit,
accept only an exact folded town match and flag postal_code_relaxed.
The registry row breaks residual ties deterministically, without evidence
of higher probability. Consumers should inspect ambiguous before use.

A comma-delimited trailing locality without a code must match the postal
town or the supplementary locality. Without it, a missing island can
silently resolve to a mainland address with the same name and number.

One SDB table stores h/ (forward), g/ (reverse) and s/ (street prefix)
keys. A reverse probe checks the containing cell and eight neighbors.
Cells are 0.002° high and 0.004° wide, both over 200 m across the DK
latitude range, so a 200 m search cannot skip a closer cell. Suggestions
store at most five shortest street labels per prefix, starting at two
folded characters. They carry no coordinates. A batch unions keys before
one many() call and preserves request order.
