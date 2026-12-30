# Belgian evaluation protocol

## What the scores mean

No independent residential ground truth has passed the provenance review. These are matching diagnostics on addresses already in BeSt. A zero median is expected and says nothing about real-world entrance error. No dwelling type, urban/rural or population-representative claim is supported.

Run after the national build with BE_DATA still set:

```sh
python bench/sample.py
python bench/audit.py
node bench/test.mjs
node bench/run.mjs .cache/dev.json
bash bench/omission.sh
bash bench/profile.sh
node bench/summary.mjs
# Only after freezing the method
node bench/run.mjs .cache/check.json
```

Keep probes private. Input is the 27 December 2026 regional release. Seed be2026/ precedes region, municipality and street IDs. Take the first 500 street clusters in each region and split by MD5 order (first nibble 0–3 for confirmation, remaining for development). Within each choose the lowest MD5 of address ID. All variants of a sampled record stay together. Check for identical coordinates, inputs, records and streets across splits. No parcel ID or building key is available. Street-balanced sampling favors small streets. Box numbers do not establish apartment use. National totals weight generated variants, not residents.

Dev SHA-256 047f5b0b0f0e8764c67a709ec6043c62e28f1fca4a4f581cc994f0cdb71bfe53.
Confirmation SHA-256 9a14dd1560786540e323e87985d0a71d6e1b8680504d32d9640ea380328ad474.

The scorer uses haversine distance, nearest-rank quantiles on answers, and reports hit rates per input and per answer. Top-k means a candidate in the correct municipality within 25 m, not an exact ID. A missing result counts against hit rates and does not count as a distant answer. The omission control removes Flanders from all indexes and uses only its development probes. It tests wrong-region risk. No alternate road or building data is present.

## Initial local performance (88aa905)

Node 24, SDB 0.22.0, Miniflare workerd with a file-backed R2 stand-in. Run 100 standard inputs cycling BRU, WAL and VLG after a cold first query. Delay each file read by the indicated amount. The first warm query repeats the cold input. A single 25-input batch follows. CPU is a process counter with 10 ms ticks and inspector overhead. Heap plus backing store is sampled between calls, not peak isolate memory. The Japanese control is a fixed town lookup in the repository test fixture and ignores input. It checks the harness only.

| Target | delay ms | cold / second ms | p50 / p95 / p99 ms | mean CPU ms | reads | bytes | batch wall / CPU ms |
| --- | ---: | --- | --- | ---: | ---: | ---: | --- |
| BE | 0 | 119 / 63 | 23 / 85 / 134 | 17.5 | 2 | 46639 | 622 / 560 |
| BE | 100 | 502 / 274 | 227 / 323 / 382 | 20.3 | 2 | 46639 | 1635 / 180 |
| JP fixture | 0 | 87 / 20 | 12 / 21 / 28 | 6.7 | 2 | 239 | n/a |
| JP fixture | 100 | 517 / 219 | 220 / 277 / 285 | 11.2 | 2 | 239 | n/a |

HTTP errors 0 across these runs. BE maximum observed heap plus backing 15,949,660 bytes, process high-water 169,228 KiB. No production CPU, latency, memory or billing measurements. Download traffic overlapped profiling. The national SDB build took 46.838 s after 72.715 s of SQL preparation in this run.

## Independent intake

For an independently reviewed source, use python bench/independent.py followed by the path to a private JSON receipt. The receipt fields are specified in the script. Require primary evidence for geometry and address linkage before setting any review flags. Flags are attestations, not proof. The source file is a JSON array with WGS84 latitude, longitude, address, region (BE-XXX), municipality (NIS string), kind and stable building and/or parcel identifiers. No names or contacts. Run on one reviewed corpus at a time. Split connected components sharing an address, point, building or parcel by seeded SHA-256 and save only approved columns under .cache. Score with node bench/run.mjs .cache/independent-dev.json. No such source was qualified in this release.

## Comparator protocol

Use only local instances and the development split. For the parser-only control check out pelias/parser at 1cd1a23, install dependencies including lodash, then run PELIAS=/absolute/path/to/parser node bench/pelias.cjs .cache/dev.json. Exact first-parse house field equality: 1,341/1,500 standard, 1,346/1,500 without postcode, 1,250/1,500 uppercase, 1,336/1,500 number first, 499/507 alternate and 314/364 with unit. This is not a Pelias coordinate benchmark.

