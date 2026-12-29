# Australian geocoder prototype

Unreleased and unverified on real data. See [research](RESEARCH.md), [design](DESIGN.md) and [evaluation](BENCHMARK.md). No production bindings. Never use output to generate mailing addresses without independent verification of delivery. Keep original notices and review the [licence](https://data.gov.au/data/dataset/19432f89-dc3a-4ef3-b943-5326ef1dbecc/resource/09f74802-08b1-4214-a6ea-3591b2753d30/download/20160226-eula-open-g-naf.pdf) before redistribution.

From countries/au with Node 24 and Python 3.13 in a virtual environment:

```sh
node bench/check.mjs
pnpm --dir ../../worker install --frozen-lockfile
npm install
python -m pip install duckdb pyarrow
# Set GNAF_SHA256 to the reviewed archive digest.
python scripts/build.py /absolute/path/to/projections ACT
node_modules/.bin/esbuild src/index.ts --bundle --format=esm --platform=browser --outfile=.cache/worker.mjs
```

Use a fresh checkout per snapshot. Omit ACT to require all nine region files. Each REGION.parquet must have a sibling REGION.json with region, sha256 and source_sha256. See models/points.sql for required columns. Preflight disk and memory before a full build. The first SDB build must generate src/sdb.generated.ts. Use public/sdb as the root of the local INDEX bucket, with data/ below it. No deployment is configured.

GET /v1/forward takes address, optional limit (1–20) and include=codes. GET /v1/forward/batch takes repeated address parameters. POST accepts a JSON object with addresses (1–25), limit and include. GET /v1/autocomplete needs at least twelve normalised address characters. GET /v1/reverse accepts latitude and longitude and returns the closest indexed numbered record within 50 m. It does not resolve boundaries. All four routes are experimental. Inspect ambiguous and the evidence fields before use.
