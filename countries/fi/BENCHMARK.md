# Evaluation protocol

The indexed-address diagnostic cannot establish positional accuracy. Do not pool it with externally sourced panels. No independently surveyed national residential score is available.

Run python bench/sample.py after the address projection. Municipality groups use SHA-256 of fi-42: followed by the source municipality code. Reserve groups beginning with hex zero. Sort addresses by SHA-256 of fi-42: plus the address key and retain at most 20 per group. Require a street, a number and a five-digit postal code other than all zeros. This is an equal-area diagnostic by source code, including historical codes. It is not population weighted.

Run node_modules/.bin/tsx bench/run.ts dev MODE with plain, unit, bare, locality or sv. Unit inserts a staircase and apartment. Bare drops both locality and postal code. Locality drops only the postal code. The language variant uses the Swedish name where present and otherwise the original. Omit removes all retrieved points of the target municipality before matching for that request. This simulates loss of address points and does not model road coverage. Replace dev by check only after freezing. JSON diagnostics in .cache contain row-level observations. Never publish them.

Use the shared Worker distance in rounded metres. Report coverage, first building answer, municipality code equality, distance thresholds and answers beyond 1 km. For thresholds divide by all inputs and separately by coordinate answers. For distance quantiles take the nearest rank among answers only. Top 1/3/5 means recovery of the original address key on the indexed panel only. Geographic proximity and recovery of a particular building are different metrics. Street answers are never counted as building or house-number matches.

## Frozen indexed diagnostic, 2026-12-30 UTC

Code 8392425, standard national index built at 514394f without dwelling preference. SDB 0.19.0 produced 322,946,873 bytes in 155.165 seconds with cached inputs. The SHA-256 of data/manifest.json was a8cd67d141c4bbf356a4e18f21a1ac45a441627788479490c66ea6ee908aaaab.

|Panel and variant|Answers|Municipality %|Within 100 m %|Beyond 1 km per answer %|Median m|p95 m|Key top 1 / 3 / 5 %|
|---|---:|---:|---:|---:|---:|---:|---|
|Development plain|5709/5709|99.93|97.46|0.18|0|67|55.37 / 91.63 / 97.50|
|Check plain|439/440|99.77|96.36|0|0|75|60.91 / 94.32 / 98.18|
|Check unit|439/440|99.77|96.36|0|0|75|60.91 / 94.32 / 98.18|
|Check Swedish variant|439/440|99.77|96.36|0|0|75|60.91 / 94.32 / 98.18|
|Check locality only with street and number|439/440|99.77|96.36|0|0|75|60.68 / 94.32 / 98.18|
|Check bare|439/440|81.36|78.41|18.45|5|333409|48.86 / 80.45 / 86.82|
|Check omit|0/440|0|0|—|—|—|0 / 0 / 0|

Each check row reuses the same 440 targets. All answers here are numbered points. Municipality and 100 m rates use all inputs. Multiple buildings may share a street number. A zero median reflects reuse of source points. Supply a postal code or locality and inspect ambiguous results before accepting them. No tested fallback recovered omitted municipalities.

## Local timing

Run SINGLES=50 node bench/local.mjs fi 0 and repeat with 100. The last argument adds latency to each simulated storage read. These small warm samples include one read per query on average, 31,269 bytes and one serial stage. No request errors were observed.

|Delay ms|First / second ms|Warm p50 / p95 / p99 ms|Mean process CPU ms|Batch of 25 CPU / wall ms|Process high water KiB|
|---:|---:|---:|---:|---:|---:|
|0|180 / 32|16 / 32 / 119|11.4|140 / 164|121532|
|100|466 / 127|117 / 171 / 185|13.2|160 / 799|123156|

These are local workerd observations. Process measurements cannot establish production isolate memory, billed CPU or network performance. No comparable national Japan run was available.

## Candidate summary regression, 2026-12-30 UTC

The forward response at a5c2959 adds candidate_count and farthest_candidate_distance. Replay against 62dc387 compared 63,272 inputs across four panels. Each replay required the same sequence of SDB keys and identical response fields after excluding the two additions. The panels have different reference sources and should not be pooled for accuracy.

For each revision, run SINGLES=100 node bench/local.mjs fi 0 and repeat with 100. The local harness measured a cold request, 100 warm singles and a final batch of 25 per run. All corresponding requests had identical status, read count and bytes. Warm singles averaged one read and 31,267 bytes. Timings vary between runs and do not establish a speed improvement.

