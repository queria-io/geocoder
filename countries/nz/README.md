# New Zealand

Experimental national physical-address lookup. Scope and caveats are in [research](RESEARCH.md). Data and deployment credentials are excluded.

The input contract is LINZ NZ Addresses, current and proposed rows retained in Parquet. Required fields are address_id, full_address_number, full_road_name, territorial_authority, suburb_locality, town_city, address_lifecycle, latitude, longitude and source_revision. Coordinates are WGS84 degrees. Preserve OBJECTID and source_sha256 in the input for audit. Never supply a benchmark file as input.

Crown copyright (c) - Land Information New Zealand. [NZ Addresses](https://www.arcgis.com/home/item.html?id=3632c8130f034ff8bbfb122a50533550), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Fields selected, coordinates transformed, search keys normalized. No endorsement implied.

## Local build and run

Use Linux, Bash, Node 24, Python 3.12 with DuckDB 2.0.1 and the dependencies in the ingestion project. Install the Japanese Worker dependencies in worker/ following its lockfile. Then, from this folder:

```sh
npm ci
NZ_ADDRESSES=/absolute/path/addresses.parquet bash scripts/update.sh
npm run typecheck
npm test
npm run dev
```

The standalone ingestion project has not been released. With access to its checkout, use `NZ_DATASET=/absolute/path/to/ingestion bash scripts/update.sh` instead of specifying a Parquet. That command includes acquisition, receipt checks, dbt and the national build. Use a clean checkout per release. Keep the previous verified release intact until the new build passes all checks. See [benchmark](BENCHMARK.md) and [design](DESIGN.md).

## HTTP interface

Development listens on loopback port 8787 by default. The local server omits the key service. Never expose it directly to public traffic.

|Method and route|Parameters|
|---|---|
|GET /v1/forward|address (1–250 characters)|
|GET /v1/forward/batch|Repeat address 1–25 times|
|POST /v1/forward/batch|JSON object with addresses array, 1–25 entries|
|GET /v1/reverse|latitude and longitude in decimal degrees, nearest within 150 m|
|GET /v1/autocomplete|address starting with a civic number and at least four folded road characters for effective retrieval|

Set limit from 1 to 10 (default 1) and optionally include=codes. For POST put options in the body. Batch results preserve input order and each contains a results array. No match yields an empty array. Invalid input returns an HTTP 400 error. A source block applies to every result in the response. source_id is LINZ address_id. For interpolation source_ids identifies both endpoints. area is the source territorial authority. include=codes adds the allocated address ID on point hits. No official postcode or numeric council code is supplied. Ambiguous point matches may share coordinates. Request multiple results to inspect them.

## Worker packaging

Use the bundled ES module at .cache/worker.mjs with nodejs_compat and compatibility date 2026-10-01. Bind INDEX to the range-capable R2 reader rooted at the release folder, exposing exactly public/sdb and public/places under keys beginning sdb/ and places/. Never upload the whole working directory. Keep the manifests, versioned files and Worker bundle together, and use isolated immutable release roots. Check cold and warm reads against a new release before switching traffic. Bind KEYS for authenticated use. There are no deployment commands or live bindings here.

## Number interpretation

After a literal miss, a result may carry `number_variant` equal to `separated_suffix` or `unit_separator`. The latter can also include a joined suffix. Spaced dashes can denote ranges, so check the returned number before relying on a unit match.

A `range_midpoint` result is interpolated. A `parent_number` result for a spaced dash identifies only the supported parent number and always sets `ambiguous`. Its point and ID belong to the parent. Do not interpret it as unit confirmation.

A `road_variant` of `annotation` identifies a unique place-qualified point recovered after removing a parenthesized private-road or state highway annotation. See [residential evaluation](bench/WAIMAKARIRI.md).

For a direct numeric route match, `road_variant: "state_highway"` indicates expansion of SH shorthand. A result with `area_variant: "repeated_district"` uses a repeated district name as context. This does not confirm a town. Inspect `ambiguous` when more than one point shares that context. See [regional tests](bench/CANTERBURY.md).

## Optional official name context

Use the same national ingestion build for all layers. With NZ_DATASET, the update script loads them together. To rebuild from existing snapshots, set NZ_ADDRESSES, NZ_ROADS and NZ_LOCALITIES to their absolute Parquet paths before running `bash scripts/update.sh`. Address-only builds remain supported. Supplying only one of the two context sources fails the build. Check `source.context` for the included revisions.

For comma-delimited forward queries, an omitted road type may yield `road_variant: "road_name_body"` with `road_id`. A recognized alternative place label may yield `area_variant: "additional_name"` with `locality_id`. The IDs reference the corresponding LINZ layers in `source.context_sources`. The point and source_id always come from NZ Addresses for these variants. Supply the full territorial authority as the final field. These variants do not run for autocomplete or reverse lookup.

Crown copyright (c) - Land Information New Zealand. [NZ Addresses: Roads](https://www.arcgis.com/home/item.html?id=09ff3b0ab03f498f96170a8ee7d3ab5f) and [NZ Suburbs and Localities](https://www.arcgis.com/home/item.html?id=cfe52bdf2a76491d86c4f433957f2460), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Selected, joined and normalized for lookup.

## Choosing between same-name roads

When available, pass a suburb or locality as its own comma-separated field before the full territorial authority. If both a town and a suburb match, the suburb can identify a more specific candidate. Check `ambiguous` and request multiple candidates with `limit` before accepting a result. A full number and street can still identify multiple places within one authority. With an omitted road type, the Worker requires a unique point and road association to return a road ID.

If the numbered street line already ends in the town name, append the locality and full territorial authority as separate comma-delimited fields. A forward result with `area_variant: "town_before_locality"` matched all three names on one registered point. This form also works in forward batches.

### Rebuilding place hints

Rebuild and stage the places tree and Worker together. The internal additional-name keys now include the candidate suburb. Do not pair the revised Worker with a previous places tree. The NZ_DATASET workflow retrieves the matching LINZ boundaries for duplicate suburb names. For a cached build set NZ_LOCALITY_SHAPES to the corresponding absolute manifest path alongside the three Parquets. Without that manifest repeated canonical names within an authority cannot support an additional-name response. Boundary processing uses Shapely 2.2. Run `python scripts/test_boundaries.py` for geometry tests.
