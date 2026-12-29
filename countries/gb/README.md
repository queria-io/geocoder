# Experimental UK postcode Worker

Run a local Great Britain postcode lookup. A unit can represent several addresses. There is no street or premise search. Northern Ireland is outside the source. See [evidence](RESEARCH.md), [design](DESIGN.md) and [evaluation](BENCHMARK.md).

Use Node 24 and Python 3.12 on Linux. Install the shared Worker dependencies with its frozen pnpm lockfile. From this directory run

```sh
npm ci
python -m pip install duckdb==2.0.1
bash scripts/snapshot.sh
npm test
../../worker/node_modules/.bin/tsc -p .
python bench/panel.py
node --import tsx bench/panel.mjs
node bench/worker.mjs
```

The snapshot command accepts a local ZIP path. Otherwise it downloads [Open Postcode Geo](https://www.getthedata.com/open-postcode-geo) and checks its SHA-256. A changed download requires reviewing the license, schema, hash, version and counts before updating the pins. Keep the original ZIP. The distributor does not promise a historical URL. The version is the CSV member date. The page mentions an older directory vintage. Confirm the original vintage before release.

Keep .cache private. Each area has a Parquet and digest. UNASSIGNED holds missing area labels. The source table retains terminated records. Verify the live counts in .cache/coverage.csv. Rebuild the generated client and metadata with the index. Use an isolated INDEX binding with public/data mirrored at gb/data. Never point at another snapshot.

Use GET /v1/forward with address, POST /v1/forward/batch with a JSON addresses array (1–25), GET /v1/reverse with latitude and longitude, or GET /v1/autocomplete with a postcode prefix in address and optional limit (1–20). Pass include=codes for the unit. The source has no council code. A missing postcode yields an empty list.

Derived from the ONS Postcode Directory under the [published terms](https://www.ons.gov.uk/methodology/geography/licences). Include these acknowledgments with results for the 2026 snapshot.

- Contains OS data © Crown copyright and database right 2026
- Contains Royal Mail data © Royal Mail copyright and database right 2026
- Contains National Statistics data © Crown copyright and database right 2026
