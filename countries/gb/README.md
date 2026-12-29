# UK experimental postcode Worker

Unverified development code. Great Britain postcode points only. No Northern Ireland data, house-level matches or national evaluation. See [research](RESEARCH.md), [design](DESIGN.md) and [evaluation](BENCHMARK.md).

Use Node 24, pnpm and Python 3.12 on Linux. Run from this directory:

```sh
pnpm --dir ../../worker install --frozen-lockfile
npm install
npm test
python -m pip install duckdb
npm run build -- /path/to/reviewed/partitions
```

Input is a single reviewed Code-Point Open release. Supply uppercase area Parquet files with matching .sha256 sidecars and receipt.json (release, sha256, members and rows keyed by Parquet filename). Required columns include postcode, pqi, district, latitude, longitude, release, archive_sha256, member and record. Use WGS84 for derived positions. The build checks manifest consistency, not national completeness. Inspect .cache/coverage.csv before using the generated client. Bind INDEX to an isolated test bucket with public/data mirrored under gb/data. Never use production bindings.

GET /v1/forward takes address. GET /v1/forward/batch takes repeated address parameters and POST accepts an addresses array (1–25). GET /v1/reverse takes latitude and longitude. GET /v1/autocomplete takes address and an optional limit of 1–20. Pass include=codes for the unit and its assigned district. Forward returns an empty list for missing codes. Each returned point includes attribution, source record and quality. Preserve all [required acknowledgements](https://www.ordnancesurvey.co.uk/products/product-support) and check the copyright year against the release.