For a matched-data coordinate comparison, prepare a separate Python 3.12 environment with Addok 1.3.2 (f2cd74b), hiredis 3.5.0 and redislite 6.2.912183 (Redis 6.2.14 binary). Run ADDOK_ENV=/absolute/path/to/venv bash bench/addok.sh from the geocoder directory with the normal build environment active. This exports the same p and s records from the national intermediate file, fits an ephemeral Redis database on a private Unix socket, builds ngrams and uses the first ten non-autocomplete results. In addition to stock defaults, try moving an isolated numeric civic number before the street. Both receive the same raw probes. No output is used to build the Worker.

The official BeSt control uses structured street, number, postcode and municipality fields from the standard probes only. It therefore measures retrieval with parsing supplied. It shares registry lineage and cannot measure independent geodetic accuracy.

## Development controls (30 December 2026)

| Control | n | Answered | Municipality | House | Median m | Within 100 m | Over 1 km |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Addok default | 6871 | 6871 | 6869 | 1423 | 39.6 | 5072 | 57 |
| Addok with leading-number adapter | 6871 | 6871 | 6870 | 6247 | 0.0 | 6622 | 4 |
| BeSt in a Box 2026-52, structured standard only | 1500 | 1500 | 1500 | 1500 | 0.3 | 1500 | 0 |
| Flanders omitted, Flanders inputs only | 2067 | 0 | 0 | 0 | n/a | 0 | 0 |

The local BeSt service required remapping its unsupported file owner on rootless Docker. No address content was changed. Compare only the standard row below to its structured control. Differences below a metre can result from rounding the same positions to five decimals in the CSV. The omission run used the earlier parser (88aa905) and demonstrates a coverage gap when an entire regional source is absent.

The Addok adapter improves exact number retrieval but still misses unit and suffix cases. Its number-first control obtained 247 of 364 unit queries within 100 m versus 252 for stock settings. These tests use the same data and an intentionally limited adapter. They do not establish a general ranking across optimally configured systems. No full Pelias, Photon or Nominatim installation was measured.

The Addok export takes the first multilingual metadata record per street group. It was measured before sorting ties among alternate postal names. All civic numbers and coordinates were identical in the subsequent rebuild audit. Alternate locality selection can affect token matching. The standard probes use administrative municipality names. Rebuilding the control with a different Redis or catalog ordering can change tied rankings.

## Frozen method 94c33be

Two consecutive national builds produced the same Parquet SHA-256 b681f9e100a9d485499d370b6e49ec48b2a42349ef497bcadbecdb07016c3e53 and the same SDB revision d864c6daa3f3f7cbace1a18e5089cf2274e438385aab505f4f3afe1162627d92 (126,440,252 bytes). SQL took 47.855 and 48.857 seconds. SDB took 24.404 and 29.151 seconds. All figures below are counts except the conditional median. The development results guided changes. The confirmation split was scored after the freeze.

### Development

| Slice | n | Answered | Municipality | House | Median m | Within 100 m | Over 1 km |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| overall | 6871 | 6871 | 6871 | 6871 | 0.0 | 6870 | 1 |
| BE-BRU | 2741 | 2741 | 2741 | 2741 | 0.0 | 2741 | 0 |
| BE-WAL | 2063 | 2063 | 2063 | 2063 | 0.0 | 2063 | 0 |
| BE-VLG | 2067 | 2067 | 2067 | 2067 | 0.0 | 2066 | 1 |
| standard | 1500 | 1500 | 1500 | 1500 | 0.0 | 1500 | 0 |
| no_postcode | 1500 | 1500 | 1500 | 1500 | 0.0 | 1499 | 1 |
| case | 1500 | 1500 | 1500 | 1500 | 0.0 | 1500 | 0 |
| number_first | 1500 | 1500 | 1500 | 1500 | 0.0 | 1500 | 0 |
| alias | 507 | 507 | 507 | 507 | 0.0 | 507 | 0 |
| unit | 364 | 364 | 364 | 364 | 0.0 | 364 | 0 |

### Confirmation

