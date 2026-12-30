# France (FR)

Experimental standalone Worker. See [address evidence](RESEARCH.md), [design](DESIGN.md) and [measurements](BENCHMARK.md). No keys or endpoint are issued here.

## Build

Use Linux, Python 3.12, Node 24, npm and flock. Allow at least 20 GB free for a new local build including temporary sorts. The pipeline processes departments sequentially. The optional scripts/stage.py requires boto3 and work credentials. It probes a unique object before staging any files. Run from this folder in a fresh virtual environment.

```sh
python -m pip install -r requirements.txt
./scripts/build.sh
node_modules/.bin/tsc
node_modules/.bin/tsx --test bench/match.test.ts
node bench/local.mjs fr 0
```

The last command starts workerd with a local object reader, exercises the routes and exits. No live bucket is needed. To run a local HTTP service, use the same harness with SERVE=1. Keep it on loopback. For a Worker bundle resolve shared imports with NODE_PATH=$PWD/node_modules and target the workerd condition. Use an INDEX binding rooted at the contents of .cache/index, with data/, aux/data/ and places/data/ from the same snapshot. Access control uses the shared KEYS binding. Never expose a keyless test server publicly.

```sh
SERVE=1 node bench/local.mjs fr 0
curl -G http://127.0.0.1:8799/v1/forward --data-urlencode 'address=1 Place de la Concorde 75008 Paris' -d include=codes
curl http://127.0.0.1:8799/v1/forward/batch -H 'Content-Type: application/json' -d '{"addresses":["Place de la Concorde 75008 Paris"]}'
curl 'http://127.0.0.1:8799/v1/reverse?latitude=48.8655&longitude=2.3211'
curl -G http://127.0.0.1:8799/v1/autocomplete --data-urlencode 'address=Place de la Con 75008'
```

Forward search accepts 1–250 characters. Use limit=1 through 20. Batch accepts 1–25 addresses in order, including repeated address parameters on GET. Results contain coordinates, formatted_address, match_level, coordinates_level and source. An ambiguous response has tied leading evidence or multiple relaxed candidates. Ask for include=codes to obtain postal_code and commune. An empty results list means no supported match. Reverse returns nearby address points within 250 m, without boundary containment. Autocomplete needs a way prefix and five-digit postal code.

## Updates and reuse

