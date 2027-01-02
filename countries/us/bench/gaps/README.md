# Supplemental address intervals

This isolated dbt and SDB experiment checks gaps in numbered road coverage. It uses the existing state projections of USDOT NAD r24 and U.S. Census Bureau TIGER/Line 2026 ADDRFEAT. Run from countries/us after preparing the regional inputs.

```sh
python -m unittest scripts.test_range_gaps
bash bench/gaps/build.sh WA
```

Choose an empty output location at public/withheld/gaps/RWA for the example. Use TMPDIR on a volume with space for a regional DuckDB build.

A road side may have several valid address ranges. Keep all of them. For each normalized street, ZIP and parity, consider consecutive single addresses up to 1 km apart with at least one intermediate number. Exclude retired, inactive, deleted and linearly geocoded points. Skip the pair if any existing range for that key and parity covers an interior number. Require a matching range containing at least one endpoint number, with a road vertex within 1 km of either point. The distance cap targets large errors and does not prove that both sites share a road segment.

The output uses the standard SDB R keys. The line is a straight interpolation between address points. It is not surveyed road geometry. PAIR identifiers retain the county, supporting road side and both point identifiers. Results must be described as interpolated, with the NAD and Census sources. Keep the supplement separate from published road data and serving indexes. The resolver uses the provider label for PAIR rows and excludes those chords from street fallback. Ordinary road ranges keep their existing behavior.

## Rooftop-only experiment

Run `bash bench/gaps/build.sh MT rooftops` to create an alternative SDB under
`public/withheld/rooftops/RMT`. Use the same projected NAD and Census sources.
Compare this index separately with the default road data.

Where the street and ZIP have no road range for that parity, two consecutive
unique NAD rooftop locations can bound a trial interval. All eligible points
participate in the sequence before checking the placement of both endpoints.
This keeps an intervening access point from being skipped. A road side marked
for both parities blocks the interval. The 1 km separation limit still applies.

These segments are chords between rooftop points. They do not establish a
street centerline, a building at the queried number, or a verified entrance.
Attribute these PAIR rows to USDOT NAD r24 and keep the Census exclusion
criterion separate from the coordinate source. The optional supplement is not enabled by default.

## Local site intervals

For an isolated evaluation, prepare `.cache/site-intervals/<state>/points.parquet`
and `roads.parquet`. The former uses the reviewed local site schema from
`scripts/open_points.py` plus a string county GEOID named `geoid`. Use unique
source IDs. Validate the release and remove all points intersecting evaluation
footprints before staging the points. The latter contains exactly the counties
in the existing split road supplement, with the schema from `scripts/roads.py`.
Retain the primary state index.

Run `bash bench/gaps/build.sh CA sites` from countries/us after staging the
corresponding state. Use the resulting `public/withheld/sites/RCA` in place
of RCA in a local comparison snapshot. Keep this trial out of production.

The existing interval model pairs consecutive unique numbers on a normalized
street with the same ZIP and parity, at most 1 km apart. Both local sites must
also agree on provider, county and city. Only interior numbers are candidates.
The original road rows remain available. Each new range carries both site IDs
and provider credit. Its chord estimates a position between sites and does
not describe the road shape. It can cross a bend or a gap in numbering.
A shared upstream address register can bias results even after withholding
the target points. Report these tests separately from independent-source tests.

When an input explicitly specifies a ZIP, an interval from this model
must agree with it even if the city matches. This restriction applies only
to local site intervals during candidate ranking.

Without a ZIP, a city shared by both local sites can confirm the interval
even outside the incorporated place. When only local intervals tie, rank the
shorter interpolation segment first and keep the alternatives. The length
uses the trimmed line stored in the index. A single interior number has
zero span. This is a ranking heuristic and cannot resolve every repeated
address across ZIPs. The result remains interpolated.
