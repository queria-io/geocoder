# Canadian evaluation, 2026-12-30 UTC

The index spans all 13 provinces and territories. **No national accuracy estimate is available.** The principal residential check covers part of Manitoba. It compares road estimates with interior points of assessment polygons. The second test measures spelling recovery against records already in the index.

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
