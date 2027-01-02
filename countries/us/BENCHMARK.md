# US evaluation

See the [independent residential evaluation](RESIDENTIAL.md) for single-family results, source limitations and separate diagnostic panels.

All scores are first-result scores. An area-only response counts toward coverage. Count a primary address point or a parity-compatible interpolated number as a house number. Count place accuracy only for reference points in one Census place. A miss counts as incorrect in that denominator. Resolve both points with the same polygon vintage. Places include CDPs and are not equivalent to incorporated municipalities. Distances use the shared Worker distance function. Divide the number within 100 m by the full sample size, including misses. Use coordinate answers for the lower median and the fraction over 1 km. Keep the sample size and the number answered alongside conditional distances.

## Independent reference

Use the [EPA Facility Registry Service state files](https://www.epa.gov/frs/epa-state-combined-csv-download-files). Inspect COLLECT_DESC and REF_POINT_DESC for each reference. Keep GPS or classical surveying at a facility center or entrance. Exclude records attributed to geocoding or a commercial vendor. For states with no eligible facility points, join the program coordinates to the site records and accept only unambiguous survey observations. These facilities can be far from road access points. Results describe this sample of facilities. Residential performance is unknown.

On 2026-12-29 JST the facility projection yielded 44,195 records and the program supplement yielded 19. Reserve IDs whose SHA-256 integer is divisible by five. Sample without replacement by state population with exhausted states removed. This approximates population weights where facility supply permits. Separately draw equal counts of numbered, route and other forms. These panels may overlap and must never be pooled.

Run from this directory after preparing the indexes. Use the Python environment in README.md in both shells. Start the server in one shell and use the other for scoring. Keep inputs, row-level answers and intermediate files outside Git.

```sh
node bench/local.mjs us 0
```

```sh
python bench/truth.py
python bench/supplement.py
python bench/sample.py facilities dev
for panel in population balanced; do
  input=.cache/facilities-dev-$panel.json
  node_modules/.bin/tsx bench/score.ts "$input" ".cache/dev-$panel"
  python bench/census.py "$input" ".cache/census-dev-$panel"
done
```

The Census comparison uses Public_AR_Current and a single address batch per panel, below the [10,000 row limit](https://geocoding.geo.census.gov/geocoder/Geocoding_Services_API.html). Count Match records as number matches. Exclude ties. This comparison shares TIGER inputs with the index. Each .summary file contains overall, state and pattern aggregates. Use check in place of dev only after fixing the inputs and method.

## Source variants and regional omission

```sh
python bench/variants.py VT DC
python bench/sample.py variants dev VT
HOLDOUT=VT bash scripts/index.sh VT
PORT=8802 HOLDOUT=VT node bench/local.mjs us 0
```

In the other shell, score each variants-dev panel on the normal and withheld ports as above. Set PORT on the scoring command as well. Omission removes all Vermont address points while retaining available road sides. These diagnostic tests reuse source locations and cannot establish independent accuracy.

2026-12-29 JST, Vermont pilot with only Chittenden County roads. The state draw samples within Vermont. The balanced draw changes suffix abbreviations, adds a unit or omits the ZIP or city.

|Panel|Points available|Answers / total|Numbers|Place|Median m|Within 100 m|Over 1 km|
|---|---|---:|---:|---:|---:|---:|---:|
|Balanced|Yes|500/500|500|153/153|0|500|0|
|Balanced|No|434/500|63|65/153|3689|49|347|
|State|Yes|500/500|499|160/160|0|498|1|
|State|No|425/500|57|69/160|3686|45|339|

## Local performance

```sh
PROFILE=.cache/facilities-dev-population.json node bench/local.mjs us 100
node bench/local.mjs jp 100
```

Each storage request incurs 100 ms in the local binding. Measure an initial lookup, twenty subsequent requests and a 25-row batch. Inspector samples measure used JS heap after responses. They exclude peak allocations and other memory. The Japan probe uses only the repository fixture and checks a town lookup. It cannot establish a comparable national baseline. No production latency, CPU, throughput or memory guarantee follows from these local probes.

## National build coverage

On 2026-12-29 JST, the upstream listing had 3,227 county-equivalent archives. The publisher returned a rejection page for Blaine County, Montana (30005). The build retained the national point layer there. The remaining 3,226 archives yielded 37,186,503 numeric road sides. The region audit covered the fifty states, DC, Puerto Rico, the US Virgin Islands, Guam and the Northern Mariana Islands. Seven numeric sides were available for the Northern Mariana Islands. Presence of a region does not imply complete street coverage.

The incremental run used 49 supplemental regional road indexes. The total size from the 107 index receipts and local manifests was 6,788,939,658 bytes. A clean sequential rebuild combines roads with point rows and can have a different size and read profile. To verify the staged build run the following.

```sh
UNAVAILABLE_COUNTIES=30005 python scripts/audit.py
```

The same Vermont development inputs scored again after processing all 14 counties. The omitted-point run removes the supplemental region too. Its withheld manifest contains the entire road layer and no address points.

|Panel|Points available|Answers / total|Numbers|Place|Median m|Within 100 m|Over 1 km|
|---|---|---:|---:|---:|---:|---:|---:|
|Balanced|Yes|500/500|500|153/153|0|500|0|
|Balanced|No|434/500|307|122/153|110|206|106|
|State|Yes|500/500|499|160/160|0|498|1|
|State|No|425/500|292|131/160|119|202|114|

## Independent results on December 29, 2026 JST

The evaluation used code revision 64f9ccb and the 107 index manifests described above. The population panel drew from 47 states or equivalents in the check split. The balanced panel covered 27. Small regional samples cannot estimate performance in all counties. Facility coverage differs from the distribution of US households.

|Split and panel|Answers|House number|Place correct|Median m|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|---:|---:|
|Development, population|496/500|244/500|213/290|732|110/500|225/496|
|Check, population|491/500|246/500|239/306|556|129/500|213/491|
|Development, balanced|492/498|136/498|161/246|2886|84/498|319/492|
|Check, balanced|491/498|141/498|162/253|2460|78/498|310/491|

The population check answered 98.2% of requests. A primary number was supported for 49.2%, including 138 point matches and 108 interpolations. Place accuracy was 78.1% where defined. Of all requests, 25.8% were within 100 m. Of returned coordinates, 43.4% were farther than 1 km. Of those 213 large errors, 175 came from a ZCTA point, 21 from a street, 9 from interpolation, 5 from an address point and 3 from a place. Coverage alone therefore gives little information about suitability for precise positioning.

|Form in population check|House number|Place correct|Median m|Within 100 m|Over 1 km, count|
|---|---:|---:|---:|---:|---:|
|Numbered|234/351|197/233|217|121/351|101|
|Route|12/57|13/23|5210|4/57|45|
|Other|0/92|29/50|3453|4/92|67|

For precision-sensitive use, inspect both levels and ambiguity before accepting a coordinate. Missing local points, routes with multiple names, facility entrances away from roads and incomplete physical addresses all require further evaluation. No claim of nationwide accuracy equivalence follows from this experiment.

[Aggregate scores by state, pattern and coordinate level](bench/results/2026-12-29.csv) give counts and the median in meters. The rows for a single panel group the same observations several ways. Never sum different grouping columns or combine the independent, variant and omission panels.

## Local profiles on December 29, 2026 JST

The following commands ran at 64f9ccb using the national incremental layout. The 100 ms run used the first 20 records of the population development panel after an initial request, then a batch of the first 25. Three fresh starts returned HTTP 200 throughout. CPU figures are process deltas from Linux clock ticks, including workerd overhead. They are unsuitable for billing estimates.

```sh
for port in 8831 8832 8833; do
  PORT=$port PROFILE=.cache/facilities-dev-population.json node bench/local.mjs us 100
done
PORT=8834 SINGLES=500 PROFILE=.cache/facilities-dev-population.json node bench/local.mjs us 0
node bench/local.mjs jp 100
```

|Run|Cold ms|Single median ms|Single p95 ms|Mean reads|Mean bytes|Mean process CPU ms|Batch ms|Batch process CPU ms|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
|1|535|327.5|493|9.15|218307|32.0|2034|660|
|2|397|330.5|553|9.15|218307|48.5|2034|610|
|3|388|335.0|517|9.15|218307|47.5|1889|500|
|500 singles, zero added delay|86|20|41|9.11|240185|20.04|328|330|

The longer run sampled a maximum used JS heap of 78,209,040 bytes. Whole-process resident high-water mark was 297,436 KiB. These measure different scopes. Neither proves compliance with the isolate limit. The Japan fixture read took 644 ms initially and 209.5 ms at the median of 20 subsequent reads. The national Japanese evaluation input and index were unavailable for a matched comparison. This report excludes hosted performance.

The stress panel selected the 25 largest transfers from the 500 development singles, then repeated the profile with 100 ms delay per read. The batch made 276 reads of 9,487,192 bytes in total and took 2,546 ms, including 820 ms of workerd process CPU. The maximum sampled JS heap across that run was 41,644,512 bytes. The single-request profile and the batch share a warm process. Repeat measurements in the actual delivery environment before setting service limits.

## Diagnostic check panels

Use the following commands to draw variants in a separate workspace or save the national panels before selecting Vermont. Use the same scoring command and port setup described above, with variants-check in place of facilities-dev. Do not submit source variants to external services.

```sh
python bench/variants.py $(ls .cache/points | cut -d= -f2)
python bench/sample.py variants check
# Score both national panels before resampling.
python bench/sample.py variants check VT
```

The national variant sample starts with 2,000 records per available NAD region, including the Virgin Islands where place scoring is unavailable. The population draw uses only regions with weights. Within Vermont the held-out population panel uses all remaining eligible IDs. Counts below refer to the December 29 check split. Omission changes only the search index.

|Panel|Answers|Numbers|Place|Median m|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|---:|---:|
|Variants, population|500/500|497/500|352/354|0|490/500|3/500|
|Variants, balanced|500/500|498/500|355/360|0|482/500|7/500|
|Vermont, population|412/412|412/412|134/134|0|412/412|0/412|
|Vermont, balanced|368/368|368/368|120/120|0|368/368|0/368|
|Vermont omitted, population|366/412|261/412|111/134|103|180/412|88/366|
|Vermont omitted, balanced|332/368|242/368|100/120|97|170/368|74/332|

The gap between the independent and source-variant panels is substantial. Source variants primarily test recognition of known records. Omission tests interpolation in a single state. Neither diagnostic substitutes for independent facility measurements.

## Second evaluation protocol

The earlier table used all Census Match records as a proxy for house numbers. The updated adapter counts an initial numeric token and excludes a matched street pair separated by AND or an ampersand. This is still a proxy. Retain the full Match count as a conservative upper bound. Exclude ties in both versions.

Keep the original pilot and national sample files for exclusion. Generate the old panels with the historical commands before preparing new panels. Use a clean cache with the same source revisions. The new population replication excludes both smaller panels. Population and balanced samples of the same size class may overlap. Never sum the panels.

```sh
python bench/sample.py independent dev VT CA DC PR
for split in dev check; do python bench/sample.py facilities "$split"; done
python bench/reserve.py
for split in check dev; do python bench/sample.py fresh "$split"; done
for split in check dev; do python bench/replicate.py "$split"; done
# After freezing code and data, run against a local Worker.
for name in fresh-check-population fresh-check-balanced replicate-check; do
  node_modules/.bin/tsx bench/score.ts ".cache/$name.json" ".cache/new-$name"
  python bench/census.py ".cache/$name.json" ".cache/ref-$name"
  python bench/paired.py ".cache/new-$name" ".cache/ref-$name"
done
```

The paired diagnostic uses 2,000 row bootstrap resamples with seed 20261229. Differences are percentage points except for the median in meters. Percentile intervals describe row sampling only. They do not account for state clustering, source quality, multiple comparisons or the representativeness of the facility sample. Common-answer rows are a separate conditional comparison.

### Frozen second evaluation, 2026-12-29 JST

Compare 30657cf with ec83aca using the same reserved IDs. The latter used all 3,226 available decimal county projections, the postal vocabulary and an additional 441,276 prefixed sides from 375 county equivalents. These comprise HI, IN, NJ, NY, RI, WA, WI, PR and Cook County in IL. A full clean rebuild will also project prefixed ranges in other states. To replicate the staged build with an existing decimal snapshot, run the following before starting workerd.

```sh
python scripts/grid.py $(find .cache/roads -name '*.parquet' -printf '%f\n' | cut -c1-5 | grep -E '^(15|18|34|36|44|53|55|72)|^17031$')
bash scripts/grid.sh
bash scripts/lexicon.sh
```

|Check panel|Version|Answers|Numbers|Place|Median m|Within 100 m|Over 1 km|
|---|---|---:|---:|---:|---:|---:|---:|
|Replication|Earlier|2970/3000|1315/3000|1395/1836|876|867/3000|1444/2970|
|Replication|Current|1854/3000|1740/3000|1323/1836|68|1139/3000|110/1854|
|Population|Earlier|497/500|240/500|224/301|580|141/500|229/497|
|Population|Current|323/500|303/500|215/301|87|171/500|25/323|
|Balanced|Earlier|494/498|133/498|168/261|2552|79/498|324/494|
|Balanced|Current|219/498|186/498|123/261|107|103/498|27/219|

The current default abstained on 1,116 additional replication rows, previously 878 postal areas, 214 streets and 24 places. This reduced overall place accuracy by 72 correct matches. On the 1,854 shared answers, median error fell from 118 m to 68 m and the count over 1 km fell from 463 to 110. The median for 1,055 returned address points was 46 m. For 685 interpolations it was 122 m. All 14 postal area responses were over 1 km away.

**Geographic limitation.** The original facility holdout had 48 jurisdictions. After exclusions 30 remained in the smaller population panel and 21 in the balanced one. The separate 3,000-row replication covers only 17. NJ, IN, CO and WA account for 1,666 rows. This design cannot establish national rates. State weights do not correct for missing states or industrial sites measured far from access points.

[Aggregates for this evaluation](bench/results/2026-12-29-v2.csv) report state, pattern and returned level separately.

On the 3,000-row development replication the frozen version answered 1,996 with 1,893 numbers and 1,260 correct places among 1,749. The median was 107 m, 961 were within 100 m and 186 exceeded 1 km. The same aggregate groups for the smaller development samples appear in the CSV. The replication development and check panels cover 40 and 17 jurisdictions respectively, so the gap cannot isolate overfitting.

### Additional geographic diagnostic

After observing the state coverage of the facility holdout, we kept the implementation and indexes fixed. We selected a separate EPA sample from program observations for all states. The same measurement and reference-point restrictions apply. Join a program to a unique eligible coordinate and exclude any facility ID or normalized address already present in the full facility pool. Require a five-digit postal code or ZIP+4. Draw up to 3,000 rows with the same population weights. Treat this as a post hoc geographic diagnostic.

```sh
python bench/programs.py
node_modules/.bin/tsx bench/score.ts .cache/program-check.json .cache/progus
python bench/census.py .cache/program-check.json .cache/progcensus
python bench/paired.py .cache/progus .cache/progcensus
```

On 2026-12-29 JST, 20,154 eligible sites remained. The 3,000 sampled sites represented 48 states, DC and Puerto Rico. Connecticut and Oregon had no eligible rows. The Worker answered 2,136, matched 2,030 numbers and placed 1,242 of 1,712 eligible facilities in the correct place. Median error was 119 m, 962 were within 100 m and 323 of 2,136 exceeded 1 km. This additional sample covers more states but has a different program mix. It does not measure residential accuracy.

### Local cost after the second pass

Repeated the local profile command above three times on 2026-12-29 JST after scoring finished. Each run included a cold request, 20 singles and a 25-address batch with a 100 ms delay per read. Cold times were 474, 531 and 499 ms. Single medians were 328.5, 330.5 and 352 ms. Mean transfers were 10.8 reads and 250,554 bytes per single. Batch workerd process CPU was 660, 590 and 630 ms. All 66 responses returned HTTP 200. The maximum sampled JS heap was 44,967,664 bytes. The separate local process high-water mark reached 194,688 KiB. Neither value establishes compliance with an isolate memory limit. No remote load test was run.

### Regional evaluation and catalog layout, December 29, 2026 JST

See [residential results](RESIDENTIAL.md#regional-follow-up-on-2026-12-29-jst) and [paired counts](bench/results/2026-12-29-regional.csv). On the existing facility development panels, the population sample (500) retained 136 within 100 m and the pattern sample (498) went from 116 to 117. The population median fell from 121 to 118 m. Run `bench/score.ts` against facilities-dev-population.json and facilities-dev-balanced.json with local workerd.

Local Linux workerd with 100 ms per read, one cold call, 20 singles and one batch of 25 per version, using `PROFILE=.cache/nozip-dev.json ONCE=1 node bench/local.mjs us 100`. All 66 requests returned HTTP 200. These single runs do not establish production performance or isolate memory use.

|Catalog|Cold ms|Single median ms|Mean reads|Mean bytes|Batch process CPU ms|Peak sampled JS heap bytes|
|---|---:|---:|---:|---:|---:|---:|
|Previous|897|222.5|5.7|208969|450|11264396|
|Separate place check|382|326.5|5.65|167628|550|11304564|
|State CDP list|371|225.5|6.0|187354|480|12863124|

The last two versions returned identical local score files for all 3,975 no-ZIP checks including candidate IDs, coordinates and ordering. The new US catalog was 1,471,086 bytes. Run `python scripts/inputs.py`, `python scripts/prepare.py` and `python scripts/national.py US` on a complete snapshot before switching versions.

### Skipping unused catalog reads

On 2026-12-29 JST, ran `PROFILE=.cache/county-dev.json ONCE=1 node bench/local.mjs us 100` once per revision with the same local SDB files. For a numbered address with state and ZIP, the default query can use regional results directly. Area fallback, mail, state inference and verification without a ZIP still have access to the catalog.

|Version|Cold ms|Single median ms|Mean reads|Mean bytes|Batch reads|Batch bytes|Batch process CPU ms|
|---|---:|---:|---:|---:|---:|---:|---:|
|6e6843c|509|134|5.3|111430|131|2712524|620|
|Skip unused catalog|498|131.5|3.3|59884|81|1427619|480|

All 44 local workerd requests returned HTTP 200. Each run includes one cold call, 20 singles and one batch of 25 addresses. The 100 ms delay applies to each read. Parallel reads explain why removing two reads does not save 200 ms. The timing sample is too small to establish a production speedup or a CPU budget.

Ran `node_modules/.bin/tsx bench/direct.ts compact check county lakes rural program bay apt borough nozip` on the same date. Comparing each `.cache/<panel>-check-compact` with the saved `.cache/<panel>-check-final` using `cmp` found identical outputs across 24,739 inputs, including candidate order, IDs, coordinates, strategies and ambiguity. Some panels use different forms of the same address. This is a regression check on existing data.

### Rural dwelling pilot, 2026-12-29 JST

Kept the normal SDB as the baseline. Built a separate Michigan snapshot using the README command with 213,160 rural dwelling locations grouped on 35,349 road sides in seven counties. Froze the method at d2d0d27 before drawing a fresh sample of 12,000 SEMCOG building IDs excluding previous draws. After filtering, 1,006 previously unused rural single-family buildings with a street number and ZIP remained. The target is the building centroid or an interior point. The index uses ORNL coordinates without address labels. The two publishers may share imagery. The sample covers the same region, so it cannot establish accuracy elsewhere.

Copyright © 2024 SEMCOG. All Rights Reserved. Reproduction or Use Without Permission is Prohibited.

|Panel|Inputs|Answers|Number|Correct place / eligible|Median m before → after|Within 100 m before → after|Over 1 km|Gained / lost within 100 m|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
|Rural development|780|728|724|40/40|70 → 56|467 → 489|6|36 / 14|
|Rural regression|1186|1128|1121|73/73|63 → 53|729 → 770|11|54 / 13|
|Fresh rural|1006|953|950|75/75|67 → 58|612 → 645|9|42 / 9|
|Earlier Michigan houses|2963|2900|2890|1886/1906|30 → 30|2589 → 2594|6|9 / 4|

The fresh sample improved by 3.28 percentage points across all inputs. Of 953 answers, 580 were closer and 213 were farther away. No new errors over 1 km appeared. There were still 53 unanswered inputs. The adjustment happens after ranking, so it cannot resolve a missing road. The other six regression panels produced identical stored candidate files.

With the private inputs in the ignored cache, run the following from this directory. Score medians use the lower middle observation among answers.

```sh
node_modules/.bin/tsx bench/direct.ts final check fresh
RURAL_REGION=MI node_modules/.bin/tsx bench/direct.ts pilot check rural lakes program county bay apt borough nozip fresh
BASE_TAG=final TRIAL_TAG=pilot python bench/regional_report.py check rural lakes fresh
```

For a single-state control with the same road inputs and no dwellings, use `HOLDOUT=trial bash scripts/index.sh MI` in a clean workspace. This keeps MI points and routes the output to the separate test directory. Use `HOLDOUT=MI` for the control reader and `RURAL_REGION=MI` for the pilot reader with `PROFILE=.cache/rural-dev.json ONCE=1 node bench/local.mjs us 100`. Single-state output grew from 43,313,906 to 48,585,311 bytes. In one local workerd run each, 20 warm singles averaged 1.5 reads in both builds, 30,893 → 33,931 bytes and median latency 127 → 143.5 ms. One batch of 25 read 720,491 → 796,709 bytes in 34 reads, with process CPU 490 → 350 ms. All 44 calls returned HTTP 200. These timings are noisy and do not establish production performance.

### Oakland County, Michigan parcel centers (2026-12-30 JST)

Compared the seven-county dwelling pilot to the same statewide SDB build with 559,808 county site records projected from 560,049 rows. The reference is a point derived from a SEMCOG 2024 building polygon, not an entrance. The new panel draws from 16,000 previously unsampled record IDs. We excluded earlier addresses, geometry attributed to Oakland, non-rural blocks, and buildings other than single-unit houses. The resulting 235 addresses include state and ZIP. The building geometry has a separate source, but address labels may share county inputs. We froze the resolver and index recipe at e5ddac0 before scoring this panel. The other panels are regression checks. Do not pool the panels or extrapolate to the state.

Copyright © 2024 SEMCOG. All Rights Reserved. Reproduction or Use Without Permission is Prohibited.

|Panel|N|Answers|House number|Place correct after / eligible|Median m|Within 100 m|Over 1 km|Gained / lost within 100 m|Farther|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|Rural development|780|728 → 734|724 → 731|40/40|56 → 45|489 → 544|6 → 6|56 / 1|16|
|New Oakland rural|235|226 → 233|226 → 233|6/6|49 → 27|149 → 204|3 → 1|70 / 15|63|
|Rural regression|1186|1128 → 1133|1121 → 1127|73/73|53 → 41|770 → 829|11 → 9|67 / 8|45|
|Previous fresh rural|1006|953 → 961|950 → 959|75/75|58 → 46|645 → 697|9 → 9|59 / 7|36|
|Earlier Michigan houses|2963|2900 → 2916|2890 → 2909|1890/1906|30 → 21|2594 → 2671|6 → 6|80 / 3|74|

Medians use the lower middle answer. On the new panel 231 top hits were parcel centers. All 204 hits within 100 m were from this group. Across all 235 inputs the share within 100 m rose from 63.4% to 86.8%. Only six had a scorable place. In the mixed Michigan panel one new error over 1 km offset one recovery. The pilot remains optional.

Build the two snapshots as described in the README. With private samples staged locally, run the following for each split (replace `check oakval rural fresh lakes` with `dev rural lakes` for development).

```sh
export RURAL_REGION=MI
RURAL_ROOT=public/preparcel node_modules/.bin/tsx bench/direct.ts pilot check oakval rural fresh lakes
node_modules/.bin/tsx bench/direct.ts parcels check oakval rural fresh lakes
BASE_TAG=pilot TRIAL_TAG=parcels python bench/regional_report.py check oakval rural fresh lakes
```

For 239 answered rural development inputs beyond 100 m before adding parcels, the selected road geometry passed within 100 m of the building in 114 cases. For nine others, a different segment with the same street name and ZIP ran within 100 m but conflicted with the number range or parity. In 112 cases there was no equally named segment that close in the indexed ranges. Four cases had no resolved side. This diagnostic uses exact source street names and approximate local distances. It cannot establish which driveway is correct. The county's [road layer](https://www.arcgis.com/home/item.html?id=807f4e145e1946af8f7b26af8a5cab31) supported both Oakland conflicts, and parcel centers recovered both without changing ranking.

The other six regression panels (`program county bay apt borough nozip`, 20,590 inputs) had identical recorded candidate lists and scores. The Michigan pilot SDB grew from 48,585,311 to 69,657,225 bytes. With `PROFILE=.cache/rural-dev.json ONCE=1 RURAL_REGION=MI node bench/local.mjs us 100` and the two roots above, 20 warm singles averaged 1.50 → 2.65 reads and 33,931 → 50,013 bytes. Median latency rose from 132 to 149 ms. One batch of 25 used 34 → 62 reads, 796,709 → 1,188,374 bytes and 350 → 940 ms of process CPU. All 44 requests returned HTTP 200. These are local workerd observations with 100 ms delay per read. One batch is insufficient to estimate median CPU or establish compliance with the deployed memory limit.

### Regional validation, 2026-12-30 JST

Methods frozen at b124f0f. Keep these four experiments separate. These are paired first-result measurements on new check samples. The denominator for distance bands is all inputs. Median is the lower middle distance among answers. Place counts are over eligible references and show the trial only.

|Sample|N|Answers|Number|Place|Median m|Within 100 m|Beyond 1 km|Gained / lost within 100 m|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
|Southern houses, roads only|513|468 → 486|463 → 481|395/414|43 → 44|397 → 406|0 → 1|9 / 0|
|Eastern multi-family, roads only|583|499 → 505|493 → 501|441/519|32 → 32|458 → 466|1 → 1|8 / 0|
|Rural Michigan, ordinary → existing parcel and dwelling pilot|509|490 → 493|489 → 492|28/28|67 → 51|317 → 359|6 → 6|52 / 10|
|Puerto Rico facilities, area fallback enabled|52|51 → 51|0 → 0|14/28|3,085 → 2,297|0 → 0|48 → 39|0 / 0|

- Southern and eastern samples use [USA Structures](https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24) imagery polygons, restricted to ORNL with an image ID and a valid footprint in its reported county. Derived interior points and occupancy subsets, Oak Ridge National Laboratory and FEMA Geospatial Response Office, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Sampling used at most 75 per split per county from the first 1,200 qualifying features by object ID. Labels can originate in NAD. Both readers mask point keys and exclude the mixed vocabulary. The second adds a Census-only vocabulary. This isolates the road experiment, not a gain over the default service. The default service returned 458/513 and 511/583 within 100 m respectively, a separate consistency check subject to label overlap. In Queens, 69/75 development inputs went unanswered. Missing grid prefixes cannot be reliably inferred from the remaining number.
- Michigan uses previously unsampled SEMCOG building polygons for single-unit houses in rural census blocks. Geometry attributed to Oakland was excluded. The pilot uses the earlier ORNL and Oakland sources. Shared address labels remain possible. The pilot moved 121 answers farther from their references. This is a new validation of the existing pilot.
- Puerto Rico uses EPA FRS facilities located by GPS or imagery, with site, building or entrance reference types. These are not homes. Strict mode answered zero. In the coarse experiment the HPMS estimate replaced the area result 15 times. All 15 were closer, but the median was still 641 m and six exceeded 1 km. The trial remains off by default.

Copyright © 2024 SEMCOG. All Rights Reserved. Reproduction or Use Without Permission is Prohibited.

For authorized local copies in the ignored cache, build the trial indexes as described in the README and run:

```sh
score() { node_modules/.bin/tsx bench/direct.ts "$@"; }
ROADS_ONLY=1 score none11 check reg11south reg11east
ROADS_ONLY=1 ROAD_LEXICON=1 score roads11 check reg11south reg11east
score orig11 check reg11mi reg11pr
RURAL_REGION=MI score pilot11 check reg11mi
ALLOW_AREA=1 score area11 check reg11pr
ALLOW_AREA=1 RURAL_REGION=PR RURAL_ROOT=public/withheld score km11 check reg11pr
BASE_TAG=none11 TRIAL_TAG=roads11 python bench/regional_report.py check reg11south reg11east
BASE_TAG=orig11 TRIAL_TAG=pilot11 python bench/regional_report.py check reg11mi
BASE_TAG=area11 TRIAL_TAG=km11 python bench/regional_report.py check reg11pr
```

## Residential confirmation on December 30, 2026 JST

The change from a2ad64f to 052d449 reuses existing SDB keys and boundaries.
Without a ZIP, an exact city or postal name, house number and street stem
can resolve a missing street type when exactly one address point survives.
For a generic unincorporated locality, test the road sides against boundaries
before requiring a single compatible result. Neither change applies when
a ZIP was supplied. No new source went into the resolver.

|Check panel without ZIP|Inputs|Answered before → after|Within 100 m before → after|Over 1 km before → after|
|---|---:|---:|---:|---:|
|Miami-Dade, single-family|1,500|1,342 → 1,399|1,312 → 1,367|1 → 1|
|San Francisco, one to four units|1,500|1,484 → 1,484|1,481 → 1,481|0 → 0|
|Multi-state imagery diagnostic|1,728|1,592 → 1,628|1,562 → 1,598|1 → 1|

All 57 new Miami-Dade answers came from the boundary check. Two were
over 100 m away. The 36 new multi-state answers used the omitted type.
No existing first answer moved farther on these three panels. On development
data the gains within 100 m were 65/1,500 in Miami-Dade and 34/1,738 in
the multi-state sample. The San Francisco counts were unchanged.

The [Miami-Dade source](https://www.arcgis.com/home/item.html?id=7abe7f01391b4113b05030414669fef5)
uses LiDAR building polygons. Additional pages at offsets 5,000, 15,000,
35,000, 45,000 and 65,000 supplied 1,000 records each. Exclude prior
addresses, duplicate folios and repeated locations, then take a deterministic
split capped at 1,500 per half. DataSF uses 750 single-unit and 750
two-to-four-unit records per half with unique links to building geometry.
See [residential sources](RESIDENTIAL.md) for the underlying methods.

[USA Structures](https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24)
provided ORNL imagery footprints for the diagnostic. Derived interior
points and residential subsets, Oak Ridge National Laboratory and FEMA
Geospatial Response Office, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The frame included the largest county and a smaller county where available.
Require an imagery ID, building ID, a single-family classification, a valid
polygon in the county, city and ZIP. Use at most 40 per county per split.
The check sample spans 50 county equivalents in 30 states. Labels may
overlap NAD. It cannot establish independent nationwide accuracy. Removing
the point keys and using only the road vocabulary left 594 of 1,728 within
100 m without ZIP. No conclusions about the whole country follow from
these three regional comparisons.

With private, authorized panels in the ignored cache and the same index
snapshot on both revisions, run the following from countries/us. Panel
files contain public reference addresses and must stay out of Git.

```sh
node_modules/.bin/tsx bench/direct.ts base16 check n16sf n16usnz n16flnz
# Switch to 052d449 while keeping the same input files and indexes.
node_modules/.bin/tsx bench/direct.ts frozen16 check n16sf n16usnz n16flnz
ROADS_ONLY=1 ROAD_LEXICON=1 node_modules/.bin/tsx bench/direct.ts masked16 check n16usnz
```

### Why removing the ZIP matters on roads

On the 1,738 multi-state development cases with the point keys disabled
and the Census-only vocabulary, 1,225 first answers were within 100 m
with ZIP and 620 without. Of the 605 that became unanswered, 367 reference
points fell outside a Census place, 182 were inside one whose normalized
name differed from the supplied city, and 56 had matching names. These
are observations at the reference point. They do not establish which
road segment the engine would pick without a locality check. Resolve
the same two panels with the frozen reader and inspect the reference
point using the same Census boundaries as the resolver.

```sh
ROADS_ONLY=1 ROAD_LEXICON=1 node_modules/.bin/tsx bench/direct.ts roadsDev16 dev n16us n16usnz
```

### Local cost on December 30, 2026 JST

Using the same index files, a simulated 100 ms per read, 20 warm singles
and one 25-input batch per row, the following are local workerd results.
Each profile contains 25 ZIP-free development addresses selected by a
seeded hash of the reference identifier. The changed groups contain only
newly answered cases. The batch timings are single observations. Neither
the local CPU counters nor the inspector samples establish platform limits.

|Profile|Warm median ms old → new|Mean reads old → new|Mean bytes new|Batch wall ms old → new|
|---|---:|---:|---:|---:|
|Multi-state|390 → 390.5|7.7 → 7.7|203,854|3,397 → 3,046|
|Miami-Dade|300.5 → 293|6.2 → 6.4|228,653|2,510 → 3,083|
|Multi-state changed|191.5 → 236|4 → 5|97,677|1,162 → 1,769|
|Miami-Dade changed|162.5 → 371|5.8 → 8.15|349,342|1,250 → 2,822|

Run each profile at a2ad64f and 052d449 with the same local fixture.
The first address is also used for the cold call before the 20 warm calls.

```sh
PROFILE=.cache/n16usnzrandom.json ONCE=1 node bench/local.mjs us 100
PROFILE=.cache/n16flnzrandom.json ONCE=1 node bench/local.mjs us 100
PROFILE=.cache/n16usnzchanged.json ONCE=1 node bench/local.mjs us 100
PROFILE=.cache/n16flnzchanged.json ONCE=1 node bench/local.mjs us 100
```

### Optional road bands, December 30, 2026 JST

The Florida companion built from all 67 counties with `bash scripts/bands.sh FL`
took 93.1 s for the regional projection, dbt and SDB build and added
100,231,784 bytes according to SDB. It retains the full street index for
ZIP and continuity queries. With the same Florida development homes, both
the ZIP and no-ZIP panels (1,500 inputs each) produced identical direct
benchmark records including error, evidence ID, order and ambiguity.

```sh
node_modules/.bin/tsx bench/direct.ts base18 dev n16flnz n16fl
BAND_REGION=FL node_modules/.bin/tsx bench/direct.ts band18 dev n16flnz n16fl
for p in n16flnz n16fl; do cmp ".cache/$p-dev-base18" ".cache/$p-dev-band18"; done
```

For local workerd, set REGIONS to the original region list and repeat
with BFL appended. Run three paired trials with alternating order using
`PROFILE=.cache/n16flnzrandom.json SINGLES=1 ONCE=1 node bench/local.mjs us 100`.
After two single requests the same batch of 25 ZIP-free addresses had
median process CPU 1,520 → 1,320 ms, median wall 3,019 → 2,984 ms and
median read count 162 → 124. All six batch bodies matched byte for byte.
This small local sample does not measure production throughput or billed CPU.

### Postal-locality development trial, December 30, 2026 JST

With the same 1,738 ZIP-free development queries and state-wide exclusion
of each sampled house number from the postal evidence, the supplementary
catalog added 7 answers, 4 within 100 m, to 1,634 answers and 1,607 within
100 m. The single answer beyond 1 km remained. The trial left existing
answers unchanged.

With the ordinary point keys removed and the road vocabulary substituted,
within 100 m rose from 620 to 1,026 and beyond 1 km rose from 2 to 5. This
comparison still depends on postal aggregates from NAD. It does not predict
performance in jurisdictions with no address data. The three new large
errors are a reason to keep this experiment disabled by default.

```sh
POSTAL_EXCLUSIONS=1 bash scripts/postal.sh
CATALOG=public/withheld/postal node_modules/.bin/tsx bench/direct.ts fullPostal18 dev n16usnz
CATALOG=public/withheld/postal ROADS_ONLY=1 ROAD_LEXICON=1 node_modules/.bin/tsx bench/direct.ts roadPostal18 dev n16usnz
```

### Request reuse and optional road locality, December 30, 2026 JST

Using static-db-builder 0.19.0 and local workerd, compare c8c8bb1 plus the
regular BFL companion with the same inputs, request-local US catalog reuse
and BFL rebuilt using `BAND_AREAS=1 bash scripts/bands.sh FL`. Use the
same REGIONS (including BFL) and PROFILE with `SINGLES=1 ONCE=1 node
bench/local.mjs us 100`. Each process runs the first single twice then
a batch of 25 ZIP-free development inputs. Three alternating runs per
variant. Medians for the batch with 100 ms of simulated latency per read:

| Panel | Version | Reads | Bytes | Elapsed ms | Process CPU ms |
|---|---|---:|---:|---:|---:|
| Florida | Original | 124 | 5,085,917 | 2,736 | 1,360 |
| Florida | Reuse and hints | 63 | 1,308,474 | 1,969 | 1,460 |
| Mixed states | Original | 165 | 4,152,043 | 2,336 | 1,380 |
| Mixed states | Reuse and FL hints | 159 | 3,825,199 | 2,247 | 1,360 |

Response digests matched within each panel. CPU varied substantially and
increased on the Florida median. These are local process observations
during background input transfers. They do not establish production CPU,
latency, peak memory or a nationwide speedup.

The FL companion grew from 100,231,784 to 106,339,389 bytes. Of 1,790,176
eligible sides, 1,537,828 had a locality hint. With `BAND_REGION=FL
node_modules/.bin/tsx bench/direct.ts area19 dev n16flnz n16fl`, both
sets of 1,500 inputs had byte-identical candidate output compared with
the original companion. The paired inputs represent 1,500 homes.

A second Florida run on December 30 used the same published reader and
inputs. Rotate four configurations across eight rounds (32 fresh processes).
Do not pool these observations with the shorter run above.

| Catalog reuse | Locality hints | Reads | Bytes | Elapsed ms | Process CPU ms |
|---|---|---:|---:|---:|---:|
| Off | Off | 124 | 5,085,917 | 2,947.5 | 1,420 |
| On | Off | 91 | 4,080,726 | 2,631.5 | 975 |
| Off | On | 96 | 2,313,665 | 1,596.5 | 1,070 |
| On | On | 63 | 1,308,474 | 1,460.5 | 830 |

All response digests agreed. Both options together reduced CPU relative
to the baseline in seven of eight rounds. Their observed CPU ranged from
540 to 1,130 ms. Treat these small, local results as directional only.

### Michigan parcel centers without dwelling hints, December 30, 2026 JST

Copyright © 2024 SEMCOG. All Rights Reserved. Reproduction or Use Without Permission is Prohibited.

Use `bash scripts/parcels.sh` and the two local runs in the README for
both splits. The receipt for 559,808 Oakland County parcel centers has
SHA-256 `949a1275d43ce278472c2635edff9cc79029631dd6d317b0d168d94f862cc78a`
for the projected Parquet file. There are 408,978 distinct coordinates.
The complete Michigan SDB grew from 43,313,906 to 64,385,806 bytes. With
cached source pages, projection and both builds took 88.756 seconds.

The reference uses [SEMCOG Buildings 2024](https://www.arcgis.com/home/item.html?id=c9bd1139cb15497084c328315a2c0c84).
Draw 6,000 object IDs from 1 through 1,742,760 with Python Random seed
2026123020. Keep one-unit, single-family polygons with imagery sources
NEARMAP, SANBORN or SEMCOG, a valid street address and five-digit ZIP.
Use the centroid or an interior point for a polygon whose centroid falls
outside. Remove prior and duplicate keys, check county containment and
split by request page (12 development, 18 confirmation). Omit the city.
The geometry is separate from the county parcel centers. Address labels
may have common upstream records. A parcel center can be far from a home.

| Area and split | Inputs | Within 100 m before | After | Median before | After | Over 1 km before | After |
|---|---:|---:|---:|---:|---:|---:|---:|
| Oakland development | 530 | 464 | 514 | 31 m | 6 m | 0 | 0 |
| Oakland confirmation | 731 | 641 | 714 | 32 m | 6 m | 2 | 0 |
| Other six counties, confirmation | 2,202 | 1,958 | 1,958 | 32 m | 32 m | 7 | 7 |
| Seven counties, confirmation | 2,933 | 2,599 | 2,672 | 32 m | 23 m | 9 | 7 |

On Oakland confirmation inputs, 79 moved within 100 m and six moved out.
Distance increased for 72 records. Across the other six counties, candidate
outputs agreed on all 3,605 inputs including development. These trials
leave the default regional build unchanged.

For the first 25 Oakland development inputs, compare both roots with
`RURAL_REGION=MI SINGLES=1 PROFILE=... ONCE=1 node bench/local.mjs us 100`.
Alternate the order over four pairs with static-db-builder 0.19.0. Each
process runs a single input twice before the batch. Median batch reads
rose from 33 to 54 and bytes from 608,260 to 890,468. Elapsed time went
from 1,002 to 889.5 ms, while local workerd process CPU went from 405 to
605 ms. All 24 parcel hits in each enriched batch reported a house number,
parcel coordinates and the county provider. These small local trials
with 100 ms per read do not estimate production latency or billing.

### Lettered county roads, December 30, 2026 JST

[USA Structures](https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24),
ORNL and FEMA Geospatial Response Office, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Derived interior points from imagery polygons for single-family homes.
The address labels may share upstream data with NAD. These are diagnostic
panels, geographically concentrated and unweighted.

From 80 previously unsampled county queries with zero assigned NAD points,
eight returned at least 50 eligible, unique homes after exclusions. Each
query takes at most 800 records in object ID order. Reject outbuildings,
missing imagery, invalid ZIPs and points outside their reported county.
Deduplicate against earlier labels and coordinates. Split randomly within
county at up to 150 per half. These are not independent county holdouts.
The development panel contained 57 unanswered cases with alphabetic
county road designations. Expand CR and CO RD in either direction for a
complete alphabetic designation with ZIP evidence. Retain literal priority.

Compare 3370119 with this rule using
`node_modules/.bin/tsx bench/direct.ts VERSION dev gap20` and the same
command with `check`. The initial check aggregates were visible before
the change. After freezing the rule, draw another 200 unused homes per
county where available in the six largest remaining samples (FL and WI).
Use `node_modules/.bin/tsx bench/direct.ts VERSION check blind20` on both
versions with the same regional SDB files.

| Panel | Inputs | Answers | Within 100 m | Over 1 km | Median |
|---|---:|---:|---:|---:|---:|
| Development | 1,042 | 922 → 976 | 667 → 696 | 8 → 8 | 50 → 52 m |
| Initial check | 1,042 | 897 → 955 | 653 → 678 | 11 → 11 | 48 → 49 m |
| Additional check | 1,200 | 1,023 → 1,098 | 736 → 775 | 15 → 12 | 56 → 57 m |

Three previous first choices changed in the additional panel, all closer.
No previous answer became more distant on these samples. The median is
over answered inputs, so it can rise as coverage increases. All gains in
the additional panel were in Wisconsin. The other 800 inputs were in
Florida. None of the panels represents nationwide performance.

### Three-county residential check, 2026-12-31

Each county contributed 100 development rows and 300 separate check rows.
The reference is an interior location from an ORNL single-family footprint
in [USA Structures](https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24)
(ORNL and FEMA Geospatial Response Office, CC BY 4.0). The geometry is
independent of address interpolation. Address labels may share sources
with the index and can omit grid prefixes. These counties were selected
for high miss counts and do not estimate nationwide accuracy.

| County | Answers | House numbers | Within 100 m | Over 1 km | Median m |
| --- | ---: | ---: | ---: | ---: | ---: |
| Queens, NY | 99 → 148 | 95 → 95 | 81 → 130 | 2 → 2 | 23 → 22 |
| Suwannee, FL | 200 → 200 | 199 → 199 | 87 → 87 | 4 → 4 | 116 → 116 |
| Hardin, OH | 234 → 300 | 234 → 300 | 212 → 270 | 0 → 0 | 28 → 33 |
| Total | 533 → 648 | 528 → 594 | 380 → 487 | 6 → 6 | 44 → 38 |

Compare commit `61f2bec` with the expanded route names and optional GX
suffix keys. Run `node --import tsx bench/direct.ts base52 check trio52`
before changes and repeat with tag `grid52` after rebuilding GX as in
the README. Run `BASE_TAG=base52 TRIAL_TAG=grid52 python bench/regional_report.py check trio52`.
The fixed residential input is private. Counts use the first result.
Medians use answered rows only. No previous result moved farther away.
All 49 additional Queens matches are street-level candidates.

### Separate parcel check in Suwannee, 2026-12-31

After the three-county check, freeze another 100 development and 300
check rows using the same footprint criteria. No rows overlap the earlier
panels. Project 17,873 sites from 32,336 PTO records using
`python scripts/florida.py 12121` and run
`FL_CITY_HINTS=1 HOLDOUT=parcel FL_PARCELS=12121 bash scripts/index.sh FL`.
Score with `RURAL_REGION=FL RURAL_ROOT=public/withheld node --import tsx bench/direct.ts parcel52 check par52`
against both the default Florida index and the earlier road control
under `public/withheld/baseline`. Both controls gave the same counts.

Among 300 check rows, answers rose from 194 to 288, house numbers from
193 to 288 and results within 100 m from 83 to 210. Median error fell
from 125 to 41 m and errors over 1 km fell from four to zero. There
were 137 gains and ten losses at 100 m. Thirty prior answers moved
farther away. A parcel interior can be far from a building. Keep this
trial separate from the earlier three-county comparison.

### Florida direct parcel expansion, 2026-12-31

Use 210 previously unused single-family footprints in each of six counties
with zero NAD points in the coverage snapshot. Select the three most
populous counties in each of two population bands (10,000–49,999 and
50,000 or more) with direct 2026Ppar archives under 32 MiB. Of 500 recent
records per county from USA Structures View (ORNL and FEMA Geospatial
Response Office, CC BY 4.0), filter as in the earlier residential check,
remove duplicate and previously used buildings, and order by a salted
building ID hash. The smallest pool had 210 eligible rows. Reserve the
first 210 in each pool for checks and up to 100 remaining for development
(500 total). This measures the selected samples, with equal county
weights. It is not a statewide estimate. Shared address sources are
possible even with independent footprint geometry.

The trial adds 351,271 projected sites from 469,450 parcel records. The
same resolver reads the earlier Florida control and the new SDB, with
active parcel city hints. The published build instructions cover both
indexes. For a fixed private panel, run the following from this directory.

```sh
RURAL_REGION=FL RURAL_ROOT=public/withheld/baseline node --import tsx bench/direct.ts control53 check pto53
RURAL_REGION=FL RURAL_ROOT=public/withheld node --import tsx bench/direct.ts parcel53 check pto53
BASE_TAG=control53 TRIAL_TAG=parcel53 python bench/regional_report.py check pto53
```

| County | Answers | Within 100 m | Median error (m) | Over 1 km |
| --- | ---: | ---: | ---: | ---: |
| Bay | 202 → 208 | 156 → 203 | 51 → 9 | 2 → 0 |
| Gadsden | 192 → 205 | 140 → 189 | 57 → 12 | 1 → 0 |
| Leon | 203 → 210 | 151 → 202 | 49 → 12 | 0 → 0 |
| Levy | 200 → 206 | 129 → 191 | 71 → 22 | 3 → 1 |
| Okeechobee | 194 → 209 | 115 → 183 | 67 → 18 | 15 → 1 |
| Santa Rosa | 203 → 210 | 163 → 210 | 43 → 8 | 0 → 0 |
| Total | 1,194 → 1,248 | 854 → 1,178 | 55 → 12 | 21 → 2 |

House-number matches rose from 1,183 to 1,247 out of 1,260 inputs.
Correct Census places rose from 717 to 734 of 746 applicable inputs.
Medians use answered inputs. Of the original answers, 118 moved farther
away. At 100 m there were 333 gains and nine losses. The remaining
82 misses at this threshold include 55 parcel locations, 15 other
locations and 12 unanswered inputs. A parcel interior does not identify
a building entrance.

### Florida county coverage check, 2026-12-31

Query up to 120 ORNL single-family records per Florida county in ascending
object ID order from USA Structures View (ORNL and FEMA Geospatial
Response Office, CC BY 4.0). Use the footprint criteria above. Exclude
previous panels and duplicate address, building and location keys.
Order by salted building ID hash and take up to 25 check inputs and five
development inputs per county. The source returned no eligible records
in Martin. This produced 1,592 checks across 66 counties and 295 separate
development inputs. Small samples and the ordering within counties limit
generalization. This is not a population-weighted estimate.

The trial adds 1,575,188 parcel sites in 14 counties to the Florida
control. Seven counties were covered in earlier trials. Both arms use
the same resolver. Use the paired commands above with panel `pto54` and
tags `control54` and `parcel54` after staging the reviewed releases.

| Group | Inputs | Answers | Within 100 m | Over 1 km |
| --- | ---: | ---: | ---: | ---: |
| Seven additional counties | 175 | 162 → 166 | 92 → 134 | 8 → 3 |
| Seven earlier counties | 175 | 164 → 174 | 106 → 153 | 4 → 1 |
| Counties without parcel additions | 1,242 | 1,158 → 1,158 | 805 → 805 | 17 → 17 |
| All checks | 1,592 | 1,484 → 1,498 | 1,003 → 1,092 | 29 → 21 |

Median error among answers fell from 55 to 43 m. House numbers rose from
1,480 to 1,494 and correct Census places from 762 to 766 of 804 applicable
inputs. At 100 m, 97 results improved across the threshold and eight
regressed. Thirty-two distances increased. No new error exceeded 1 km.
In the 14 trial counties, ten inputs remained unanswered. Of the 94
unanswered inputs across the check panel, 84 were outside those counties.

### Adjacent postal localities (optional, 2027-01-01 JST)

For otherwise unanswered queries with a state, city, ZIP, house number and one literal street interpretation, test whether only one existing address point has a ZIP whose Census ZCTA shares a boundary segment with the input ZIP's ZCTA. Require a matching ZBP city for the input state and ZIP. Keep the point's original ZIP. ZCTAs describe statistical areas and cannot validate mail delivery.

From countries/us with the regular catalog inputs staged, run:

```sh
python scripts/site_aliases.py
python scripts/zcta_edges.py
REGION=US ZCTA_NEIGHBORS=1 dbt run --profiles-dir . --select areas entries
REGION=US node_modules/.bin/sdb build
node --import tsx --test --test-concurrency=1 bench/*.test.ts
```

The national build found 90,429 pairs of adjacent areas. A local SDB replay of 34 previously unanswered queries from 13,344 single-family homes in six states returned 24 additional points within 100 m. The development set informed the rule. A separate, previously used broad panel had 55 unanswered inputs out of 5,747 and gained one answer at 117 m. Only misses were rerun. The trial routed the additional keys to an isolated catalog. Neither sample estimates national coverage.

### State-specific numbered roads

The point fallback uses the existing state SDB and is independent of the county centerline trial. One ZIP-qualified street can generate alternative point keys in the original SDB lookup. A unique same-ZIP point can fill a miss or replace a single road estimate. Existing point matches and ambiguous results are preserved. Preserve the complete house number, route number, letter and trailing direction. A single point in the supplied ZIP is required. Keep FM separate from Texas state highways and exclude unqualified Highway, US and county designations. See `src/state-routes.ts` for the state list.

From countries/us run `node --import tsx --test bench/state_routes.test.ts`. In a paired evaluation report unmodified inputs separately from spelling changes. For an alias recovery check, hold the house number, town, state and ZIP fixed, change only a road designation and compare against the same site. An indexed point can test recovery but cannot validate independent spatial accuracy. Count existing answers lost or displaced, and measure additional SDB reads on misses.
