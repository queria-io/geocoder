# Australian geocoder prototype

Experimental national build. Local diagnostics are available. Independent accuracy remains unverified. See [research](RESEARCH.md), [design](DESIGN.md) and [evaluation](BENCHMARK.md). No production bindings. Never use output to generate mailing addresses without independent verification of delivery. Keep original notices and review the [licence](https://data.gov.au/data/dataset/19432f89-dc3a-4ef3-b943-5326ef1dbecc/resource/09f74802-08b1-4214-a6ea-3591b2753d30/download/20160226-eula-open-g-naf.pdf) before redistribution.

## National build

Use Node 24 and Python 3.13 with DuckDB. Install the shared dependencies with `pnpm --dir ../../worker install --frozen-lockfile` and run `npm install` here. The national build takes the 34 principal parts, 13 alias parts and 50 address_secondary_lookup parts of the [Minus34 November 2026 distribution](https://github.com/minus34/gnaf-loader/tree/8eb20d8#option-4---geoparquet-files-in-s3) and three checked receipts. Keep data outside Git. The release digest is over the ordered JSON array of URL, size and SHA-256 records, serialized with Python json.dumps(indent=2) without a final newline. Retain at least 19 GiB free before indexing, with a 16 GiB memory limit for the machine used here.

```sh
python scripts/national.py "$AU_STAGE"
python scripts/national.py "$AU_STAGE/aliases" --aliases
npm run bundle
npm test
npm run bench:bundle
node bench/run.mjs
DELAY=100 node bench/run.mjs
```

The benchmark needs private samples, as described in BENCHMARK.md. Serve the Worker bundle with an INDEX bucket rooted at public/sdb. No deployment is configured. Use a separate bucket binding for each snapshot. Keep data/ and aliases/ together under that root. Each directory has a separate manifest. The national bundle requires both. Put the alias source parts and their receipt in the aliases/ subdirectory of AU_STAGE. Put the 50 secondary relationship parts and their receipt in the sibling address_secondary_lookup/ directory. The alias build also reads the 34 principal parts at AU_STAGE and the nine relationship parts with their receipt in address_alias_lookup/ under AU_STAGE. Rebuild both SDBs together. The principal index carries parent evidence. The alias index contains only alternate addresses.

### Partial unit results

Forward and batch responses may contain a single `parent_site` candidate when a unit cannot be verified. Require `match_level === "unit"` for a confirmed unit. A site response sets `ambiguous: true`, preserves the supplied unit number as `unmatched_unit`, and sets `evidence.unit_verified` to false. The link proves that the site has children. A synonym match returns the alternate address, its PID and its coordinate within 30 m of the principal site. In this case `evidence.alias` is true, `principal_parent_pid` identifies the principal site and `alias_links_sha256` identifies the synonym relationship manifest. The parent and relationship manifests are identified separately. Autocomplete and reverse lookup do not use the fallback.

Incorporates or developed using G-NAF © [Geoscape Australia](https://geoscape.com.au/legal/data-copyright-and-disclaimer/) licensed by the Commonwealth of Australia under the Open Geo-coded National Address File (G-NAF) End User Licence Agreement linked above. Incorporates Administrative Boundaries © Geoscape Australia licensed by the Commonwealth of Australia under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes include Minus34 locality adjustments, selection of principal and alias rows and normalization of address labels. Preserve licence, attribution, restrictions and disclaimer when sharing.

## Alternative raw GDA2020 pipeline

This path needs a separate checkout and has not been validated on the source archive.

```sh
node bench/check.mjs
pnpm --dir ../../worker install --frozen-lockfile
npm install
python -m pip install duckdb pyarrow
# Set GNAF_SHA256 to the reviewed archive digest.
python scripts/build.py /absolute/path/to/projections ACT
node_modules/.bin/esbuild src/index.ts --bundle --format=esm --platform=browser --outfile=.cache/worker.mjs
```

Use a fresh checkout per snapshot. Omit ACT to require all nine region files. Each REGION.parquet must have a sibling REGION.json with region, sha256 and source_sha256. See models/points.sql for required columns. Preflight disk and memory before a full build. SDB checks the generated column contract during the build. Use public/sdb as the root of the local INDEX bucket, with data/ below it. No deployment is configured.

GET /v1/forward takes address, optional limit (1–20) and include=codes. GET /v1/forward/batch takes repeated address parameters. POST accepts a JSON object with addresses (1–25), limit and include. GET /v1/autocomplete needs at least twelve normalised address characters. GET /v1/reverse accepts latitude and longitude and returns the closest indexed numbered record within 50 m. It does not resolve boundaries. All four routes are experimental. Inspect ambiguous and the evidence fields before use.

### Street estimates

Forward and batch lookups can return a single approximate result after all direct lookups miss. Inspect `match_level` before using any result as a premise. A `street_estimate` has `ambiguous: true` on the response, `method: interpolation`, `coordinates_level: interpolated`, and `evidence.number_verified: false`. Its address is a normalized search label. It is not a verified property or delivery address. No PID is assigned to the estimate. The two anchor PIDs, civic numbers, span and source receipt are in the evidence. For a unit, the response preserves `unmatched_unit` and sets `evidence.unit_verified` to false. Exclude these results when a direct address match is required.

### Partial sites

A residential unit lookup can return `civic_site` when a unique primary property or building point matches the full civic address without the unit. The response sets `evidence.parent_verified` and `evidence.unit_verified` to false. A `range_site` identifies a recorded address range sharing the requested endpoint. Its `evidence.number_verified` is false. Both return the source address and PID, mark the response ambiguous and retain any unmatched unit. Neither counts as a confirmed unit or number. Use `match_level` to distinguish these points from a verified address.

### Street vicinity

A national forward result marked `street_vicinity` is a rough location near the requested number. Its coordinates are the mean of nearby primary points on the same street. The returned label is derived from the input. The response sets `ambiguous: true`, `method: centroid`, `coordinates_level: vicinity` and `evidence.number_verified: false`. Anchor IDs identify the neighbours only. Any unit is unverified. Exclude vicinity results from delivery, property identification and premise-level metrics.

### Missing postcodes and lettered addresses

With an explicit state and no postcode, the national forward API can recover a unique street initial expansion, a linked parent or an interpolated point. These fallbacks set `evidence.postcode_inferred`. For an unresolved lettered number with a supplied postcode, `base_site` is an ambiguous result for the underlying number. Read `evidence.unmatched_suffix` and `evidence.number_verified: false`. The PID belongs to the base address. The requested subdivision and any supplied unit remain unverified.

### Optional residential centroids

A local TAS experiment can refine a property centroid on a large parcel with one identified home. Forward and batch responses report `coordinates_level: building` and `evidence.residential_centroid` with the original point, parcel and building identifiers, displacement and attribution. The G-NAF code PC describes the original point. This location represents the footprint centre. Entrances and delivery points can differ.

Default builds contain no supplement. For local evaluation with an authorised, release-matched `.cache/residences.json`, run `npm run bundle -- --inject:./scripts/inject-residences.mjs` and likewise for `npm run bench:bundle`. Keep injected bundles private. Autocomplete and reverse retain the original index.

### Street name separators

After a national forward miss with state and postcode, the Worker can recognise a hyphenated street name recorded with a space, selected MT expansions and PARK WAY recorded as PARKWAY. Check `evidence.street_form_normalized` and the returned source label. These forms require a unique primary point and preserve the number and any supplied unit. Autocomplete and inputs without postcodes retain their previous behaviour.

### Brisbane street types

A final national forward fallback accepts selected city street types when the state road register and the indexed principal street use a different type. It requires the supplied postcode, locality, state and civic number, including any unit. The response uses the indexed label. The two digests under `evidence.road_type_crosswalk` identify the municipal and state snapshots. The correspondence does not establish a historical rename.

The street table adapts [Street Names with Suburbs](https://data.brisbane.qld.gov.au/explore/dataset/street-names-with-suburbs/) © Brisbane City Council 2026 and [Queensland roads and tracks](https://www.data.qld.gov.au/dataset/queensland-roads-and-tracks) © State of Queensland (Department of Resources) 2023, both under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Names were normalised and checked against G-NAF using the release and attribution above.

### Corroborated street estimates

A national lookup with a supplied postcode can return an ambiguous estimate for a missing unit even when the civic record has only a gap geocode. The estimate comes from nearby primary points. A gap geocode within 50 m of the estimate sets `evidence.gap_corroborated`. A wider search for a third point around two bracketing numbers sets `evidence.outer_bracket`. Check `number_verified` and `unit_verified` before using partial results.

### Odd and even street numbers

A national `street_vicinity` estimate with `evidence.paired_runs` uses nearby odd and even numbers that all precede or all follow the requested number. The response is ambiguous and any requested unit remains unverified. This estimate uses the centroid of the group and has no premise PID.

### Sparse street numbers

On a national forward miss with a supplied postcode, `evidence.opposite_support` marks a street vicinity supported by additional numbers in the opposite direction. It is an ambiguous centroid estimate. Neither the requested number nor any unit is confirmed.

### Rebuilding the primary index

Run `node_modules/.bin/sdb build` with the national entries Parquet to regenerate the primary data and client together. The primary compressed block limit is now 12 KiB. The alias build keeps its previous limit. Existing data files retain their original block sizes.

### Brisbane street names and locality boundaries

A supplementary table links selected municipal street names or types to indexed roads in the same locality and postcode. It requires a complete address and a unique direct principal match. The response uses the indexed address. `evidence.road_locality_crosswalk` identifies the municipal register, state road extracts and locality boundaries used to generate the table. The boundary check applies to the reference street sites. It does not verify the caller's position or infer a different suburb.

In addition to the street sources credited above, the correspondence uses [Locality boundaries — Queensland](https://www.data.qld.gov.au/dataset/locality-boundaries-queensland) © State of Queensland (Department of Natural Resources and Mines, Manufacturing and Regional and Rural Development) 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Boundaries were projected and used to check site containment.

### Cadastral support for road types

Some large lots extend far from the road centreline. For selected Brisbane road types, `evidence.road_frontage_crosswalk` records the sources supporting a street correspondence, including the SHA-256 of the locality's parcel extract. This evidence applies to the street. It does not certify legal access, a driveway or a building location. The result keeps the direct principal address point.

The street table also uses [Cadastral data — Queensland series](https://www.data.qld.gov.au/dataset/cadastral-data-queensland-series), [Base Parcels Only](https://spatial-gis.information.qld.gov.au/arcgis/rest/services/PlanningCadastre/LandParcelPropertyFramework/MapServer/8) © State of Queensland (Department of Resources) 2024, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Parcel boundaries were projected to measure shared edges. No parcel geometry is bundled.

### Ordered property centroids

A numeric address with a supplied postcode can receive an ambiguous `street_vicinity` with `evidence.ordered_runs` when a nearby source point is indirect. The centroid uses only property points on both sides of the requested number. `excluded_geocode_type` identifies the gap or street-locality observation excluded from the centroid. The observation can veto an estimate if it is too far away. Neither the address number nor a building is verified. This check uses local point geometry and does not query a road network.