| Slice | n | Answered | Municipality | House | Median m | Within 100 m | Over 1 km |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| overall | 6875 | 6870 | 6870 | 6870 | 0.0 | 6870 | 0 |
| BE-BRU | 2737 | 2736 | 2736 | 2736 | 0.0 | 2736 | 0 |
| BE-WAL | 2071 | 2071 | 2071 | 2071 | 0.0 | 2071 | 0 |
| BE-VLG | 2067 | 2063 | 2063 | 2063 | 0.0 | 2063 | 0 |
| standard | 1500 | 1499 | 1499 | 1499 | 0.0 | 1499 | 0 |
| no_postcode | 1500 | 1498 | 1498 | 1498 | 0.0 | 1498 | 0 |
| case | 1500 | 1499 | 1499 | 1499 | 0.0 | 1499 | 0 |
| number_first | 1500 | 1499 | 1499 | 1499 | 0.0 | 1499 | 0 |
| alias | 514 | 514 | 514 | 514 | 0.0 | 514 | 0 |
| unit | 361 | 361 | 361 | 361 | 0.0 | 361 | 0 |

Confirmation has 6,860 within 10 m, 6,865 within both 25 and 50 m and 6,870 within both 100 and 250 m. The p90 and p95 are zero. Top 1, 3 and 5 each contain a correct municipality and position within 25 m for 6,865 inputs. All answers use address points. There is no interpolation. Four misses are in Flanders and one in Brussels. No method change was made after scoring. The development error over 1 km concerns a missing postcode and has a valid alternative among the first five. This highlights residual ranking risk.

### Frozen workerd rerun

With the same 100 warm cases and profiler, 94c33be returned no HTTP errors. Zero injected delay gave cold 84 ms, second 24 ms, p50/p95/p99 13/25/29 ms and mean process CPU 10.4 ms. At 100 ms per read the corresponding numbers were 502, 223, 222/271/299 and 16.6 ms. Warm means were 2 reads and 46,636 bytes in both runs. The 25-input batch used 49 reads and 1,128,328 bytes, with wall/CPU of 320/280 ms and 1,590/180 ms respectively. Maximum observed heap plus backing was 17,400,835 bytes. Process high-water was 168,196 KiB. Runtime contention differed from the initial measurement, so this is not a controlled speedup.

## Civic point omission

Run BE_DATA=/absolute/cache python bench/gaps.py and node bench/run.mjs .cache/gap-dev.json --mask.
Select one numeric site with a single position per sampled street from groups with at least three numeric sites. Split entire streets by the first nibble of MD5 with seed be-gaps-v1/ (0–3 reserved). Cap each region and split at 2500 streets.
Intercept SDB point lookups before matching to remove that civic number in all candidate streets and all other points sharing the target coordinates. Leave street metadata available. Never use this diagnostic as independent accuracy. Empty groups are unanswered.
Development 7500 SHA-256 ae27495b5bcaeab284033329d817e52dcf7318fd9fe7b030a96dfeb8b49bb06f.
Confirmation 6206 SHA-256 847a6264e8da8ad63d516068291b983cc3ae13e40c2348d3a6887dbd2e19bac8.

### Paired fallback experiment (2026-12-30)

Freeze 304f4c2 against d47cb4b. With both commits available, run
`node bench/control.mjs`, then `node bench/run.mjs .cache/gap-check.json --mask --paired`.
The control sees the same masked SDB records. Rates use all inputs and distances use answered inputs.
The original matching development set (6871) had no distance changes.

|Split|N|Answered|Median m before → after|Within 100 m|Over 1 km|Midpoints|
|---|---:|---:|---:|---:|---:|---:|
|Development|7500|7499|68.6 → 8.3|4805 → 6931|100 → 12|4075|
|Confirmation|6206|6206|71.8 → 9.5|3825 → 5683|84 → 17|3329|

In confirmation, 1891 gained and 33 lost the 100 m threshold. Two newly exceeded 1 km.
Within 100 m by region was 1182/1206 in Brussels, 2271/2500 in Flanders and 2230/2500 in Wallonia.
No omitted number was reported as an exact match. Sampling streets with surviving neighbors
overrepresents recoverable omissions. These rates cannot be applied to real missing positions.

For a separate coverage audit run `python bench/unlocated.py` then `node bench/unlocated.mjs`.
Of 96372 Walloon civic groups without usable coordinates, 11583 returned a midpoint,
80046 a street representative and 4669 no answer. Review the 48 different groups
and 26 apparent exact matches separately. No positional truth is available for this audit.

Local workerd on every 937th unlocated row from offset zero (100 warm singles,
then 25 in a batch) used 1.95 reads and 44561 bytes on average. Without added
latency the cold/second requests took 131/46 ms, warm p50/p95/p99 were
16/39/49 ms and average process CPU was 13.2 ms. With 100 ms per read the
corresponding figures were 485/225 ms, 220/255/280 ms and 16.1 ms.
Batch CPU was 120 and 150 ms, respectively. No HTTP errors. Maximum sampled
heap plus backing storage was 17.92 MB, process high water reached 167400 KiB.
Neither measures peak isolate memory. These are local diagnostics, not live R2 results.

