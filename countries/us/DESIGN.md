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

## Storage and recovery

Compile US place and ZCTA entries once. Every state or territory has an independent SDB manifest with identical column contracts. Physical keys are P for a primary address, R for a road, C for a place and Z for a ZCTA. SDB reads all equal keys and the Worker applies locality and side constraints. Separate SDB covers and prefix indexes support boundaries and suggestions. In overlapping builds, additional road-only SDB folders can be selected through the region list. The Worker removes duplicate side IDs before scoring. A clean sequential build needs only its primary regional indexes.

Keep one DuckDB build active using a lock. dbt limits DuckDB to 4 GB, and the SDB builds use 2–3 GB limits. Keep a disk reserve and run large builds separately. The compressed national address archive exceeds 8 GB. Its projected columns are much smaller than the full CSV. Record checksums before deleting disposable source copies. Complete a checkpoint by writing its receipt after the files. Promote a consistent set of snapshots together. A newly compiled Worker must have a compatible generated client.

The regional directories under public/sdb are the root expected by the INDEX binding. Use immutable paths and switch entire versions together. Bind KEYS for public authentication and restrict development listeners to the local machine. REGIONS can list available two-letter regions and supplemental directories for a partial build. The local performance harness adds latency per object and measures JS heap after requests. That sampling cannot establish the process high-water mark.

## Known error modes

A postal city may differ from a Census place. A valid ZIP can refer to a post office with no corresponding ZCTA. A state inferred from the internal point of a ZCTA can be wrong near boundaries. ZIP alone supplies insufficient evidence for street-number accuracy. Repeated unit locations can skew the housing coverage proxy. Nonstandard road aliases and nonnumeric range endpoints remain possible misses. Coverage in an index always depends on its snapshot.

## Numbered roads and coarse locations

When the route authority is unspecified, consider equivalent state and US route forms only with a matching ZIP. A literal street key takes priority. A number outside all supported ranges can select a representative segment sharing the street and ZIP. Minimize the gap to the range first, breaking ties by proximity to the center of the matching side midpoints, then by source ID. Never return the unsupported number as matched. Return street precision for both levels in this case. When no literal road side is available, permit a route alias only if one route type fits the supplied ZIP.

## Second retrieval pass

See [the comparison with prior work](RESEARCH.md). LX and GX use the same exact SDB schema and Range client as state shards. LX has one L:ZIP row per observed ZIP, with distinct spellings drawn from eligible points and road sides. GX adds L:ZIP rows for grid streets and G:state:prefix:street rows for prefixed sides. For example, a trailing hyphen stays in the prefix. The final decimal run supplies the interpolation parameter. The Worker reads GX in parallel with the state index for prefixed inputs. It requests vocabulary after an unsuccessful exact search, then at most 12 additional road spellings with two keys each. A primary-unit retry can add one lookup round. An intersection reads local vocabulary and tests shared endpoints. Geographic tie resolution can add polygon reads.

A core edit costs three units, more than a conflicting street type or directional (two). A missing modifier costs one. Allow one edit per four characters of the shorter core, up to two, to avoid broadening short street names. Never edit a numeric street identifier. These are heuristics. An alternate cannot replace a verified literal. A uniform highway label can stand in for an unknown authority. An explicit US route cannot change directly to a state route. The broad fallback switch does not upgrade the match level.

A street-only point requires all vertices within 500 m of the selected midpoint, bounding their pairwise spread by 1 km. For a comparable numeric query, the gap to the nearest interval must fit within its width. The default keeps mail-only and locality centroids. A client can request broader street and area fallback explicitly.

## Residential lookup

A civic street variant exchanges an ordinal or short terminal suffix while retaining direction and the street's numeric identity. Look up these keys alongside the literal keys using the same SDB indexes. For a variant, require a locality or ZIP hint. Give its otherwise equivalent result a one-point penalty. Evidence identifies this route as `civic_variant`. The returned position for a parity-specific range uses the signed perpendicular offset estimated in [RESIDENTIAL.md](RESIDENTIAL.md). The position remains interpolated. Street midpoints and intersections stay on the road. Direct points retain their source coordinates.

### Regional checks and ranking

The US catalog includes Census Gazetteer county subdivisions. A subdivision that is the only one in its county, has an active or consolidated government status and a recognized municipal suffix can corroborate a range using its county GEOID. This allows a borough name even when the containing Census place has a different name. The subdivision never supplies coordinates. Rebuild the US catalog before updating the Worker.

With a state and no ZIP, a generic unincorporated label supplies no unique locality. Require just one compatible range across retrieved roads, no competing address points and a polygon in the same state outside incorporated places. The SDB catalog stores 2025 Census designated place identifiers by state under D:state, fetched with the initial locality read. A missing road elsewhere can still cause false uniqueness. The strategy is exposed as `unincorporated_unique_range` or `county_subdivision` where applicable.

When state, city and ZIP are supplied and all leading matches are ranges in that ZIP, prefer a single scored structure point in another ZIP matching the literal normalized number, primary street and either local or postal city. Keep the ranges as alternatives and mark the conflict ambiguous even when returning one result. This can favor the wrong building when the city is incorrect. It uses the existing candidate list.

For tied address points sharing the same regional index, county, address key and nonempty ZIP, prefer a structure (rooftop, interior or building entrance) over a parcel centroid or property access. Apply this only if every tied point has one of these five NAD placement labels. Keep the alternatives, original evidence and ambiguity flag. Verified locality still takes precedence. A shared address can serve multiple buildings, so the first point can still be wrong. This uses the existing SDB payload.

