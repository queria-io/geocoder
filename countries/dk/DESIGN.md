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