### Spaced suffix audit (1fe0ec0)

After the paired experiment, the separate unlocated audit exposed apparent
matches that dropped part of a number. Keeping detached suffixes before
postcodes reduced the 26 apparent address points to 12 (11 explicit unit
markers and one case-insensitive match). None certifies a unit position.
The revised totals are 80064 street representatives, 11579 midpoints,
4669 unanswered and 48 different street IDs within the expected municipality
and postcode, in addition to the 12 points. The latter two review categories
should not be counted as recovered sites. All aggregate metrics and read
counts on the original 6871 development inputs were unchanged. Confirmation
results above apply to their respective frozen commits only.

### Empty street groups and compound numbers (795699e)

Rebuild with the current SQL before running the unlocated audit. On the same
96372 groups, different street IDs fell from 48 to zero. Of the earlier 48,
41 had looked like house matches. Street representatives increased from
80064 to 80221, midpoints remained at 11579 and the 12 address points were
unchanged in count. Unanswered fell from 4669 to 4560, including 4549 with
no located point in the street and postcode. This checks returned identifiers
only. There is no reference distance. All aggregate development scores on
6871 inputs remained unchanged, with 3395 reads and 78650951 bytes.
The national index is 126498552 bytes. No confirmation reuse.

Run `python bench/postal.py` with BE_DATA set for a cross-postcode diagnostic.
Of 805 empty Walloon street and postcode groups, only 51 (203 sites) have
a located point for the same street ID in a different postal zone. Among
1502 directed numeric neighbor pairs across zones, 62 exceed 1 km.
This diagnostic counts both directions and uses approximate metric distances.

### Optional Verviers coordinates (4e78e39)

On the 2026-12-23 municipal extract (20962 rows), 126 unique links filled
missing registry positions. Both forward and reverse SDB input passed the
receipt check for all 126. Across 15504 one-to-one links already positioned
in both files, the median separation was approximately 2.43 m and five
exceeded 100 m. This comparison measures agreement only. Do not treat either
file as independent ground truth.

Repeated unlocated audit on the same 96372 inputs yielded 138 address points
(including 126 municipal), 80113 street representatives, 11563 midpoints,
4558 unanswered and no different street IDs. The original 6871 development
inputs retained the same grouped scores. Their run used 3396 reads and
78679087 bytes. The supplemented SDB occupies 126507385 bytes.

A cached full build took 118.827 s and reproduced the SDB manifest and
Parquet SHA-256 1d5e2d685f5ecce5e5ffb3adb05f6ca8ed2c9f029eb52be7017b5899dff34279.
The all-null guard in ffb3f28 was tested separately against synthetic inputs
and returned the identical 126 real additions in a two-way multiset comparison.
On the same local unlocated sample (100 warm singles), p50/p95 were 14/31 ms
without added delay and 221/305 ms with 100 ms per read. Average process CPU
was 10.9/17.7 ms and average reads were 2.00 (46013 bytes). No HTTP errors.
This small sample does not establish a latency improvement or production limits.

### Road-only input split

Run `python bench/roads.py` with BE_DATA set. Keep only current, positive
integer Namur sites with exactly one distinct position, separated before
matching by the first MD5 nibble of be-roads-v1/ followed by street ID
(0 through 3 reserved). This is an omission diagnostic conditional on known
street identity, not a test of parsing or independent positional accuracy.
Do not load municipal address or building panels for this experiment.

* Development 30097 SHA-256 de5b8d4cb3d43c294b48d09e0008895411217386cf220b0db26cf06518046fa2
* Confirmation 10668 SHA-256 ee07443af3c37d9a340bad103e048022c0978751ddd57bd0bdba7e15448486cb

### Road geometry results (34b1e76, 2026-12-30)

With NAMUR_ROADS set to the directory containing the 2021-08-29 road
Parquet, run `python scripts/roads.py .cache/roads-dev.json` then
`node bench/roads.mjs .cache/road-output.json`. Substitute roads-check.json
only for frozen confirmation. The script compares the section midpoint with
the range method on the same selected sections. It uses only street identity,
name, postcode and house number for prediction. Distances are conditional
on a unique range. Threshold counts use all inputs.

