# United States forward and reverse search

## Accuracy and hierarchy

Keep the physical hierarchy (state, county equivalent, Census place where present, street, primary number, subaddress) separate from the postal hierarchy (ZIP, preferred city, delivery line). A Census place may cross a county. ZIP hints are strings with leading zeroes. A ZCTA is a statistical area. Do not issue a postal code inferred only from a ZCTA.

1. Parse the postal tail from the right, retaining a missing state as uncertainty.
2. Preserve house punctuation, fractions, grid directions and alphabetic prefixes. Fold case, accent marks, periods and spaces on both sides of the lookup.
3. Expand directional and suffix aliases by position. A one-word street name can itself be a direction.
4. Prefer an exact primary address with corroborating locality over a range containing the number on the correct parity side. A subaddress ignored for lookup cannot increase precision.
5. Interpolate along the oriented polyline by length, preserving decreasing endpoints. Treat coincident endpoints in number space as the middle of the segment.
6. Keep conflicts visible. A city and a ZIP can identify different candidates. A point returned for a postal-only query must be labeled at postal or locality precision.
7. An intersection requires a shared road node. A postal box, military or rural delivery address supplies no evidence of a building.

## Layout and performance

Use DuckDB and dbt to materialize address, street-side, area and spatial keys. Keep the query client independent of the underlying tables. Use SDB SSTable exact keys with a discriminator, never a custom file reader. Partition physical builds by region so the largest object fits R2. Group equal lookup keys in the same block. Use one multi-key operation for independent lookups. Keep point and range candidates distinct.

|Key|Rows|
|---|---|
|Primary number and normalized street|NAD locations with state, city, ZIP and source ID|
|Normalized street|TIGER sides with range, geometry, ZIP and TLID|
|Place name or five digits|Gazetteer internal points|
|Spatial cell|Nearby address candidates|
|Prefix|Distinct suggestions|

At 100 million points and an assumed compressed 60–120 bytes per point, one copy takes 6–12 GB. A second spatial ordering may double that. These are estimates. A cold lookup needs the manifest, the SSTable directory and at least one range. Warm lookups should need one range per disjoint block. Do not retain an unbounded national directory in a 128 MB isolate. Bound batch concurrency and measure the largest region before choosing a deployment layout.

## Explanation and validation

Report the deepest supported token in match_level and the geometry source in coordinates_level. Keep layer and row identifiers so each answer can be joined to its input snapshot. Measure coverage separately from distance conditional on returning coordinates. Check independent facilities, reformatted source rows and regions with points withheld separately. Use the existing Worker API middleware, concurrency limiter, benchmark CSV utilities and distance function. Run a separate Worker until a combined deployment has measured startup and memory results.
