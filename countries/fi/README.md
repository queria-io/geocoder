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

### Direct national snapshot

To build from the national Ryhti WFS, run the following from countries/fi with the dependencies above.

```sh
python scripts/test_direct.py
RYHTI_DIRECT=1 bash scripts/build.sh
RYHTI_DIRECT=1 python scripts/coverage.py
```

The WFS build is a separate address-only index. Keep 16 GB free for a fresh run. It stores UTF-8 CSV pages, receipts and the 17-column address projection in .cache/ryhti-direct. The addresses directory contains Parquet by two-digit postal prefix. The coverage report uses Paavo denominators. The index is under public/ryhti-direct/data. Use that data directory with the INDEX binding, keeping the data prefix. The Worker gets the date from the same SDB manifest it uses to search. The original untagged index is the September delivery. To compare response times with the original development inputs, keep .cache/dev.jsonl from the original build and run RYHTI_DIRECT=1 SINGLES=100 node bench/local.mjs fi 100.

A changed page stops the build. To reproduce the pinned version after a live update, restore the retained raw pages under .cache/ryhti-direct/raw. For a new edition run python scripts/ryhti-pages.py --stage in a clean checkout. Repeat there to resume. Check the count, dates, terms, field layout and page hashes in downloads.json and verified.json against the source before replacing models/ryhti-pages.json. Update the delivery date in scripts/direct.py, sdb.config.ts and bench/local.mjs together. Rebuild and compare coverage, source links, coordinates and search results. Do not copy partial pages between editions.

Lähde: Syke Ryhti, open_address, retrieved 2026-12-30. Selected fields, converted EPSG:3067 to longitude and latitude, rounded coordinates to seven decimals and built search keys. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

### Floor and staircase hints

Use fallback=unit on forward or batch for address lists containing floors and staircase letters. A numeric floor marked krs, kerros, vån or våning immediately before the postcode can be omitted. The result then includes ignored_floor. With both a nonzero postcode and a locality, a detached uppercase letter can be interpreted as a staircase. An exact subdivision in the postcode always takes priority. Only if no such subdivision exists can the base number be returned, with ignored_staircase set to the letter. The candidates must agree on the municipality. An attached letter is retained. The result describes a building, with no guarantee about the door or floor. This option is separate from street estimation and postcode relaxation.

### Optional city directories

Run `bash scripts/directories.sh` from this directory with the Python and npm dependencies installed. This validates two pinned source files, produces separate Parquet deliveries in `.cache/directories` and builds a second SDB under `public/directories/data`. Keep this data tree separate from the national one. An optional Worker binding named `DIRECTORIES` must resolve its own `data/` paths. No bucket is provisioned by this build. Without the binding, requests for either directory mode return HTTP 400.

Use `fallback=directory` on forward or batch to try numbered municipal addresses after a strict miss. Use `fallback=directory_unit` to also try the unit interpretation last. Each mode leaves ordinary strict hits intact. A city record includes its own `source`, overriding the batch default. It has `match_level=house_number`, `coordinates_level=address_point` and `postal_code_match=null`. The supplied postcode can be wrong. Do not infer occupancy, a building entrance or a validated postal address. For `include=codes` the directory supplies only the municipality.

Sources retrieved 2026-12-30 under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

- [Espoon kaupunki, Espoon osoitteet](https://avoindata.suomi.fi/data/fi/dataset/espoon-osoitteet)
- [Vantaan kaupunki, Vantaan osoiteluettelo](https://avoindata.suomi.fi/data/fi/dataset/vantaan-osoiteluettelo)

We select fields, transform EPSG:3879 to WGS84, round to seven decimal places and normalize keys. Preserve attribution, licence and change notices. Keep the original XML and ZIP outside Git as `.cache/m-espoo.xml` and `.cache/m-vantaa.zip`. A live WFS timestamp alone can change the hash. On mismatch the download stays in a .part file. Review schema, CRS, counts, licence and hashes before replacing a pin and changing the release date in the SDB config and Worker. Espoo IDs refer to the feature order within that snapshot only.

### Optional extended recovery

With the directory binding configured, `fallback=extended` preserves hits from `directory_unit`. On misses with both a postcode and locality it checks a municipality in parentheses after a district name. It requires a unique municipal code and the supplied postcode for this interpretation. Otherwise it can try the existing locality and street modes in that order. An unrecognized or conflicting parenthesized municipality stops that retry.

Inspect `locality_match=parenthesized_municipality` for the district rule, `postal_code_match=false` for a conflicting postcode and `coordinates_level=street` for a representative point. A street match does not establish the house number. Keep the default strict mode when approximate results are unsuitable.

### Named buildings and premises

Run `bash scripts/build-named.sh` for the full December national and supplementary builds. When the verified December direct build is already available, run only `FI_NAMED=1 bash scripts/directories.sh`. This reuses the same nationwide address Parquet and both city extracts. The result under `public/supplement/data` is an alternative to the directory-only tree for the same optional `DIRECTORIES` binding. Pair it with the December national index. The ordinary directory build and the default strict mode remain available.

With this supplement, `fallback=extended` can make one last attempt after earlier matches fail. It requires a postcode and locality. A unique unnumbered Ryhti name returns `match_level=address_name` and `coordinates_level=building`. This is the location of a registered building associated with the name. It does not establish a park centroid, public entrance, house number or occupancy. For numbered addresses with a recognized building, door, staircase or floor suffix, `ignored_qualifier=premises` indicates that the qualifier was not resolved. A duplicated postal locality is reported as `ignored_qualifier=repeated_locality`. Check ambiguity before using a result for navigation.

The named records use the same Syke Ryhti attribution as the national index. The city entries retain their individual sources. No new source download is needed for names.

### Postal area and range evidence

With the combined index and `fallback=extended`, a comma-separated district can be verified against the Finnish or Swedish label of the specified statistical postal area. A match includes `postal_area` with the source feature ID and attribution. A separately marked Finnish or Swedish visiting address can supply the numbered address when the whole line fails. Check `used_visiting_address` for this case. Neither route accepts a conflicting postcode.

When an exact numeric range fails and the previous result was a street estimate, the same mode can return the two stated endpoints as alternatives. Inspect `evidence.method=listed_range_endpoint` and `requested_range`. The response remains ambiguous even with limit 1. A building point for an endpoint does not establish a match for the complete range.

Run `python scripts/paavo.py` to stage the [Statistics Finland Paavo 2026](https://avoindata.suomi.fi/data/fi/dataset/paavo-postinumeroaluetilastot) extract independently. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Retrieved 2026-12-30. Selected columns, preserved both names, added the download checksum and mapped count values of −1 to null. The same Parquet supplies regional coverage totals and the optional SDB. Preserve source attribution and change notices.