|Split|Inputs|Unique range|Median m before → after|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|---:|
|Development|30097|22912|42.01 → 23.20|18937 → 21537|1 → 1|
|Confirmation|10668|8088|42.83 → 21.70|6669 → 7688|0 → 0|

In confirmation 1203 crossed into 100 m and 184 moved out. The remaining
2580 inputs had no unique eligible range. Neither independent truth nor
nationwide accuracy can be inferred. These estimates use older municipal
geometry and may be on the wrong side of an intersection.

With both optional supplements the nationwide SDB is 126648813 bytes.
On the 96372 unlocated inputs, 290 used a road range and 16 used a long
section midpoint. Unanswered decreased from 4558 to 4550. The 6871 standard
development inputs retained identical grouped scores with 3394 reads and
77137379 bytes.

The same local 100 warm singles with both municipal supplements used 2.01
reads and 45395 bytes on average. Without added latency p50/p95/p99 were
12/21/35 ms, mean workerd CPU was 8.2 ms and batch CPU was 230 ms.
With 100 ms per read these were 224/289/310 ms, 15.7 ms and 190 ms.
No HTTP errors. These mixed requests do not isolate the cost of a range hit.

### Repeated batch protocol

For two builds use the same bench/local.mjs harness with a separate public/
index and Worker source per build. From the private unlocated audit array,
take every 181st input starting at index zero, filter out missing address
strings and retain the first 500. Run
`PROFILE=.cache/batch-sample.json SINGLES=5 BATCHES=20 node bench/local.mjs be 0`.
The final 20 rows represent disjoint consecutive groups of 25 inputs.
Compute nearest-rank p50 and p95 on those rows. Never publish the input array.

On 2026-12-30 the paired workload (500 inputs per build) used 560647a
followed by 36a8fe0 with the 0f90a38 harness. For 25 inputs per request,
workerd process CPU p50/p95 changed from 140/270 ms to 150/260 ms and
mean CPU from 180 to 159 ms. Response p50/p95 changed from 179/339 ms to
163/276 ms. Both returned HTTP 200 on every batch. This single ordered
comparison does not control for changes in host load.

### Alternate locality diagnostic

Run python bench/localities.py with BE_DATA containing the six street extracts
and BeSt regional address files. Use node bench/run.mjs .cache/localities-dev.json.
Choose one alternate postal label or city part per street and one located
integer civic number, preferring the base record. Pair queries with and
without a postcode. Sample 1500 streets per region and split from Flanders
and Wallonia by MD5 of be-labels-v1/ + region + / + street ID (0–3 first
nibble reserved). Brussels has no comparable labels in these fields.
This measures query handling against the registry, not independent accuracy.
Some city parts already match a post name in the address file.

* Development 6000 SHA-256 7026a750d7f64d9d2f12ac2048348027236276835a3ff33f868e815d669a8caf
* Confirmation 6000 SHA-256 532710738e6084affb921a75fbcc70ef2e8e23d7080d97066bf0d97c6127716b

### Locality results (2026-12-30)

Frozen 9496c28 against 8aa85a1. Run `node bench/control.mjs 8aa85a1` and
`node bench/run.mjs .cache/localities-check.json --paired`. Both use the same
lookup responses. The earlier control ignores the new locality fields.
Distance thresholds and municipality counts use all inputs.

|Split|Answered|Right municipality|House level|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|---:|
|Development, 6000|2924 → 6000|2922 → 6000|2922 → 6000|2922 → 6000|2 → 0|
|Confirmation, 6000|2922 → 6000|2920 → 5999|2921 → 6000|2920 → 5999|2 → 1|

In confirmation all 3000 postal-code queries returned the intended group.
Without a postcode, 2999 of 3000 did. The remaining Flemish postal-name
query selected a different municipality more than 1 km away. The correct
municipality and a point within 25 m appeared in the top three for all 6000.
These paired variants represent 3000 streets, not 6000 independent sites.
A house-level response does not imply a correct result.

The original 6871 development probes had no distance changes. The Walloon
unlocated audit still has 4550 unanswered and no different street IDs.
The new index is 127637784 bytes. On the same local 100 mixed singles
p50/p95 were 12/24 ms with no added delay and 221/267 ms with 100 ms per
read. Mean workerd CPU was 9.5 and 17.3 ms. Mean reads were 2.01 and
44388 bytes. This sample does not isolate locality queries.

### Matched-source Addok control for locality queries

