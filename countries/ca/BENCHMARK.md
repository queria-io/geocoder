# Canadian evaluation, 2026-12-30 UTC

The index spans all 13 provinces and territories. **No national accuracy estimate is available.** The [supplement results](#assessment-and-comparator-repeat) cover the current build. The initial residential check covers part of Manitoba. It compares road estimates with interior points of assessment polygons. The second test measures spelling recovery against records already in the index.

## Reproduction

Use the [build instructions](README.md), matching revision 4758fbb and the [preparation and Photon instructions](bench/README.md). Retain the input snapshot locally. The source service can change. Compare SHA-256 before scoring. OpenMB is the concatenation of ordered response bodies. The other hashes cover the exact generated JSONL files.

|Input|Records|SHA-256|
|---|---:|---|
|OpenMB|208007|76d77e9f008a1b0d854e0f1096a1dc6c05969e238342efb4150a4344d7076cbc|
|dev|140814|94fd2f893f0ba29602b066f0abbd8accd15f641e45eba4dff428c437ca3fbc28|
|test|35918|05b4691573915a5e64a0db289dfe25bd1962cf8a5cf9f274e3567f3bae51ae35|
|variants|6000|93becab91c9bd844085e54ffa9d1ec393e5ee1e85019ec52e94f75b98cd04e21|

From this directory, after preparing files and starting the local control, run

```sh
run=node_modules/.bin/tsx
$run bench/local.ts dev 5000 MB segment
$run bench/local.ts dev 500 MB paired
$run bench/compare.ts dev 500
$run bench/local.ts variants 6000
$run bench/local.ts variants 600 MB mbpoints
$run bench/compare.ts variants 600
$run bench/local.ts test 35918 MB holdout
$run bench/local.ts test 500 MB confirmation
$run bench/compare.ts test 500
```

The city split uses seed ca1 and whole assessment municipalities. The confirmation set was first scored after fixing the method. There are no postal codes in these queries. Reported distances in metres use the shared Worker distance function and nearest-rank quantiles of answered queries. The counts below include the first result only, except top-k. Divide by N for the all-input rate or by answers for the conditional rate. “City” requires the same normalized name and province. “Number” means a numbered candidate was returned. It does not certify the house exists or that Photon preserved the requested number. A top-k hit requires a numbered candidate, matching city and at most 100 m error. Province errors are zero by construction for the MB-only comparison.

## Residential check

[Manitoba assessment data](https://open.canada.ca/data/en/dataset/a9eb51a1-e656-fad7-82bd-c1b33744a985) were isolated from the index. Contains information from the Government of Manitoba, licensed under the [OpenMB Information and Data Use License](https://manitoba.ca/asset_library/en/legal/OpenMB-Information-Data-Use-Licence.pdf). The two ODA provider cities are excluded. No coordinate is obtained from a geocoding service. The road number bounds may share upstream information with assessments. **Independence is unverified.** Municipal names in the input make city agreement a consistency check. An interior parcel point can be far from the entrance, especially on large properties. A dwelling count does not identify a building type. This sample cannot establish performance in the major cities, on surveyed entrances or across Canada.

|Set|N|Answers|City|Number|p50 / p90 / p95 m|≤100 m|>1 km|
|---|---:|---:|---:|---:|---|---:|---:|
|Development|5000|1477|1477|1431|46 / 189 / 370|1205|22|
|Confirmation|35918|9834|9834|9547|61 / 207 / 355|7252|106|
|First 500 development|500|143|143|134|51 / 196 / 371|117|3|
|Photon development|500|257|191|257|126 / 138484 / 253244|122|95|
|First 500 confirmation|500|136|136|130|58 / 198 / 266|101|0|
|Photon confirmation|500|248|167|248|92 / 125101 / 205535|125|76|

The full confirmation set has 9,547 road interpolations, 287 street-only estimates, zero point matches and 26,084 abstentions. Overall response was 27.38%, numbered coverage 26.58%, and 20.19% were within 100 m. Among answers, 73.74% were within 100 m and 1.08% exceeded 1 km (0.30% of all inputs). Of 34,933 single-dwelling records, 9,707 received answers and 7,162 were within 100 m. For 985 multi-dwelling records the corresponding counts were 127 and 90.

|Set|≤10 m|≤25 m|≤50 m|≤250 m|Top 1 / 3 / 5|
|---|---:|---:|---:|---:|---|
|Confirmation|7|206|3802|9057|7105 / 7160 / 7160|
|First 500 confirmation|0|8|54|129|97 / 97 / 97|
|Photon confirmation|0|11|76|153|102 / 102 / 102|
|ODA variants|5554|5732|5838|5968|5926 / 5984 / 5990|

The paired comparison uses the same 500 rows in file order. Photon 1.3.0 uses a custom Manitoba import with 235,245 points and 984,238 generated number candidates. It interpolates along full lines and omits wide ranges. The Worker uses three samples along a line, does not expand ranges and restricts candidates to a locality. The response gap was 22.4 percentage points and the all-input 100 m gap was 4.8 points in Photon's favour. The Worker returned 76 fewer errors beyond 1 km. The difference cannot be attributed solely to ranking. No stock country extract or national public service was evaluated. The BC service cannot cover the Manitoba sample.

## Matching and withholding

Two spellings for 300 numeric records from each of ten ODA files produced 6,000 answers at address level. Each spelling gave 2,963 of 3,000 within 100 m. Combined, 5,926 were within 100 m, 14 exceeded 1 km and p50 / p90 / p95 were 0 / 4 / 22 m. Counts within 100 m per 600 were AB 580, BC 590, MB 598, NB 592, NS 576, NT 596, ON 596, PE 600, QC 598 and SK 600. Photon also reached 598 of 600 in MB. Repeated coordinates, ambiguous sites and two spellings per site limit interpretation.

Withholding GeoYukon civic points left 351 answers and 272 within 100 m on 500 Yukon records. Including the same points gave 500 answers and 487 within 100 m. Ten distances increased. The road endpoint test for NL, NU and YT returned 300 of 300 with 294 within 100 m before adding Yukon points. These are layer and parsing checks only.

## Local Worker

Use the Linux harness in [bench](bench/README.md) with Miniflare. Each row includes 50 single requests with one cold request and an immediate repeat. The final batch reuses the first 25 inputs. Delays are per simulated R2 read. CPU is mean workerd process time per single request in ms, sampled at 10 ms resolution. JP only reads a two-row Japanese storage fixture. No Japanese national forward index was available for a like-for-like run.

|Index|Delay ms|First / second ms|p50 / p95 / p99 ms|CPU ms|Reads / bytes mean|Batch CPU ms|Max sampled V8 MiB|
|---|---:|---|---|---:|---|---:|---:|
|MB|0|391 / 87|24 / 94 / 391|26.2|1.36 / 30904|170|15.13|
|MB|100|443 / 39|126 / 443 / 573|33.2|1.36 / 30904|120|14.66|
|ON|0|159 / 70|22 / 44 / 159|18.4|1.20 / 26622|330|14.59|
|ON|100|464 / 51|122 / 171 / 464|20.6|1.20 / 26622|90|14.81|
|JP fixture|0|83 / 29|14 / 78 / 217|13.0|2.04 / 346|—|4.03|
|JP fixture|100|506 / 242|218 / 262 / 506|10.8|2.04 / 346|—|3.25|

No HTTP failures occurred in 300 singles and four batches. The mean count of distinct periods of active reads at 100 ms delay was 0.88 in MB and 0.98 in ON, including cached responses. The first MB request needed three periods and four reads. The repeat needed none. Maximum process high-water memory was 160.54 MiB including runtime overhead. Inspector samples include heap and backing storage after responses. They can miss transient peaks. These runs establish neither a production CPU charge nor compliance with a 128 MiB isolate limit.

## Register supplement, 2026-12-30 UTC

Revision f7ce667 adds a second SDB per region. It uses dataset-statcan 3a5f657. The ZIP SHA-256 is 1dd3f189be90e9bcde68ebb972fb5e3071d022aea5f1337980922fa0c301afa3. The national stage took 289 seconds from a local ZIP. It retained 17,358,235 address records, of which 16,155,991 had building coordinates. The sum of per-region distinct location counts with those coordinates was 10,719,777. Units may share a location. The supplemental SDB build took 615 seconds, adding 937,904,135 bytes to the 591,444,487-byte base. The active set contains 78 objects, 1,529,348,622 bytes in all. A repeated register build reused its checkpoints in 19 seconds.

Use the [register diagnostic](bench/README.md). The input SHA-256 is a624245584ddcb8edd98db4af631f5327db018eb353e7f319cf3341aaa94041a. The initial experiment returned 4,807 answers without the register and 7,796 with it, across 7,800 queries from 3,900 records in 13 regions. The 100 m counts were 4,495 and 7,748. These are source recovery tests. A separate ODA control retained 5,926 of 6,000 within 100 m.

On the first 5,000 Manitoba development queries, answers increased from 1,477 to 2,735, including 2,586 point matches. The median fell from 46 to 15 m. Of the 2,454 within 100 m, 1,315 were new successes. Another 66 fell outside 100 m. Of 22 initial errors beyond 1 km, 12 disappeared and 10 new ones appeared. We did not use individual confirmation records for analysis. The original confirmation set is now a repeat test. Neither upstream independence nor national generalization can be inferred from it.

### Supplement performance

Revision b20b0d6. Same workerd harness and ODA inputs as above. There were no HTTP errors in 200 singles and four warm batches.

|Index|Delay ms|First / second ms|p50 / p95 / p99 ms|Mean CPU ms|Reads / bytes mean|Batch CPU ms|Max sampled V8 MiB|
|---|---:|---|---|---:|---|---:|---:|
|MB|0|196 / 37|19 / 66 / 196|20.4|2.26 / 54623|140|21.37|
|MB|100|391 / 34|117 / 140 / 391|19.0|2.26 / 54623|190|21.36|
|ON|0|114 / 39|15 / 88 / 114|19.0|2.18 / 55353|270|16.65|
|ON|100|394 / 34|118 / 143 / 394|16.6|2.18 / 55353|140|17.57|

The MB cold request with delayed reads used seven reads and three active periods. Average periods for the delayed runs were 0.94 and 0.98. The maximum process high-water mark was 172.36 MiB. The same limitations about inspector samples, process overhead, and warm request order apply. In particular, process CPU exceeded 13.8 ms on average. No production load test was performed.

Adapted from Statistics Canada, National Address Register, December 2026. This does not constitute an endorsement by Statistics Canada of this product.

### Assessment and comparator repeat

Matching revision b20b0d6 retains place names resembling unit designators. These scores reuse the original assessment split and are **not a second blind test**. The register may also have upstream links to provincial data. The same assessment coordinates were used throughout. The control import used Photon 1.3.0, Java 21, -Xmx3g and import -j 3. It took 364 seconds and used about 246 MiB on disk. It includes 357,569 NAR candidates in addition to the previous ODA and NRN candidates.

|Sample|N|Answered|City|Number|p50 / p90 / p95 m|≤100 m|>1 km|
|---|---:|---:|---:|---:|---|---:|---:|
|MB repeat|35918|20761|18795|20701|21 / 191 / 347|17029|261|
|First 500 repeat|500|293|275|292|18 / 221 / 434|245|3|
|Photon repeat|500|384|340|384|32 / 4191 / 39543|269|52|
|First 500 development|500|277|277|275|19 / 108 / 221|246|3|
|Photon development|500|374|355|374|30 / 9647 / 54514|272|59|

In the MB repeat, 19,337 answers were points, 1,364 interpolated and 60 segment-only. 47.41% of all queries and 82.02% of answers were within 100 m. 0.73% of all queries and 1.26% of answers exceeded 1 km. Of 34,933 single-dwelling records, 20,357 received answers and 16,685 were within 100 m. Of 985 multi-dwelling records, the corresponding counts were 404 and 344. CSD and mailing names can disagree even for a correct physical match. There were 6,785 / 11,135 / 14,389 / 19,202 first results within 10 / 25 / 50 / 250 m. Top 1 / 3 / 5 hit counts were 15,628 / 16,761 / 16,762.

Compared with Photon on the same 500 repeat inputs, the Worker trailed by 18.2 percentage points on response, 18.4 on numbered candidates, 13 on city agreement per input and 4.8 on the all-input 100 m rate. The within-100 m rates among answers were 83.62% and 70.05%. The Worker had 49 fewer errors over 1 km. The control can match across localities, uses a different interpolation model and does not verify the requested house number. No accuracy lead is established.

To reproduce, import the augmented control as described in the [harness instructions](bench/README.md). Keep it separate from the original control. With the server running, use

```sh
run=node_modules/.bin/tsx
$run bench/local.ts dev 500 MB registerPaired
$run bench/compare.ts dev 500 augmented-dev
$run bench/local.ts test 35918 MB registerRepeat
$run bench/local.ts test 500 MB registerRepeat500
$run bench/compare.ts test 500 augmented-test
```

### Final register round trips

After the unit-label change the four missed inputs at two sites were recovered. All 7,800 queries got point answers. Of these 7,752 were within 100 m and six exceeded 1 km. The within-100 m rates were 99.38% under equal regional weighting and 99.24% after weighting each region by its 2021 Census population. Neither rate can be used as an estimate of national residential accuracy. Both exclude records without a usable building point, numeric civic number, mailing locality and postal code. Top 1 / 3 / 5 counts were 7,743 / 7,799 / 7,799. The civic variant reached 3,856 of 3,900 within 100 m and the postal variant 3,896. The two formats change both municipality and postal information.

|Region|Base answers|Base ≤100 m|Supplement ≤100 m|Supplement >1 km|
|---|---:|---:|---:|---:|
|AB|424|389|591|0|
|BC|231|225|596|0|
|MB|453|437|599|0|
|NB|242|235|597|3|
|NL|405|327|600|0|
|NS|472|461|595|2|
|NT|354|332|589|0|
|NU|246|212|596|0|
|ON|379|368|593|1|
|PE|283|280|600|0|
|QC|514|442|600|0|
|SK|246|244|599|0|
|YT|558|543|597|0|

Each region has 600 queries. The base columns are the f7ce667 ablation with the register disabled. The supplement columns include the parsing change in b20b0d6.

### Input stress tests

On b20b0d6, the 18,957 synthetic variations in bench/practical.py gave the following results. A conflicting but syntactically valid postal code does not veto a civic match. The lack of recovery for three patterns limits use on uncleaned address lists.

|Change|Inputs|Answers|≤100 m|>1 km|
|---|---:|---:|---:|---:|
|No commas|3000|2995|2958|7|
|Trailing unit|3000|3000|2963|7|
|Conflicting postal code|3000|3000|2963|7|
|Abbreviation|916|916|899|4|
|Accent removal|41|41|41|0|
|Missing province|3000|0|0|0|
|Town typo|3000|0|0|0|
|Leading building label|3000|0|0|0|

The unit fix changed four register scores and no scores among the 6,000 ODA or 5,000 development queries. The prefix and negative tests are synthetic. They do not measure the frequency of these conditions in production.

On the 5,000 development records, `node_modules/.bin/tsx bench/diagnose.ts 5000` found 1,239 misses without a suggestion prefix in the requested locality, 619 with a prefix but no matching name key and 407 with a candidate key but no usable number. A missing suggestion prefix does not prove that the street is absent. Suggestions use the primary locality. Moving direction tokens (491 trials), changing ordinal forms (159) and testing alternate street types (46) recovered no further cases. No extra rules from these probes were enabled.
