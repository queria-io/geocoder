# Canadian geocoder

Experimental Worker for Canadian civic addresses. Run separately from the other country Workers. Returns street-level estimates for some unresolved numbers and empty results outside known ranges. Read [the design](DESIGN.md) and [research](RESEARCH.md) before interpreting a match.

## Rebuild

Use Node 24, pnpm, an activated Python 3.12 environment with DuckDB 2.0.1 and Shapely 2.2.0, and a sibling checkout of [dataset-statcan](https://github.com/queria-io/dataset-statcan/pull/12) at 3a5f657. From this folder run

```sh
pnpm --dir ../../worker install --frozen-lockfile
npm ci
bash scripts/build.sh
../../worker/node_modules/.bin/tsc -p .
node_modules/.bin/tsx bench/api.ts
```

The build stages pinned ODA and NRN files in .cache/data, projects each region through DuckDB and generates SDB files in public/REGION. STATCAN_GEO can point to an existing stage. Resume with the same command. Use REGIONS="NT MB" for a subset. Use a separate checkout for region omission experiments, setting OMIT=MB and REGIONS=MB to withhold Manitoba points. Do not mix evaluation and serving indexes. The Worker expects INDEX to expose these paths relative to the bucket root. Supply KEYS for access control outside isolated local tests. No deployment is configured.

## Examples

* GET /v1/forward?address=510%20Main%20Street%2C%20Winnipeg%2C%20MB&include=codes
* POST /v1/forward/batch with JSON `{"addresses":["510 Main Street, Winnipeg, MB"]}`. One to 25 addresses. GET accepts repeated address parameters.
* GET /v1/reverse?latitude=49.9&longitude=-97.14&province=MB searches nearby address points in nine cells, not boundaries. Province is optional for a full build.
* GET /v1/autocomplete?address=Mai%2C%20Winnipeg%2C%20MB suggests streets with a normalized prefix of at least three characters.

Supply a two-letter province or territory. Use commas between the civic line, locality and province. A six-character postal code can follow. Forward and suggestion limits are 1–20, default 1. Use include=codes for additional geographic identifiers when available. For ODA points the city is the 2016 census subdivision. NAR uses 2026 subdivisions. GeoYukon uses the local address authority name. An interpolated address is an estimate on the street. If only the opposite side spans that number, the street result carries road_segment coordinates and no confirmed number. Unit numbers do not locate separate entrances.

## Attribution

Contains information licensed under the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada). Statistics Canada [Open Database of Addresses](https://www.statcan.gc.ca/en/lode/databases/oda) version 1 and [National Road Network](https://open.canada.ca/data/en/dataset/3d282116-e556-400c-9306-ca1a3cada77f). Preserve the ODA Data_Sources.csv provider statements for redistribution. Resolve evidence using region and id for addresses or region and fid for roads together with the archive hash in the pinned dataset checkout.

The build also verifies GeoYukon Civic Address Point and Building Footprints. It uses active civic points for YT. Coordinates and address authority records are described in [the catalogue](https://open.canada.ca/data/en/dataset/8b572680-f86a-44bd-8075-fdf7575e6d48). Contains information licensed under the [Open Government Licence – Yukon](https://open.yukon.ca/open-government-licence-yukon). Do not redistribute records without retaining the notices. The data server refreshes the same URLs. Preserve the dated archives from the build to reproduce these results.

Run scripts/notices.py with the stage directory if developing against a prebuilt index. It generates the ignored .cache/notices.json module used by the Worker. ODA evidence includes the provider notice or provider name when no statement was supplied. The data package and API require a final attribution review.

## Local release check

See [measured coverage and limitations](BENCHMARK.md). Run from this directory after a complete build with no omitted regions. Keep local artifacts outside Git.

```sh
bash scripts/build.sh
python scripts/verify.py > .cache/release.json
../../worker/node_modules/.bin/tsc -p .
for suite in test regression api; do node_modules/.bin/tsx "bench/$suite.ts"; done
```

Archive the inventory with the matching build. It checks input digests and receipts, verifies the active SDB file counts and lengths, and records SHA-256 for each object. Compare it with a trusted inventory after transfer. The first inventory alone cannot detect same-length corruption. Keep previous revisions available during cache turnover. Prepare a separate, access-controlled bucket binding with only the listed relative paths. Verify versioned objects before switching manifests and retain old manifests for rollback. A work bucket prefix is not a serving root.

Before release, check all provider notices, including the records with missing statements, and retain source editions with the data. Confirm the API key service and metering against a private test instance, verify memory and latency under load, and obtain approval for any public URL or deployment. Without KEYS the shared app skips key checks. Do not expose this configuration.

## Register supplement

Use the linked dataset-statcan revision containing `pipelines/nar.py` for the supplemented build. The full command also produces public/NAR-REGION for all 13 regions. For a complete existing base run `bash scripts/register.sh` to add the register separately. The default Worker requires the base, NAR, AUX and the Manitoba grid. In an omission experiment use the local evaluator with REGISTER=0 RECOVERY=0. Never serve an omission build.

The register adds 2026 CSD identifiers and postal localities. Records with building coordinates can represent access points. A returned identifier is an example source address at the location and does not validate a unit. Do not link data to identify persons, businesses or organizations. Preserve the [Statistics Canada Open Licence](https://www.statcan.gc.ca/en/terms-conditions/open-licence) terms.

Adapted from Statistics Canada, National Address Register, December 2026. This does not constitute an endorsement by Statistics Canada of this product.

The build also produces AUX-REGION for each region and GRID-MB. Allow for 40 active manifests in a full build. The Manitoba estimates use two pinned OpenMB downloads in scripts/survey.py. Contains information from the Government of Manitoba, licensed under the [OpenMB Information and Data Use License](https://manitoba.ca/asset_library/en/legal/OpenMB-Information-Data-Use-Licence.pdf) (Manitoba.ca/OpenMB).

For address matches, inspect coordinates_level. A blockface result locates the blockface representative point. A survey_grid result estimates an access position on a theoretical mile line from the supplied number. Neither establishes occupancy, the existence of a driveway or a rooftop position. Street matches can return a short street segment midpoint without validating a civic number. Use the alias field to identify alternate street forms.