Build the national civic index and create the private locality split as above.
Use the same isolated Addok environment as the original control. Set ADDOK_ENV
to that virtual environment and BE_DATA to the registry cache. Run from
countries/be with a private .cache directory.

```sh
bash bench/addok.sh .cache/localities-check.json --postal
node bench/paired_controls.mjs .cache/localities-check.json .cache/predictions.ndjson .cache/adapter.ndjson
```

The optional --postal export includes every available street metadata record
and supplies the individual Flemish postal names and Walloon city parts as city
alternatives. The original default export retains the first record only.
Both controls share the same positioned civic records with the Worker.
Addok does not receive the separate road estimate blocks. Compare the original
input against the leading-number adapter separately. The latter only moves
a numeric civic token to the start of the query. The paired report labels
outcomes using observed distance and municipality. A correct result within
25 m in the first five after a distant first hit indicates a ranking issue.
Other distant results do not identify the underlying cause on their own.

On 2026-12-30 the national export had 145109 positioned street groups.
The frozen confirmation panel contained 6000 inputs from 3000 streets.
All three runs answered all inputs. Median distance uses the registry
coordinates used to build the index and cannot measure real-world precision.

|Method|Correct municipality|House level|Median m|Within 100 m|Over 1 km|Top 3 within 25 m and correct municipality|
|---|---:|---:|---:|---:|---:|---:|
|Addok 1.3.2, original order|5983|0|64.26|3740|132|1528|
|Addok 1.3.2, number first|5981|5968|0|5960|26|5982|
|Belgian Worker logic, 9496c28|5999|6000|0|5999|1|6000|

Moving the number first in Addok brought 2222 queries within 100 m and
moved two outside. The original order yielded street results throughout.
The number-first control was closer to the Worker results. Its largest
100 m count difference was on Walloon city parts without a postcode
(1478 vs 1500). These are specific parser and ranking comparisons.
No claim about independent residential accuracy or all Belgian inputs follows.

### Street abbreviation and locality spelling probes

Run python bench/variants.py with BE_DATA set. Use node bench/run.mjs
.cache/variants-dev.json. Assign streets by the first MD5 nibble of
be-variants-v1/ plus region, slash and street ID (0–3 reserved). Within
each street choose one located current integer site with at most three digits,
preferring a base record. Sample up to 400 streets per region and language
per split with an eligible street type. Multiple language variants of one
street stay together. Query full and shortened forms with postcode, shortened
forms without postcode and, for eligible municipality names, both forms
with a pair of adjacent letters transposed. This deliberately concentrates
on address parsing and is neither a population sample nor independent truth.

* Development 12180 SHA-256 2e916d82c8056b7f533bf0c277f507b5594bb095b454d103169ba2edfab093e6
* Confirmation 9611 SHA-256 6a6a951e56cee37725ee3aeca3bd015ccfabd4ac6439dd7271602dead2d208c8

At 0c4c19a, run `node bench/control.mjs 949fd42` and then
`node bench/run.mjs .cache/variants-check.json --paired` after freezing
the method. The control answered the 2,051 full forms. The new version
also resolved 2,051 abbreviated streets with postcode, 2,051 without,
1,729 locality transpositions and 1,729 combinations. All 9,611 first
results matched the expected municipality and house and fell within 25 m
of the registry point. One input produced an ambiguity flag. The test
selects supported abbreviations and valid houses by design. It measures
neither false corrections on arbitrary inputs nor positional accuracy
against independent surveys.

For development diagnostics, run `node bench/guards.mjs` and
`node bench/run.mjs .cache/variants-dev.json --mask`. The former deletes
or changes the postcode on combined inputs. The latter filters point
candidates by house number and coordinate, leaving the street index intact.
The `paired` distance counters compare joint answers only.
`transitions` includes newly answered and newly unanswered inputs when
counting 100 m gains and losses. The control now bundles the entire
revision's src directory so subsequent changes to local imports cannot
leak into the control.

Run `bash bench/profile-variants.sh 949fd42` for a local workerd comparison
on every 23rd development input, starting at zero and stopping at 500.
For each version, measure the first request separately, then 100 singles
and twenty 25-address batches. Repeat the new version with 100 ms per
storage read and one batch. The singles reuse the start of the batch
sample. Count the workerd process CPU delta as a proxy, including runtime
overhead. Process high-water RSS and sampled isolate heap plus backing
storage are different measures. Neither establishes a production memory limit.