|Revision|Delay ms|Warm p50 / p95 / p99 ms|Mean process CPU ms|Batch CPU / wall ms|Process high water KiB|
|---|---:|---:|---:|---:|---:|
|62dc387|0|22 / 38 / 46|17.9|120 / 146|125176|
|a5c2959|0|16 / 27 / 37|11.0|110 / 138|124368|
|62dc387|100|124 / 150 / 170|17.2|350 / 841|123592|
|a5c2959|100|119 / 133 / 162|13.9|140 / 788|123656|

## Direct WFS build, 2026-12-30 UTC

At d9f8447 the national WFS delivery had 3,884,694 unique address keys and 3,570,058 numbered sites with a street name. Each address joined to a building in the 3,822,649-row building delivery. The municipality codes covered all 308 entries in the Statistics Finland list. This is a check on source coverage. It does not measure the share of real addresses that are present.

Run RYHTI_DIRECT=1 bash scripts/build.sh. Starting from checked CSV pages, repeat validation, projection, key generation and SDB compilation took 318.878 seconds locally. The new index used 324,936,678 bytes versus 322,946,873 bytes in the archived build. The original manifest digest was unchanged. The 3,862,225 shared address keys included 780 points that shifted over 100 m, including 75 over 1 km. Neither delivery can serve as independent truth for the other.

Run SINGLES=100 node bench/local.mjs fi 0 and repeat with 100, then repeat both commands with RYHTI_DIRECT=1. Both used the same September development inputs, a cold request followed by 100 warm singles and a batch of 25. No HTTP errors occurred. Warm reads averaged one object and one stage per single, with 31,267 bytes for September and 30,878 for December.

|Delivery|Delay ms|Cold / second ms|Warm p50 / p95 / p99 ms|Mean process CPU ms|Batch CPU / wall ms|Process high water KiB|
|---|---:|---:|---:|---:|---:|---:|
|September|0|161 / 31|20 / 31 / 38|15.7|120 / 136|126672|
|December|0|193 / 33|21 / 31 / 90|15.9|210 / 165|126776|
|September|100|477 / 147|114 / 128 / 153|10.8|120 / 782|124096|
|December|100|433 / 306|131 / 306 / 409|30.3|260 / 1146|126128|

The delayed December run was slower despite a similar read volume. These single local runs include process and inspector overhead. They do not establish the cause of the difference or production performance. The independent national accuracy test remains open.

Repeating the 100 ms delay test in reverse order gave December warm p50/p95/p99 of 131/157/174 ms and September 117/129/134 ms. Corresponding mean process CPU was 19.3 and 12.1 ms. All requests succeeded and average reads and bytes matched the first run. Tail latency varied substantially.

## Comparing SDB block sizes

Use the verified December address build and the original development inputs. Keep both reference and trial indexes. From countries/fi, run these offline tests with Node 24, Python and the packages from the README. Reserve 4 GB of temporary space for the build, plus space for the indexes and key list. The build script prints its temporary location. Use an ephemeral TMPDIR for isolated runs.

```sh
bash scripts/layout.sh 8192
python bench/layout-keys.py
node_modules/.bin/tsx bench/verify-layout.ts public/ryhti-direct public/small-blocks
node_modules/.bin/tsx bench/layout.ts public/ryhti-direct public/small-blocks
for delay in 0 100; do
  for name in ryhti-direct small-blocks small-blocks ryhti-direct; do
    RYHTI_DIRECT=1 ROOT=public/$name SINGLES=100 node bench/local.mjs fi "$delay"
  done
done
```

To try 16384, substitute medium-blocks for small-blocks and keep the reference unchanged. The trial uses SDB 0.19.0 with the same source, key order and exact index. Only the build setting maxReadBytes changes. Keep the original Worker and its generated client for these measurements. The build script checks that the generated search definition differs only by the budget. The sorted key list is temporary test input and is never used by the Worker.

The full comparison walks all distinct source keys through SDB in groups of 4,096. For each group it checks ordered key and value equality across both readers and verifies counts against the input Parquet. The separate development replay compares forward responses and ordered rows for reverse and prefix lookups. Those are regression checks. They do not measure independent accuracy.
