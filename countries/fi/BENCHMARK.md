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

### Local results, 2026-12-30 UTC

At c466b57 both smaller layouts returned identical responses for 5,709 development queries plus 200 each for street and locality fallback. For 200 reverse cell groups and 200 suggestion keys, retrieved rows also matched in order. Both exhaustive comparisons (8 and 16 KiB) matched all 2,402,643 keys and 8,258,425 rows against the reference. These checks used the same December source version in each manifest.

|Build setting|Index bytes|First request bytes|Warm mean bytes|Batch of 25 bytes|
|---|---:|---:|---:|---:|
|256 KiB reference|324,936,678|117,045|30,878|767,238|
|16 KiB|302,812,615|176,385|14,363|355,200|
|8 KiB|302,760,730|303,536|7,343|184,880|

The directory is read whole at startup. A range can cover adjacent blocks, so maxReadBytes is not an upper bound on response traffic. The warm forward read count averaged one in all runs. Reverse reads increased from 542 to 560 for the 8 KiB trial across the 200 groups.

|Setting|Simulated delay ms|p50 / p95 / p99 ms|Mean CPU ms|Batch CPU ms|Process peak KiB|
|---|---:|---:|---:|---:|---:|
|Reference|0|22 / 50 / 91|18.5|260|124500|
|8 KiB|0|8 / 16 / 62|4.7|50|135544|
|8 KiB|0|14 / 37 / 92|8.8|140|135448|
|Reference|0|15 / 40 / 85|9.6|130|124904|
|Reference|100|143 / 249 / 327|30.8|450|124132|
|8 KiB|100|111 / 197 / 214|10.4|80|134752|
|8 KiB|100|124 / 216 / 267|13.7|210|132032|
|Reference|100|147 / 292 / 335|36.9|310|123816|
|16 KiB|0|18 / 168 / 291|21.8|120|130780|
|16 KiB|100|129 / 264 / 326|22.3|90|125424|

The 16 KiB tests ran separately, once per delay. Each run used 100 warm singles. No HTTP errors occurred. The 8 KiB layout saved about 76% of warm forward bytes, with a larger directory and higher process memory. The observed process peak exceeded 128 MiB in those runs. The process includes the inspector and runtime, and sampled V8 heap stayed below 11 MB. Production isolate memory is unverified. The reference remains the default.

### Directory checks

On 2026-12-30 the city extracts contained 37,595 Espoo and 43,972 Vantaa rows. The number and street filters yielded 162,603 language entries. Of the resulting distinct municipality/street/number keys, 19,807 in Espoo and 35,936 in Vantaa had no counterpart in the December national address index. Multiple language keys can refer to one location. This counts supply only.

Run `node_modules/.bin/tsx bench/test.ts` for synthetic cases. With the December indexes and local dev and entrance panels, use `FI_DIRECTORIES=1 RYHTI_DIRECT=1 PROFILE_DIRECTORIES=1 SINGLES=25 node bench/local.mjs fi 0`. The panel batch timings go to stderr and default timings to stdout. Use 100 as the last argument for simulated 100 ms storage latency. The local entrance panel is a diagnostic sample with unverified independence. It does not establish residential or nationwide accuracy.

### Extended mode and local memory

Use `bash scripts/layout.sh 8192` once on the December projection to produce the small-block variant. Run with `ROOT=public/small-blocks PROFILE_DIRECTORIES=extended FI_DIRECTORIES=1 RYHTI_DIRECT=1 SINGLES=1 node bench/local.mjs fi 100`. Setting `NO_INSPECTOR=1` skips the inspector connection and reports null heap samples. For paired runs use 25 singles and zero delay in both processes.

In the 2026-12-30 local run, 78 batches of 25 facility queries with 100 ms simulated read latency had median response 1,099 ms and p95 1,300 ms. The mean process CPU delta was 95 ms per batch. There were 37.49 reads and 324,700 bytes per batch on average. These are warmed local process measurements. The process high-water mark of 184,244 KiB includes runtime overhead. The largest sampled V8 heap after a batch was 25,975,040 bytes. Neither measure certifies an isolate memory limit.

### Named-site integrity

Run `bash scripts/test-named.sh` after building the combined supplement. It reads all named rows from the derived Parquet, compares SDB values in batches of 128 and checks the parser and source identifier for each label. On 2026-12-30, 22,370 keys represented 21,750 source addresses across 302 municipality codes. All round trips passed. These results test index integrity only. The combined SDB occupies 4,376,060 bytes, including the original municipal entries.

For the local facility profile use `ROOT=public/small-blocks FI_NAMED=1 FI_DIRECTORIES=1 PROFILE_DIRECTORIES=extended RYHTI_DIRECT=1 SINGLES=1 node bench/local.mjs fi 100` with the December small-block build and local panels. No residential accuracy claim follows from this test.

The 160,245 municipal keys also returned identical rows in the same order from the directory and combined SDB clients. With the combined index and 100 ms simulated read latency, the 78 local batches of 25 had median 1,083.5 ms, p95 1,288 ms and mean process CPU delta 92.6 ms. Mean storage use was 38.31 reads and 364,024 bytes per batch. This measurement does not establish production memory compliance.

### Postal labels and endpoint trials

On 2026-12-30 the combined index occupied 4,423,507 bytes. The named-site integrity command also compares 3,018 postal keys with the Paavo projection and checks 6,036 Finnish and Swedish labels against synthetic numbered fixtures. The original coverage table retained identical rows with the shared projection. Across two municipal housing diagnostics (32,274 input lines) the 120 numeric ranges already had full national matches. These data do not demonstrate a gain from endpoint recovery.

The same 78 facility batches with 100 ms simulated latency had median 1,143 ms, p95 1,364 ms and mean CPU 89.1 ms. Mean reads and bytes per batch were 38.79 and 372,088. Local workerd process peak was 189,456 KiB. These timings preceded a whitespace and punctuation adjustment verified by replaying the panel.
