# UK benchmark protocol

No independent sample has been accepted. No national score or comparison is available.

Keep all data under .cache. Audit source rights, survey method, coordinate precision, observation date and upstream lineage against the index first. Reject geocoded, ambiguous and shared-source references. Use stable string IDs, globally consistent building, parcel and canonicalAddress keys, and set independenceReviewed only after manual review. Run python bench/split.py .cache/input.jsonl .cache/split once. Keep confirmation data sealed until code, source hashes and indexes are frozen. Connected components are assigned by SHA-256 modulo five with seed gb-v1.

Run node --import tsx bench/report.mjs .cache/split/dev.jsonl .cache/predictions.jsonl for each engine and panel. Reference rows require id, latitude, longitude, region, type, source, settlement and postcodePresent. Predictions require id and ordered results, including [] for abstentions. Each result requires latitude and longitude, with method point or range only for proven address points or interpolation, and numberMatched only for confirmed numbers. Assign lad to both sides with one boundary vintage and omit ambiguous reference councils. Never use the input postcode district to grade the returned point.

Use separate independent, index perturbation, geographic holdout and practical panels. Repeat with and without postcodes. Stratify residential type and settlement. Report population-proportional, region-balanced and pattern-balanced samples separately. Retain all misses in coverage, number, method and top-k denominators. Top-k is proximity within 100 metres, not identity. Use lower median and nearest ranks for answered distances. Report both denominators for distance thresholds. Missing council predictions count against accuracy but are not a wrong code. Reject empty panels and incomplete prediction files.

For paired local comparisons record binary revision, import vintage, country filter, resources and command. Run identical rows in the same order. Keep source-restricted comparator outputs separate. No external queries.

## Snapshot integrity

Run the panel commands in README after a full build. Every indexed unit is tested for text extraction. The country probes append the recorded country or a different one. A matched token does not imply a valid address. Separately retrieve 1,000 units per country ordered by a seeded SHA-256 hash and compare the record, country and coordinates with the input to SDB. Both checks use index data. Neither measures positional accuracy.

## Local observations on December 29, 2026

The ZIP with SHA-256 db8cddd0a4cb26462969322fd856fc0160b6dff6e1881614ad714f859cacdb19 contained 2,655,278 in-scope units including expired codes. Of 1,749,386 live units, 1,744,035 met the quality rule. The build produced 7,220,552 rows across three key families and 89,017,422 bytes in three SDB files. The largest cell held 2,194 units.

Each row below tests 1,744,035 units. Count a returned code equal to the original. For conflicting suffixes abstention is intended. The comparator extracts the first postcode token and has no country verification step.

|Input|Parser with country check|postcode 5.1.0 match|
|---|---:|---:|
|Compact lowercase|1,744,035|1,744,035|
|UK suffix|1,744,035|1,744,035|
|Correct country suffix|1,744,035|1,744,035|
|Conflicting country suffix|0|1,744,035|
|Full-width characters|1,744,035|0|

All 3,000 sampled exact reads reproduced their input. This tests transport and decoding only. No housing or positional accuracy can be inferred.

The local Miniflare test uses a file service and three civic postcodes in rotation. Timings start after the runtime is ready. Counts include metadata and requested ranges. CPU and high-water memory are process counters from Linux, not isolate or billing measurements.

|Delay per read|Calls|First / second ms|p50 / p95 / p99 ms|Mean reads / bytes|Mean CPU ms|
|---|---:|---|---|---|---:|
|0 ms|90|169.21 / 17.40|5.30 / 17.40 / 169.21|1.022 / 22,424|5.56|
|100 ms, warm|12|107.04 / 109.86|109.86 / 121.57 / 121.57|1 / 22,043|6.67|

All 102 requests succeeded. A 25-row batch with three distinct units took 25.74 ms. Ten more batches averaged 10 ms of process CPU. Process peak reached 150,752 KiB after dense reverse probes. The 128 MB isolate limit is unverified. Distinct addresses, cold storage and production throughput require separate tests.

## Local R2 binding

After generating the panel, run these commands on Linux.

```sh
node_modules/.bin/esbuild src/index.ts --bundle --format=esm --platform=browser --outfile=.cache/worker.mjs
node bench/r2.mjs .cache/worker.mjs
```

Miniflare stores the three index files in a private local R2 simulation. No remote bucket or credentials are used. A coprime stride interleaves the countries. Check every returned source record and both coordinates against the original panel.

|Rows per request|Requests|First / second ms|p50 / p95 / p99 ms|Mean process CPU ms|
|---|---:|---|---|---:|
|1|300|37.80 / 9.03|6.42 / 15.90 / 32.00|6.87|
|25|120|57.09 / 68.13|90.37 / 178.70 / 258.16|102.42|

All 3,300 responses at row level matched, including the 300 units repeated across runs. Process CPU includes storage emulation. Uploading the entire local index into that process makes its resident memory unsuitable for measuring isolate memory. No network delay was injected in this run.

## Full exact-index audit

Run `python bench/audit.py PATH_TO_PARTITIONS` followed by `node --import tsx bench/audit.mjs`. This reads the original area Parquet files independently of the index projection, then calls SDB in ordered groups of 512. All 1,744,035 eligible postcodes parsed and returned matching country, coordinates, quality, member and record on December 29, 2026. A separate clean download also reproduced the release receipt. This test checks index fidelity only.
