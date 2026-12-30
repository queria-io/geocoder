# Canadian evaluation, 2026-12-30 UTC

The index spans all 13 provinces and territories. **No national accuracy estimate is available.** The [spelling replay](#manitoba-spelling-replay) covers the current Manitoba build. The initial residential check covers part of Manitoba. It compares road estimates with interior points of assessment polygons. The second test measures spelling recovery against records already in the index.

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

## Locality and survey evaluation

Revisions 47c6315 (locality) and 5debdb2 (Manitoba extensions), 2026-12-30 UTC. Follow [the evaluation instructions](bench/README.md). Source and split checksums for the original Manitoba files are above. The additional 2,000 rows have SHA-256 3ee9977ced6e90431e2599767dae448602a17636a0eb8924cdb7d071a4a8bb73. Development municipalities overlap with this slice. The first 500 test rows were previously scored. Repeated measurements on them have limited evidential value.

Local Photon 1.3.0 uses a custom regional import of 235,245 ODA, 984,238 expanded NRN, 357,569 NAR building and 32,488 NAR blockface documents. Candidate generation, aliases, street-level fallbacks and survey estimates differ. This is an end-to-end comparison. Counts use all inputs. Percentiles in metres use only answered rows. Requested checks the returned number against a simple leading civic token. Some unit and hyphen forms cannot be assessed by this diagnostic.

|Run|N|Answers|City|Number|Requested|p50|p90|p95|≤100 m|>1 km|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|Development|5000|4301|4297|4255|4214|31|427|536|3045|59|
|Photon development|5000|3990|3847|3990|3876|29|1007|17445|2835|401|
|Additional slice|2000|1720|1716|1700|1686|31|420|505|1243|30|
|Photon additional slice|2000|1575|1530|1575|1547|29|620|8430|1158|113|
|Repeated test|500|426|407|416|415|35|435|543|295|4|
|Photon repeated test|500|421|381|421|418|36|645|4787|291|36|

The additional slice has 775 versus 734 hits within 25 m. The answer populations differ. The median among answers is 2 m higher and the proportion within 100 m among answers is 72.27% versus 73.52%. Of 5,000 development rows, 910 use a survey estimate. Only 140 of these are within 100 m of the parcel reference. A rural access estimate is a poor substitute for a building survey. The numbered result count trails the comparator by five on the 500 test queries.

### External parcel controls

These controls were first scored after fixing the applicable logic. Upstream reuse is possible. Keep them separate from independent ground truth. A parcel or zoning record does not verify occupancy. Very small medians can indicate shared geometry. City names come from input data. Do not aggregate the following cohorts into a national estimate.

|Area and reference|N|Answers|City|Number|p50|p90|p95|≤100 m|>1 km|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|Québec assessment centres|10000|8829|8822|8791|5|46|122|8327|37|
|Calgary residential assessment|10000|9616|9616|9616|14|19|24|9552|22|
|Vancouver residential zoning|10000|9794|9794|9792|2|4|6|9790|0|
|Niagara Falls mixed parcels|3065|2481|2480|2481|1|11|27|2439|0|

The circular national register check returned 7,800 answers, 7,752 within 100 m and six beyond 1 km. This measures recovery of indexed addresses only.

### Local Worker checks

Run `node_modules/.bin/tsx bench/workerd.ts 50 0 MB dev` and repeat with 100 ms per read, then repeat for QC with QC-dev. Each row includes cold start, a repeat and a separate warm batch of 25. All 204 HTTP responses were successful. Seven MB and four QC singles returned no match in each latency condition. The local process includes runtime overhead. Its RSS is not an isolate limit measurement.

|Region / delay|First / second ms|p50 / p95 / p99 ms|Mean CPU ms|Mean reads / bytes / stages|Peak sampled heap + backing MiB|Peak process MiB|Batch CPU ms|
|---|---:|---:|---:|---:|---:|---:|---:|
|MB / 0|270 / 110|38 / 110 / 270|41.0|2.46 / 62531 / 2.46|31.70|203.69|400|
|MB / 100|1203 / 69|132 / 469 / 1203|31.6|2.46 / 62531 / 1.72|29.39|193.48|270|
|QC / 0|243 / 33|25 / 91 / 243|28.8|2.62 / 62383 / 2.62|33.03|178.77|340|
|QC / 100|408 / 23|125 / 397 / 575|28.0|2.62 / 62383 / 1.24|23.30|179.60|270|

No live R2 or production request was made. The MB cold miss has 17 reads in ten stages in the simulated-latency run. This remains a constraint for uncached workloads.

The complete repeated Manitoba test has 35,918 rows across 33 municipality labels. At revision 5debdb2 it produced 30,627 answers, 28,625 city agreements, 30,145 numbered results and 21,265 hits within 100 m. The answered p50 / p90 / p95 were 39 / 427 / 541 m. Relative to the register build there were 4,241 gains and five losses inside 100 m. Errors beyond 1 km rose from 261 to 520. Survey grid estimates account for 4,517 answers, 598 within 100 m and 116 beyond 1 km. The active index inventory has 40 manifests, 120 objects and 1,600,515,721 bytes.

### Paired Manitoba results

Run `node_modules/.bin/tsx bench/compare.ts test 35918 blocks-repeat` against the local blockface import, then run the paired analysis in bench/README.md. These results cover the entire previously scored test split. They do not estimate national accuracy.

|Metric|Canada|Photon custom|
|---|---:|---:|
|Response|85.27%|82.96%|
|City agreement|79.70%|75.11%|
|Numbered result|83.93%|82.96%|
|Requested token|83.41%|82.02%|
|Within 100 m, all inputs|59.20%|57.65%|
|Within 100 m, answered|69.43%|69.49%|
|Over 1 km, all inputs|1.45%|6.91%|
|Median, answered|39 m|38 m|
|Median, both answered|29 m|33 m|
|Top 1 / 3 / 5 hits|19697 / 20842 / 20843|19274 / 20870 / 20990|

Both answered 26,644 queries, with 20,650 and 19,823 respectively within 100 m on that intersection. Canada alone answered 3,983, Photon alone 3,154. Only Canada hit within 100 m on 1,717 rows and only Photon on 1,158. The additional answer populations differ, so the marginal medians need not have the same ordering as the common-query medians. The municipality bootstrap 2.5th to 97.5th percentiles for Canada minus Photon were −4.89 to +10.63 percentage points for response, −1.18 to +4.22 for within 100 m and −8.59 to −3.12 for errors beyond 1 km. The first two intervals span zero.

### Photon with regional OSM data

The separate [regional OSM import](bench/README.md#isolated-osm-comparator) of the December 27 distribution retained 297,457 places and produced 292,061 Photon documents. © [OpenStreetMap contributors](https://openstreetmap.org/copyright), ODbL 1.0. Use the same queries as the custom comparison. The city field can be absent or use a different administrative level. Only explicit house numbers count toward numbered results. A place or road returned without a number can contribute to proximity. Neither control measures the public Photon endpoint.

|Photon OSM subset|N|Answers|City|Number|p50 m|≤100 m|>1 km|
|---|---:|---:|---:|---:|---:|---:|---:|
|Development|5000|3495|1602|410|261|1003|1053|
|Additional slice|2000|1411|698|164|259|418|400|
|Repeated test prefix|500|331|87|25|196|111|74|

Input coverage, regional selection and import conventions change alongside the data. Attributing the difference to search logic alone would be misleading.

## Manitoba spelling replay

Method dd95060, 2026-12-30 UTC. Use the [evaluation commands](bench/README.md#spelling-replay). All references in this section are previously described Manitoba assessment controls. The full test has been scored in previous experiments. It cannot be used as a new blind estimate.

|Run|N|Answers|City|Number|p50 / p90 / p95 m|≤100 m|>1 km|
|---|---:|---:|---:|---:|---|---:|---:|
|Prior build|35918|30627|28625|30145|39 / 427 / 541|21265|520|
|Spelling replay|35918|31696|29694|31214|38 / 423 / 536|22326|523|
|Photon public-source import|35918|29798|26977|29798|38 / 658 / 5570|20706|2482|

There were 1,069 new answers, 1,061 gains within 100 m with no losses at that threshold, and three more errors beyond 1 km. Ordinal forms accounted for 1,042 new answers. Two municipalities accounted for 974 of the additions. The regional distribution matters. The shared-answer medians were 29 and 34 m. Among all answered rows, 70.44% and 69.49% were within 100 m. Top 1 / 3 / 5 counts were 20,758 / 21,903 / 21,904 versus 19,274 / 20,870 / 20,990 for the local comparator. Municipality resampling gave a 2.5th to 97.5th percentile span of −0.36 to +12.63 percentage points for the response difference and +1.46 to +8.60 for the within-100 m difference. Results use a custom Photon import and reflect differences in candidate sources and search logic.

### Parcel size

|Maximum reference-to-vertex distance|N|Answers CA / Photon|Within 100 m CA / Photon|Answered p50 m CA / Photon|
|---|---:|---:|---:|---:|
|≤100 m|28834|25785 / 27006|21566 / 20145|25 / 31|
|>100 m|7084|5911 / 2792|760 / 561|340 / 291|

On compact parcels, response trails by 1,221. On larger parcels the answered median trails by 49 m. A representative point may be far from an actual driveway or structure. Both strata are needed to interpret the overall comparison.

### Control proximity

Counts below use the **previously frozen** assessment samples, with each reference counted once per radius. They describe proximity to staged address sources, independent of candidate ranking. See [method and caveats](bench/README.md#assessment-geometry-sensitivity).

|Control|N|≤0.2 m|≤1 m|≤5 m|
|---|---:|---:|---:|---:|
|Manitoba|35918|13|243|3352|
|Québec|10000|622|2309|5119|
|Calgary|10000|0|0|55|
|Vancouver|10000|2023|2890|9491|
|Niagara Falls|3065|33|1417|2502|

Neither excluding near-coincident rows nor a low count establishes independence. The 7,800-row register recovery check still had 7,752 within 100 m and six beyond 1 km. Local workerd on 50 MB development requests with zero simulated latency gave p50 33.4 ms, p95 117.7 ms, average CPU 35 ms, 2.46 reads and 62,531 bytes. Warm batch CPU was 350 ms for 25 requests. Peak sampled heap plus backing was 29.4 MiB and process RSS peaked at 194.6 MiB. These are local measurements only.

### New 3,000-row slice

On the first evaluation of this slice from development municipalities, the earlier Canadian search returned 2,574 answers and 1,852 hits within 100 m. With dd95060 there were 26 more answers and 30 more hits at that threshold. Three errors over 1 km were resolved and one appeared. No method was tuned on this slice.

|Method|Answers|City|Number|p50 / p90 / p95 m|≤100 m|>1 km|
|---|---:|---:|---:|---|---:|---:|
|Canada|2600|2596|2583|30 / 420 / 515|1882|34|
|Photon public-source import|2411|2338|2411|28 / 719 / 11918|1754|207|

The median for the 2,244 shared answers was 21 versus 25 m. Across all answers the median was 2 m higher for Canada. The respective 100 m rates among answers were 72.38% and 72.75%. For the response difference and the all-input 100 m difference the municipality bootstrap spans were +2.87 to +10.36 and +2.64 to +5.77 percentage points. The sample is regional and upstream independence remains unverified.

## Ontario legal-name replay

Revision 3f7054c changes only the Ontario road fallback. See [reproduction](bench/README.md#ontario-municipality-labels). With the legal prefix removed from 1,000 NRN endpoint inputs, answers rose from 491 to 947 and 100 m hits from 340 to 741. The over-1-km count increased from 10 to 27. This test reuses indexed road geometry. On 3,065 mixed Niagara Falls parcels answers rose from 2,481 to 2,506 and hits within 100 m from 2,439 to 2,454. One additional error exceeded 1 km. The new survey and road estimates should be distinguished from observed address points.

### Kingston general coverage

Contains information licensed under the [Open Data Licence – City of Kingston](https://www.cityofkingston.ca/documents/10180/144997/CityofKingston_OpenDataLicense.pdf). The [additional conditions](bench/README.md#kingston-address-coverage) limit the test to general address coverage. Of 1,026 existing, imagery-digitized medium or high density residential features with an address, 834 simple unique controls remained. The input SHA-256 was 65ef383b6153d140545c1ba57bc352d3d7681ec52f67a643919d193b480282dd.

|Mode|High, N=382 before / after|Medium, N=452 before / after|Ambiguous after|
|---|---:|---:|---:|
|Full|344 / 357|428 / 428|736|
|Without ODA points or mixed suggestions|322 / 357|425 / 428|3|
|Roads only|0 / 355|0 / 384|52|

Counts require the supplied city and number in the first answer. In full mode many inputs have multiple source records at equal priority. This does not imply multiple physical buildings. No distance, legal boundary, unit-level or independent accuracy claim follows.

### Manitoba parcel rerun and additional development slice

2026-12-30, matcher 2db5804. Local Photon 1.3.0 with the same Manitoba import and query order as the earlier comparison. Counts include unanswered inputs in the denominator. Median distance uses answers only. City counts use matching labels. A street reference never qualifies as a house match.

|Input and engine|N|Answers|City|Number level|Requested number|Median m|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
|Additional development, previous|3000|2611|2609|2595|2571|30|1919|30|
|Additional development, current|3000|2635|2631|2599|2575|30|1937|30|
|Additional development, Photon|3000|2434|2350|2434|2361|29|1788|211|
|Repeated regions, previous|35918|31696|29694|31214|31025|38|22326|523|
|Repeated regions, current|35918|32014|30000|31214|31025|39|22558|532|
|Repeated regions, Photon|35918|29798|26977|29798|29460|38|20706|2482|

On the repeated regions 318 new answers include 232 within 100 m and nine over 1 km. The number count is unchanged. On 28,834 parcels with all vertices within 100 m of the reference, the answer gap to Photon fell from 1,221 to 917. The current service returned 26,089 answers with 21,798 within 100 m versus 27,006 and 20,145 for Photon. Median distances were 25 and 31 m. The smaller development subset of 2,214 such parcels also had fewer answers (2,001 versus 2,047) and more within 100 m (1,835 versus 1,717). Parcel size does not identify urban or rural land use. These results exclude Winnipeg and Brandon. See [reproduction notes](bench/README.md).

### Halifax residential control

Contains information licenced under the [Open Government Licence—Halifax](https://data-hrm.hub.arcgis.com/pages/open-data-licence). The two layers yielded 79,012 building records after filtering. Community groups assigned 56,639 records to development and 22,373 to confirmation. Only the development set was scored. Against all Nova Scotia ODA and NAR building points respectively, 15,135 and 11,478 development coordinates coincide at five decimal places. Shared lineage is plausible. Exclude this control from independent accuracy claims.

On the first 3,000 development records, the full index answered 3,000, returned the requested number for 2,997, and placed 2,975 within 100 m with nine over 1 km. Median error was 2 m. Road keys alone answered 2,964, returned the requested number for 2,953 and placed 2,562 within 100 m with 32 over 1 km. Median error was 35 m. Shared upstream street naming is still possible in this ablation.

Of 3,000 full results, 2,990 returned Halifax census subdivision 1209034, seven lacked a subdivision code and three returned a different code. The input community matched the city field on 873 and the locality evidence on the other 2,127. A community string and a municipality code measure different things.

### Street spread and qualified municipalities

2026-12-30, matcher 7320daa. On the same 35,918 Manitoba parcels, 79 new street references included 66 within 100 m and none beyond 1 km. The spread check withheld 24 previous references, including 11 within 100 m and seven beyond 1 km. Two of the nine previously introduced severe errors remained. The gains came from street references. The number-level count stayed at 31,214.

|Repeated parcels|Answers|City|Within 100 m|Over 1 km|Median m|P95 m|
|---|---:|---:|---:|---:|---:|---:|
|Previous|32,014|30,000|22,558|532|39|536|
|Current|32,069|30,047|22,613|525|39|534|
|Photon 1.3.0|29,798|26,977|20,706|2,482|38|5,570|

For 28,834 compact parcels, the answer deficit fell from 917 to 862. Current answers totalled 26,144 with 21,853 within 100 m, versus 27,006 and 20,145 for Photon. The median rose from 25 to 26 m, compared with 31 m for Photon. The Canadian register replay of 7,800 inputs had unchanged answer, 100 m and 1 km counts.

### Repentigny housing control

The municipality traces buildings using georeferenced aerial imagery and scanned construction plans. The address join to the housing roll retained 21,682 polygons, with 17,293 for development and 4,389 reserved. Of the development points, 4,960 overlapped ODA and 138 overlapped NAR building points to five decimal places. The same publisher contributes addresses to ODA. Do not count this as independent evidence.

In the first 3,000 development cases the full service answered all within 100 m (median 1 m). Road keys alone answered all, with 2,913 within 100 m, a median of 27 m and no errors over 1 km. See [attribution, controls and commands](bench/README.md).

### Additional Manitoba development sample

After fixing the method at 7320daa, rows 13,001–16,000 yielded 2,651 answers, 2,646 matching city labels, 2,597 number-level matches, 1,897 within 100 m and 43 over 1 km. Local Photon 1.3.0 returned 2,406 answers, 2,330 matching city labels, 2,406 number-level matches, 1,756 within 100 m and 231 over 1 km. Median error was 33 m versus 30 m. The previous method answered 2,644 with 1,891 within 100 m and 43 over 1 km. On 2,191 compact parcels, answers still trailed Photon by 41 (1,990 versus 2,031), with 115 more within 100 m (1,808 versus 1,693). These are development municipalities.

### Manitoba locality and spelling checks

2026-12-30, matcher 1adfd97. In the first 10,000-row development slice described in [the commands](bench/README.md), the previous method answered 8,806 with 6,241 within 100 m. The new method answered 8,842 with 6,275 within 100 m. Both had 126 errors beyond 1 km. Enabling road interpolation after inferring a missing direction produced 128 severe errors and was rejected.

|Repeated municipalities|Answers|City|Number level|Requested number|Within 100 m|Over 1 km|Median m|P95 m|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
|Previous|32,069|30,047|31,214|31,025|22,613|525|39|534|
|Current|32,279|30,256|31,424|31,235|22,808|525|38|532|
|Photon 1.3.0|29,798|26,977|29,798|29,460|20,706|2,482|38|5,570|

Of 35,918 repeated inputs, 210 gained an answer and 195 entered the 100 m band. No previous answer or 100 m success was lost. On 28,834 compact parcels, 26,344 answers trailed Photon by 662. Matching city labels led by 43 (24,324 versus 24,281). Number-level matches trailed by 1,474. There were 22,042 results within 100 m versus 20,145 for Photon. Median error was 25 m versus 31 m. The repeat was used in diagnostics and is not a blind sample.

### Winnipeg parcel control

The new city control retained 198,730 of 225,638 selected parcels. Of 156,640 development points, 101,147 coincided with ODA and 81,810 with NAR building points at five decimal places. Even at six decimals, 79,120 coincided with NAR. These counts may overlap. Exclude the entire control from independent scoring.

The first 3,000 development rows yielded 2,980 answers and 2,964 within 100 m, with zero beyond 1 km. Roads alone yielded 2,443 answers and 2,269 within 100 m, with one beyond 1 km. Median distances were 0 m and 35 m. The 42,090 reserved rows were not evaluated. See [attribution and reproduction](bench/README.md).

### Additional development comparison after fixing the method

On Manitoba development rows 26,001–29,000, the previous method returned 2,576 answers and 1,861 within 100 m. All 12 newly answered cases were within 100 m. There were 50 errors beyond 1 km before and after the change.

|Engine|Answers|City|Number level|Within 100 m|Over 1 km|Median m|
|---|---:|---:|---:|---:|---:|---:|
|Current|2,588|2,581|2,538|1,873|50|30|
|Photon 1.3.0|2,417|2,344|2,417|1,729|228|29|

On the 2,199 compact parcels in that sample, the current method answered 1,967 versus 2,011, and matched 1,961 city labels versus 1,962. It placed 1,778 within 100 m versus 1,657. The city lead on the repeated sample did not carry over.

The remaining answer gap on the larger repeated compact set is a net measure. Both engines answered 25,564 cases and neither answered 1,048. Of 1,442 Photon-only answers, 266 were within 100 m and 902 exceeded 1 km. Of 780 answers returned only by the current service, 539 were within 100 m and 12 exceeded 1 km.

### Manitoba bilingual street variants

2026-12-30, matcher 27dfbb8. The change reuses existing SDB indexes. On 35,918 repeated parcels, the service gained 65 answers and 62 results within 100 m. Errors over 1 km remained at 525. Of 266 compact parcels where only Photon had previously answered and its result was within 100 m, the new method answered 57 within 100 m. This group informed development.

|Repeated inputs|Answers|Matching city label|Number level|Within 100 m|Over 1 km|Median m|
|---|---:|---:|---:|---:|---:|---:|
|Previous|32,279|30,256|31,424|22,808|525|38|
|Current|32,344|32,185|31,489|22,870|525|38|
|Photon 1.3.0|29,798|26,977|29,798|20,706|2,482|38|

The city metric is sensitive to the distinction between an administrative label and a postal locality. The change in 1,867 previously answered cases was due to presenting the municipality without the parenthesized subdivision qualifier. A label change alone does not improve the location. On 28,834 compact parcels, answers still trailed Photon by 602. Number-level matches trailed by 1,414. There were 22,102 results within 100 m versus 20,145 for Photon.

The effects varied across development samples. On rows 16,001–26,000, answers and 100 m successes were unchanged. On rows 29,001–39,000, answers rose from 8,806 to 8,810 and 100 m successes from 6,323 to 6,326. Severe errors remained at 122.

After fixing the method, the next 3,000 rows yielded 2,662 answers, one additional answer. The 100 m and 1 km counts remained 1,888 and 43. Photon returned 2,387 answers with 1,731 within 100 m and 220 beyond 1 km. Median errors were 31 and 29 m respectively. On the 2,202 compact parcels, answers trailed by 13 (2,010 versus 2,023) with more results within 100 m (1,809 versus 1,685). These are Manitoba development samples. See [the reproduction procedure](bench/README.md).

The national 7,800-row register replay still answered all inputs with 7,752 within 100 m and six over 1 km. Literal city agreement fell from 7,790 to 7,788. Two postal queries supplied an unqualified municipality but the reference expected a qualified census subdivision. For both losses and all 1,867 label gains on previously answered Manitoba parcels, the returned coordinates and codes were identical to the prior result and the prior label remained in the evidence. The original literal metric is unchanged.

### Manitoba road labels and point bands (2026-12-30)

The repeated residential parcel replay excludes Winnipeg and Brandon. It
is a development diagnostic, with parcel reference points, not a national
estimate. See the road-label section of bench/README.md for commands.

| 35,918 queries | Answers | Address level | Within 100 m | Beyond 1 km | Median among answers |
|---|---:|---:|---:|---:|---:|
| Recovery 25 | 32,344 | 31,489 | 22,870 | 525 | 38 m |
| Recovery 28 | 32,391 | 31,536 | 22,907 | 525 | 38 m |
| Photon 1.3.0 with local import | 29,798 | 29,798 | 20,706 | 2,482 | 38 m |

The additional 47 answers comprise 17 direction, 17 route, eight road
allowance and five spacing matches. No previous answer or 100 m hit was
lost. On the 28,834 compact parcels the answer deficit against Photon
fell from 602 to 565. The new matcher returned 22,135 points within
100 m versus 20,145 for Photon. Of the 209 compact misses previously
answered by Photon within 100 m, 31 were recovered within that radius.
This last subset was selected using comparator outcomes.

The 13-region register replay retained 7,800 answers, 7,788 literal city
matches, 7,752 hits within 100 m and six errors beyond 1 km.

On a further 3,000 Manitoba development inputs selected after fixing
the rules, answers increased from 2,637 to 2,638 and hits within 100 m
from 1,919 to 1,920. Both runs had 35 errors beyond 1 km. Photon answered
2,403, with 1,747 within 100 m and 236 beyond 1 km. Median error among
answers was 31 m before, 30 m after and 29 m for Photon. The answer sets
differ. Do not extrapolate these figures to other provinces.

### Blockface street labels (2026-12-30)

Of the 178 compact misses where Photon was within 100 m, 177 had no
exact normalized locality and street pair in NRN and one had no usable
range. 162 had neither a matching NRN pair nor a matching NAR building
point street. Recovery 31 recovered 41 of the 178 within 100 m. Of
those, 33 were possessive variants, six street type changes and two
spelling changes. They are concentrated in a few streets.

Across all 35,918 repeated Manitoba inputs, answers increased by 57
to 32,448 and hits within 100 m by 41 to 22,948. Errors beyond 1 km
remained at 525. On 28,834 compact parcels, answers trailed the local
Photon import by 508 (26,498 versus 27,006) while 100 m hits led by
2,031 (22,176 versus 20,145). The AUX-MB build grew by 66,130 bytes.

On 3,000 additional development queries, answers rose from 2,657 to
2,660, with 1,897 within 100 m and 35 beyond 1 km for both methods.
Photon answered 2,386, with 1,699 within 100 m and 226 beyond 1 km.
Photon's median among answers was 30 m versus 32 m for both local
revisions. The 7,800 register replay retained all answers, 7,752 hits
within 100 m and six errors beyond 1 km.

### Thunder Bay development control (2026-12-30)

Contains information licensed under the [Open Data Licence – The Corporation of the City of Thunder Bay](https://www.thunderbay.ca/city-hall/thunder-bay-open-data/).
From 107,749 building footprints and 45,164 municipal address records,
36,745 homes met the building and address filters. The 29,971 development
references included 28,303 single-family and 1,668 multi-family buildings.
The other 6,774 remain unscored. No development reference coincided with an
Ontario ODA, NAR building or blockface point at six decimal places. Shared
upstream inputs cannot be excluded. These are local development results.

| Method | Answers | Within 100 m | Beyond 1 km | Median among answers |
|---|---:|---:|---:|---:|
| Roads only | 28,733 | 21,982 | 26 | 46 m |
| Recovery 31 | 29,911 | 26,392 | 88 | 31 m |
| Recovery 32 | 29,911 | 26,402 | 82 | 31 m |

Preferring an exact street in a legal municipality over a changed type or
inferred direction gained 14 hits within 100 m and lost four. All four
losses replaced type variants. The additional 2,000 Ontario control cases
retained 1,947 answers, gained one hit within 100 m (1,660) and lost one
error beyond 1 km (50). The controls do not establish national performance.