With the target points masked, none of 9,584 transformed development
inputs returned an estimate. Among 2,596 full forms, 2,535 received an
estimate and six exceeded 1 km. Removing or changing the postcode on
2,196 combined inputs yielded no answer in either condition. These tests
exercise the correction guards with synthetic changes only.

At 0c4c19a local warm singles took 14/26/35 ms at p50/p95/p99, with
2.03 reads and 50,391 bytes on average. With 100 ms per read the same
percentiles were 220/239/252 ms. At zero delay the 20 batches averaged
175 ms of process CPU, up from 110 ms on 949fd42 as more lookups reached
the address points.

### Missing numbers on sparse streets

With a populated local index and the variants development file, use
`python bench/gaps.py --extension` to create a separate confirmation
panel. Within each region, skip the previous check partition and the
first 2,500 eligible development streets. Exclude the street IDs in the
variants development panel, order the remaining clusters by the seeded
extension hash and take up to 5,000 per region. This separates the streets
from the two masked development panels for this experiment. It does not
guarantee isolation from all historic experiments or an independent survey.

* Run `node bench/control.mjs b42f78a`.
* Use `node bench/tail.mjs .cache/variants-dev.json` and repeat with
  `.cache/gap-dev.json` for development. The diagnostic attributes the
  old result to its fallback method. Far rows give region, error in metres,
  point count and up to three pairs of number offset and error. Loss rows
  give region, old and new error in metres, point count and number offset.
* Use `node bench/run.mjs .cache/gap-extension.json --mask --paired` after
  freezing the method. Remove the target number and points sharing the
  rounded target location from each queried group. Keep the street name
  and other addresses, including the rest of that municipality.

Of six errors above 1 km on 2,596 full variants, five came from using the
middle record. The remaining case came from an adjacent same-parity
number. Using the closest plain number when both adjacent same-parity
numbers are missing removed those five errors and introduced one new
error above 1 km. On 7,500 masked development inputs the number above
1 km fell from 11 to four. Twenty inputs moved outside 100 m while 169
moved inside. These results describe simulated missing positions.

Confirmation at d471668 used 11,003 inputs, SHA-256
`9d0590d777c2fa6283c205df7c45a74df2f1ee6bbae10df9707385cb92f5a4b3`.
Both versions answered 10,997. Threshold counts use all inputs.

| Region | Inputs | Within 100 m before | After | Over 1 km before | After |
|---|---:|---:|---:|---:|---:|
| Brussels | 1,003 | 980 | 989 | 0 | 0 |
| Flanders | 5,000 | 4,499 | 4,583 | 15 | 3 |
| Wallonia | 5,000 | 4,479 | 4,618 | 17 | 12 |
| Total | 11,003 | 9,958 | 10,190 | 32 | 15 |

Of the joint answers, 690 got closer and 184 moved farther away.
Forty moved outside 100 m and three moved beyond 1 km. The 95th percentile
among answers fell from 191.71 to 141.60 m. This panel is region-capped,
not population-weighted. For local timing run `python bench/unlocated.py`
then `bash bench/profile-variants.sh b42f78a unlocated`. This uses 500
unlocated registry inputs at stride 181 and cannot measure accuracy.

### Single-letter civic extensions

Run `python bench/suffixes.py` with BE_DATA and a private .cache directory.
Within each region, retain current single-letter numbers having one
unambiguous location, sample one per street by MD5 of number and postcode,
then split by the first hex digit of the seeded regional street ID.
Digits 0 through 3 designate confirmation. Limit each region to 2,000
streets per split. These panels are disjoint from each other within this
experiment. They use the indexed register, not independent survey data.

Run `node bench/control.mjs 45ea6ed` and
`node bench/run.mjs .cache/letter-dev.json --mask --paired`.
Mask the requested number and all co-located points at index precision.
The references breakdown describes the returned point relative to the
requested number. Run the same command with letter-check.json only after
freezing. Digests of the UTF-8 JSON files follow.

* Development 5,730 SHA-256 4296c2440ef5d5d3887523df7de826ff7428d2fa125aa982fd8695b0b0a61e99
* Confirmation 4,582 SHA-256 4f7fdcbb53be20f1f8bb4e5bbf51e650078bdbcd087bf01ebf355dd4b3951c9d

At 899c647 both versions answered 4,577 of 4,582 confirmation inputs.
The median among answers fell from 106.29 to 17.02 m and p95 from 750.24
to 90.38 m. The threshold counts use all inputs.