When tied structure points share a literal number, primary street, county and supplied ZIP, check for exactly one compatible range on that street in the ZIP. Prefer a point only if it alone lies within 1 km of the interpolation. This uses the large-error boundary to separate distant sites and leaves nearby alternatives tied. Return the original structure coordinates and preserve ambiguity. Verified locality still takes precedence. An erroneous range can favor the wrong site. Deferred reads decode the existing road payload on eligible structure ties.

For tied ranges count the ends where a different segment of the same normalized street, state, number prefix and parity continues the sequence at the same vertex. Prefer more such ends, then a narrower interval, preserving the ambiguity flag. A containing place can still break a tie. This rule handles overly broad source intervals without deleting possible alternatives.

For parity-specific sides we use the median signed rooftop distance in doubling length bands starting at 100 m. Doubling separates block-scale streets and long roads while retaining observations at the sparse end. Run `python bench/setback.py --length` on the indexed projections. A deterministic 1/32 sample excluded the four evaluation states and yielded 1,885, 3,404, 3,557, 1,512 and 319 unique rooftop matches. Rounded offsets were 23, 25, 26, 30 and 37 m. The interpolation still assumes uniform numbering along a segment.

### Optional rural dwelling evidence

The regional pilot uses Census rural blocks and USA Structures single-family dwelling coordinates. It does not consume building address labels. In a county-local metric approximation, assign each dwelling to the unique closest numbered road segment, excluding projections onto endpoints and points on the centerline. The direction of the segment determines the side. Store the coordinates and attribution on that side in the existing SDB range record. There is no additional lookup or spatial search service.

After ranking, for a range with known parity, take the midpoint of the interpolated estimate and the nearest assigned dwelling within 200 m. This caps the adjustment at approximately 100 m, the evaluation radius. Never promote this estimate to an address point. Neither the nearest road nor the nearest dwelling is necessarily the correct one, particularly on long driveways and near parallel roads. Facility requests can also refer to buildings other than dwellings. Keep this build separate while measuring these risks.

### County site addresses in the Michigan pilot

Prefer evidence from a numbered site over introducing another road ranking rule. The county publishes approximate polygon centers. The projection uses only the object ID, address components and geometry. It pages by increasing OBJECTID and rejects incomplete counts, unordered IDs and unexpected CRS. Page URLs, retrieval times and hashes accompany the projected Parquet. A live feed can change during pagination even with a matching count. Reuse the frozen projection for comparisons.

The ordinary point key (`P:` + house + space + street key) already competes with road ranges. The pilot tags these rows in dbt with their coordinate level and source. No additional SDB, request stage, proximity threshold or change to scoring is needed. An object ID identifies a row within its snapshot. A parcel can contain multiple buildings, and several addresses can share a center. Neither road parity nor a neighboring segment alone proves the entrance. This source is opt-in for the Michigan regional pilot.

### Road measures and source separation

The optional PR projection reads only the verified catalog, Puerto Rico member range and ZIP directory from the 2024 BTS National Transportation Atlas Database. Each continuous primary route section supplies a half-open interval in miles. Interpolate at multiples of 0.1 km within this interval. Keep points inside the reported Census municipio and discard ambiguous route/measure keys. Store the source route and section limits with each result. dbt writes these rows into the existing SDB as `M:<route>:<tenths of km>:<municipio>`. The lookup shares the regional read. Ordinary punctuation cleanup removes decimal points, so this optional key uses the original string.

A road-only test must also isolate the spelling vocabulary. Dropping address point keys alone leaves their street names available through the mixed ZIP vocabulary. Build a separate LX from Census road sides for this comparison. Keep the state grid ranges since they also come from those roads.

### Experimental US road evidence for existing points

Build with `POINT_SUPPORT=<five-digit county GEOID> HOLDOUT=support bash scripts/index.sh <state>` after staging all roads and NAD inputs for the state. This builds a separate full-state SDB under `public/withheld`. Use the regular JSON payload. Do not combine this trial with compact payloads, partial state builds or local parcel feeds. The default build omits this model.

The build joins active address points to sides in the selected county by normalized street, ZIP, numeric interval and parity. It checks competitors statewide in the affected ZIPs. Two forms of evidence are retained.

- For a missing ZIP, the city must identify one ZIP in that state's 2023 Census ZIP Code Business Patterns totals and the road side must carry that ZIP. A matching input city and ZIP can then support the point against an interpolated range. The ZIP remains missing from the returned address and codes. The postal evidence identifies the ZBP vintage, ZIP, TIGER county and side. Business ZIPs are incomplete and do not establish postal delivery.
- For an abbreviated street, drop one leading compass or one word used as a local or postal city in the state. Require same-parity numbers on both sides of the number on the original named road side and a matching numbered range for the shorter name in the ZIP. This checks number order only. A building can lie far from the matching road side. Keep the full source street and coordinates. The evidence ID retains the NAD point and the supporting TIGER side.

Skip inferred keys with competing point IDs or an existing active point at that number, name and ZIP. A shortened key can still select another street when authoritative points are incomplete. The original point and the inferred spelling share one SDB lookup path. No geometry or vocabulary search is added at request time.

SDB builds default to 2,000,000,000 bytes of DuckDB memory. For large states, set `US_SDB_BUILD_MEMORY_BYTES` to a positive integer within the build host's memory budget. This controls build memory only. The final entries Parquet and DuckDB spill files can coexist on disk, so check free space before starting the SDB build.
