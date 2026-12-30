# Finland geocoder

Standalone local Worker for Finland and the Åland addresses included in the national delivery. Unreleased. See [source review](RESEARCH.md), [design](DESIGN.md) and [evaluation](BENCHMARK.md). The service has no external lookup at request time.

## Build

Use Linux with Node 24, Python 3.12 and a virtual environment. Install the shared Worker dependencies in the same checkout. Start from the repository root.

```sh
(cd worker && pnpm install --frozen-lockfile)
cd countries/fi
npm ci
python -m pip install -r requirements.txt
bash scripts/build.sh
```

The last command checks the SHA-256 of the pinned address ZIP and projects it into postal-prefix partitions. It verifies row uniqueness and coordinate bounds, generates the retrieval rows with DuckDB and writes only SDB files to public/sdb/data. Hold a single build lock and keep 12 GB free before compiling. A national build replaces the selected local index. Use PILOT=1 only in a separate worktree for prefixes 00 and 22. Set BUILDINGS=1 to include the optional building table. Its live pages can change. Never silently mix revisions. For an exact rerun retain the validated CSV pages and receipts. The default address-only build has no dependency on the live building service.

```sh
python scripts/coverage.py
python bench/sample.py
node_modules/.bin/tsx bench/test.ts
../../worker/node_modules/.bin/tsc -p tsconfig.json
SINGLES=30 node bench/local.mjs fi 100
SERVE=1 node bench/local.mjs fi 0
```

The local process listens on loopback, port 8799 by default. The final argument simulates milliseconds per storage read. All raw data, panels and individual responses stay outside Git.

## API

* GET /v1/forward accepts address, optional include=codes, limit from 1 to 20 (default 1) and optional fallback=street or fallback=locality.
* POST /v1/forward/batch accepts a JSON object with addresses (1–25 strings), limit, include and fallback. GET accepts repeated address parameters. Results preserve input order.
* GET /v1/reverse takes latitude and longitude in decimal degrees and returns nearby numbered building points within 300 metres.
* GET /v1/autocomplete accepts address with at least four normalized street characters. It returns street and postal code suggestions without coordinates.

Each address is limited to 250 characters. An empty results array means no match. Ambiguity reflects the candidate set before applying limit. A building coordinate does not establish a delivery entrance or an apartment. Return codes only on request. Use source_id with the snapshot version to recover the source row. Always retain attribution.

### Postcode conflicts

By default, a supplied postcode must match. For lists with stale postcodes, opt into fallback=locality on forward or batch requests. When the street and house number have no candidate in the requested postcode, both a supplied postcode and an exact normalized postal locality are required. All remaining matches must share one municipality and one valid nonzero five-digit postcode. A municipal alias alone cannot resolve a conflict.

Each recovered result has postal_code_match set to false. With include=codes, codes.postal_code is the candidate postcode. Preserve the original input and review these results before using them. Existing matches omit the flag. This mode never falls back to a street representative.

### Reviewing ambiguous results

Forward and batch responses include the following fields for each input, even when limit is 1.

|Field|Meaning|
|---|---|
|candidate_count|Number of candidate records after filtering, before the limit. Several records may share a position.|
|farthest_candidate_distance|Approximate distance in whole metres from the first candidate to the farthest surviving candidate. Null for no match, zero for a single candidate or positions that round to zero distance.|
|ambiguous|True when more than one candidate remains, including coincident candidates.|

For a task requiring 100 m precision, inspect results with farthest_candidate_distance above 100 before accepting the first point. Request more candidates using limit. Other errors can still occur when a building is missing, a source point is inaccurate, or the wrong street matched. Street fallback measures the separation of street representatives only. A single representative says nothing about the length of that street.

## Refresh and staging

Run python scripts/check-source.py to compare published counts. A matching count cannot detect edits. Stage changes in a fresh directory, review terms and hashes, run quality tests and compare the panels before switching snapshots. Install boto3 separately for optional staging. The checkpoint script uses only R2_ENDPOINT, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY. Run python scripts/checkpoint.py backup after a validated projection, or python scripts/checkpoint.py restore DIGEST before building in a new cache. It tests a temporary object before use. These checkpoints cover the shared address Parquet only.

For a separate evaluation deployment bind INDEX to an isolated read-only release bucket with paths relative to public/sdb, including data/manifest.json. Do not bind a staging bucket or expose the cache. Bind KEYS to the shared key service before enabling access. No deployment configuration or credentials are included.

## Data notice

Lähde: Syke Ryhti. Building addresses (30 September 2026 snapshot), and building information when explicitly enabled, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Fields selected, coordinates rounded, keys normalized and candidate order derived. Postal coverage statistics from Statistics Finland, Paavo 2026, CC BY 4.0. Source licences continue to apply to reused data.

The default build also downloads [Statistics Finland municipal divisions 2026](https://avoindata.suomi.fi/data/fi/dataset/kuntapohjaiset-tilastointialueet) under CC BY 4.0. It retains only distinct code and name pairs and verifies their digest. Preserve .cache/municipal.json for offline replay alongside the address ZIP. A changed digest requires review.

Source catalogues include [Ryhti addresses](https://avoindata.suomi.fi/data/fi/dataset/rakennetun-ympariston-tietojarjestelman-rakennusten-osoitetiedot), [Ryhti buildings](https://avoindata.suomi.fi/data/fi/dataset/rakennetun-ympariston-tietojarjestelman-rakennustiedot) and [Paavo](https://avoindata.suomi.fi/data/fi/dataset/paavo-postinumeroaluetilastot).