| Region | Inputs | Within 100 m before | After | Over 1 km before | After |
|---|---:|---:|---:|---:|---:|
| Brussels | 582 | 342 | 578 | 6 | 0 |
| Flanders | 2,000 | 878 | 1,899 | 77 | 1 |
| Wallonia | 2,000 | 977 | 1,910 | 49 | 1 |
| Total | 4,582 | 2,197 | 4,387 | 132 | 2 |

Among paired answers, 4,076 moved closer and 269 farther. Of 27 that
moved outside 100 m, 19 used the principal number and eight used another
integer. Both errors above 1 km used another integer. No new answer
crossed above 1 km. Do not extrapolate these results to addresses
actually missing from the registry or to other number formats.

For local timing, generate unlocated.json with bench/unlocated.py and
run `bash bench/profile-variants.sh 45ea6ed letter`. This selects the
first 500 eligible queries at stride 69 after filtering to missing
single-letter positions with usable address strings.

For three additional timing rounds use the third argument `repeat`.
Discard the cold request and five singles from each run. Across 60 batches
per version, local p95 was 385 ms before and 356 ms after. The first
20-batch test showed the opposite direction (256 and 397 ms). Treat timing
differences as inconclusive. Mean reads stayed at two per single request.

### Empty postal sections

Rebuild from the three regional files with both optional municipal
supplements. Run `python bench/unlocated.py`, `python bench/no_points.py`,
`node bench/control.mjs 0798b8a` and `node bench/unlocated.mjs --paired`.
The control uses the same index and ignores the additional pair keys.
Compare normal matching with `node bench/run.mjs .cache/dev.json --paired`.

The municipal CSV counts distinct current civic sites excluding box
numbers. A group is region, municipality, street ID and postcode. Empty
means it has no point block. Remaining counts exclude municipal road
estimates and precede the pair fallback. In this build 804 groups across
176 municipalities contain 4,547 such sites. Eight have municipal road
evidence. Of the other 4,539 sites, 203 have points elsewhere on the
same official street. None of these counts measures positional accuracy.

For a separate exploratory estimate, hide the target postal section and
compare a known integer point with the midpoint of a unique pair of
adjacent same-parity numbers on another section of that street. Use
local equirectangular distances. Before the span check, 144 of 152
eligible estimates were within 100 m, one beyond 1 km. With a nonzero
span at most 200 m, 140 of 141 were within 100 m, none beyond 1 km,
median 7.48 m. This is a conditional diagnostic on 107 postal sections,
not an independent test. It does not replay parsing or address ambiguity.
The actual four unlocated targets have no verified coordinates.

For the cross-postcode workload, set PROFILE to the generated
`.cache/cross-postal.json` (203 inputs), SINGLES=100 and BATCHES=8 with
`node bench/local.mjs be 0`. Use BATCHES=1 for the delayed 100 ms test.

At 3f6d4a1, among 96,372 sites without registry coordinates, unanswered
inputs fell from 4,550 to 4,535. Parsing recovered 11 street responses
and the registered pairs provided four interpolations. No previously
answered input lost its answer or changed coordinates, level or group.
Distances did not change on the separate 6,871 development inputs.
The national index grew by 264 bytes to 127,638,048 bytes.

### Empty-group read avoidance

Rebuild the index with both municipal supplements. Use the empty postal
section commands above with control a0ccd09. The 3f849bb audit found
804 groups without point blocks and 804 corresponding hints, with no
mismatches across aliases or postal targets. The paired runs showed no
change in distances on 6,871 development inputs or in answer availability,
position, level or group on 96,372 unlocated sites. The new build adds
6,671 bytes. Old indexes still follow the old read path.

The private development-labels.csv produced by bench/no_points.py counts
site groups by selected French street-name prefixes. It identifies possible
leads for further source research. The labels do not establish administrative
status, building type or occupancy.

On the same 203-input cross-postcode workload above, run each version with
its own matching index. On 100 warm local singles, mean reads fell from
2.79 to 1.01 and mean bytes from 48,674 to 18,499. With zero added delay,
p50/p95/p99 went from 22/36/82 to 10/22/27 ms. With 100 ms per storage
read the updated version measured 116/125/167 ms. These numbers apply
only to the selected missing-position workload.

On eight batches, p95 rose from 143 to 395 ms. With SINGLES=5 and
BATCHES=8, repeat four rounds alternating which version runs first.
Across 32 batches per version, median latency fell from 162 to 100 ms
and p95 was 263 versus 262 ms. The first p95 regression did not recur.
