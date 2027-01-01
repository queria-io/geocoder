# Supplemental address intervals

This isolated dbt and SDB experiment checks gaps in numbered road coverage. It uses the existing state projections of USDOT NAD r24 and U.S. Census Bureau TIGER/Line 2026 ADDRFEAT. Run from countries/us after preparing the regional inputs.

```sh
python -m unittest scripts.test_range_gaps
bash bench/gaps/build.sh WA
```

Choose an empty output location at public/withheld/gaps/RWA for the example. Use TMPDIR on a volume with space for a regional DuckDB build.

A road side may have several valid address ranges. Keep all of them. For each normalized street, ZIP and parity, consider consecutive single addresses up to 1 km apart with at least one intermediate number. Exclude retired, inactive, deleted and linearly geocoded points. Skip the pair if any existing range for that key and parity covers an interior number. Require a matching range containing at least one endpoint number, with a road vertex within 1 km of either point. The distance cap targets large errors and does not prove that both sites share a road segment.

The output uses the standard SDB R keys. The line is a straight interpolation between address points. It is not surveyed road geometry. PAIR identifiers retain the county, supporting road side and both point identifiers. Results must be described as interpolated, with the NAD and Census sources. Keep the supplement separate from published road data and serving indexes. The default resolver assumes Census provenance for range rows and may use them for street fallback. This experiment does not change the resolver.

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
criterion separate from the coordinate source. Do not publish them with
the default range source label.