The build refreshes the [BAN CSV catalog](https://adresse.data.gouv.fr/data/ban/adresses/latest/csv/), checks publisher sizes and digests, and records SHA-256 hashes in .cache/sources.csv. Preserve .cache/catalog, raw/, receipts/ and points/ together. Use python scripts/ban.py --offline only for an existing pinned cache. Rebuild in a separate directory for a new release. Never switch a live reader between the two builds. The daily catalog is mutable and cannot recover a deleted historical snapshot.

The dbt table ban.adresses keeps a row per observation. Use source_sha256 and source_row to trace duplicate id values. The local database is .cache/fr_ban.duckdb. The optional fdl profile expects FDL_WORKING and FDL_DATA_PATH from a prepared DuckLake workspace. No publication is performed. The geocoder consumes the same intermediate Parquet and never reads benchmark data.

Credit **Base Adresse Nationale, communes, IGN** and the update date in each response when republishing. [Licence Ouverte 2.0](https://github.com/etalab/licence-ouverte/blob/master/LO.md) permits commercial use, transformation, redistribution and indefinite reuse subject to attribution. Respect personal data obligations. Separate diagnostics have their own conditions.

## Preflight

Run `python scripts/verify.py` to compare the declared export counts and source hashes against the local projections, count way and grid members and check manifest file sizes. Run `dbt test --profiles-dir . --no-partial-parse` against the local table. The .dbtignore rule separates FDL metadata from dbt source declarations. For an isolated local DuckLake check, use empty dedicated paths.

```sh
mkdir -p .cache/lake
FDL_WORKING="$PWD/.cache/catalog.sqlite" FDL_DATA_PATH="$PWD/.cache/lake" \
  dbt build --profiles-dir . --target fdl --no-partial-parse
```

This creates a local catalog and data files only. Registration, final identifiers, production bindings and deployment are separate operations. Do not use the residential reference files as integration fixtures. See [the evaluation protocol](BENCHMARK.md) for coverage gaps and the missing-commune failure mode.

### Localities and postal references

The third SDB namespace contains medians of BAN points grouped by named locality, [IGN ADMIN EXPRESS](https://geoservices.ign.fr/adminexpress) commune seats with [La Poste postal codes](https://data.laposte.fr/datasets/laposte-hexasmal) and recent same-code renames from [INSEE COG 2026](https://www.insee.fr/fr/statistiques/8740222). Credit IGN with the WFS retrieval date, La Poste (2026-12-08) and INSEE (2026). The postal and COG files are checksum-pinned. Review upstream changes before refreshing the pins. The IGN page receipts are under .cache/research. These references are available under the French Open Licence.

A locality result estimates a named area. A municipality result is either the coordinate-wise median of road centers in the matched postal area and municipality or the official seat. Neither level identifies a house. A corrected postcode requires a matching municipality code, street and base number. An unresolved suffix is marked separately. A relaxed match can still be wrong, especially for similarly named roads. Use the returned levels, ambiguity and source details when accepting results.

### Offline coverage checks

These optional jobs run separately from the API build. Install Shapely from bench/requirements.txt for the geometry conversion.

1. Run `python scripts/ways.py` after BAN ingestion. This records observed minimum and maximum numbers by parity for each exact label in a postal area and commune. These ranges can contain gaps and give no information about travel direction.
2. Run `python scripts/buildings.py` for [RNB](https://www.data.gouv.fr/datasets/referentiel-national-des-batiments/) building IDs, status and representative coordinates. Each regional archive is checked against its publisher digest. The projection excludes address links and building outlines.
3. Run `python scripts/roads.py 48` for all numbered sections in one department or use `--sample` for first pages nationwide. With no arguments it requests all pages. The [IGN BD TOPO](https://geoservices.ign.fr/bdtopo) WFS is live. Inconsistent counts or duplicate identifiers invalidate the affected department. The partition uses the left municipality code. Both original sides, bounds and geometry in WGS84 WKB are preserved.
4. Run `python scripts/sections.py` and `python scripts/inventory.py`. The inventory distinguishes missing regions, partial pages and empty responses. Candidate sides have two distinct positive numbers of equal parity and a street label. They are unverified for interpolation. The API does not use these ranges as measured points.

Credit RNB and IGN BD TOPO under Licence Ouverte 2.0 with the respective dates in the receipts. Keep local copies of retrieval receipts alongside each release. No survey queries or measurements are used by these jobs.

The primary build also uses [DGFiP TOPO](https://www.data.gouv.fr/datasets/fichier-des-entites-topographiques-topo-dgfip-1) (9 December 2026, Licence Ouverte 2.0) for road aliases. Credit DGFiP with this date when using an alias. Only active road codes with an unambiguous BAN correspondence in the municipality and postal area are eligible. TOPO supplies names and identifiers. Its coordinates are never used. The source digest refers to the decompressed column projection. For the census comparison run `python scripts/coverage.py` followed by `python scripts/ratios.py` after the offline inventory. Ratios use constructed buildings and can exceed one.

### Publisher-specific local packages

After the BAN coverage, regional inventory and fiscal directory have been prepared, run `BUILD_PACKAGES=1 python scripts/packages.py`. This writes draft dbt projects under .cache/packages with dataset, schema and table metadata, a source manifest, and local DuckLake data. Local input paths are relative to these generated projects. Keep each generated project inside the same working tree. Re-run the inventory and generator after a source change. The RNB table retains status, the DGFiP table includes cancelled entities, and the IGN table deliberately excludes incomplete regions. Source URLs and digests are stored on every row. Filter RNB to constructed status before comparing with current address coverage. No catalog registration or publication is performed.

The final municipality fallback uses active DGFiP municipality labels or a compact spelling only when the current postal directory and other sources have no result. It requires a single candidate municipality. Without a house number match, it can return street precision only when the spelling independently identifies the same municipality and exactly one road matches the normalized street signature. The returned municipality_match field distinguishes the fiscal source from spelling recovery.

The local December 30 inventory covered 109 departmental exports. RNB contained 44,914,715 records, of which 44,868,291 had constructed status. The WFS reported 4,560,915 numbered sections. Of 903,350 downloaded sections, 458,350 belonged to the 14 nonempty departments with verified full page sets and were eligible for the local DuckLake project. All other road observations remain partial.

For authorized bulk collection of numbered road sections, scripts/complete_roads.py
uses a shared interval between request starts and bounded pending reads.
A 403 or 429 creates a persistent stop flag for that provider. Do not
retry a blocked provider. Run scripts/sections.py offline to validate
the cached prefix for each department. Only complete departments qualify
for packaging. Counts do not establish nationwide geometry coverage.

When the full street and locality labels fail, a named development or
a large fiscal number can trigger an additional locality search. It tries
the name without the development type and common French article variants.
Only a single match in the verified municipality is accepted. The result
has locality precision and carries the relaxed flag.

For postal prefixes 971–974 the relaxed alternate-code search can check
up to eight other codes in that prefix. Elsewhere it checks up to three.
It considers all returned house matches before applying the response
limit, so a limit of one cannot conceal competing matches in this step.

For a fixed SDB snapshot, a reader retains up to 32 postal directories
with a combined limit of 4,096 rows, plus at most 128 municipality
postcode lists of at most 32 codes each. The limits apply per bucket
binding in each isolate. Completed directory rows can be reused across
requests. Pending lookups stay within one reader instance. This cache
holds public directory entries and their normalized labels. Do not
replace a snapshot under a live binding.
