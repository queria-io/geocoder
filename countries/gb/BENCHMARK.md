# UK benchmark protocol

The initial postcode baseline below predates the local application-site evaluations at the end of this document. No national accuracy score is available.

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

## Application-site evaluation on December 29, 2026

These are local, historical application-site tests. The targets are council polygons, independent of our address registers at record level. We cannot rule out shared base mapping or use of council data by external comparators. No comparator predictions were used to select targets. A small planning site can describe a garden or an extension. The result measures distance to the site centroid. It does not measure entrance accuracy.

- Source: City of Bradford Metropolitan District Council, [householder applications](https://www.arcgis.com/home/item.html?id=eeb3ad1f520a45eea580506c8f097f3f). 30,079 records yielded 18,198 sites.
- [Nottingham City Council](https://www.arcgis.com/home/item.html?id=e86eb8d8fe7043818e0672d4aa13b149). Contains OS data © Crown copyright and database right 2026. 6,332 Q21 applications yielded 3,999 sites.
- [Bristol City Council](https://www.arcgis.com/home/item.html?id=3d58faee1240476380d30b8276142f86). 7,456 applications ending in /H yielded 5,932 sites. Report separately because residential type and boundary accuracy are uncertain.

Contains public sector information licensed under the Open Government Licence v3.0. Retain single numbers with postcodes. Require a valid single ring of 30 to 1,200 square metres in British National Grid, containing its centroid with all vertices within 30 m. This limits geometric extent only. Select one application per normalized number, street and postcode. Group positive-area overlaps before splitting within each city. Flats, named properties, rural households and non-applicants are poorly represented or absent.

Bradford development had 14,542 cases. Revision 0caac64 answered 14,538 with only a postcode. Version 1675daa found five house numbers. Four were closer and the fifth tied by rounded distance. The fraction within 25 m moved from 27.507% to 27.527%. On 3,656 confirmation cases the two versions produced identical scored outputs and no number matches. The later Copeland data covers a different area. Repeating Bradford is a regression check. Nottingham and Bristol were reserved separately.

Run the local Worker via `node --import tsx bench/sites.mjs INPUT > OUTPUT` and use the report command above. Remove only the final postcode for the second pass. Compare pgeocode 0.5.0 with the supplied postcode field using [GeoNames](https://www.geonames.org/) GB data under CC BY 4.0. It resolves outward districts and cannot parse the full address. Nominatim 5.3.3 used the same full strings in Bradford with the default import, PostgreSQL 17, PostGIS 3.5 and the West Yorkshire extract from [Geofabrik](https://download.geofabrik.de/europe/united-kingdom/england/west-yorkshire.html), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL. Local comparison only. Import used three threads and no extra postcode files. Search requested five hits. A reported number match means a matching primary number on the first result. It does not certify the street, building or unit.

|Bradford confirmation|Answers|Same first number|Median / p95 m|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|---:|
|1675daa|3,656|0|41 / 118|91.90%|0%|
|Nominatim|3,126|221|53 / 446|62.94%|2.43%|
|pgeocode|3,656|0|1,646 / 4,861|0.22%|75.74%|
|1675daa without postcode|0|0|undefined|0%|0%|
|Nominatim without postcode|3,126|222|54 / 655|61.21%|3.15%|

Thresholds use all 3,656 rows. Quantiles use answers only. A zero error count from an abstaining method does not imply accuracy. With postcodes the Worker was closer on 1,941 common answers, Nominatim on 1,145 and 40 tied. Of 221 Nominatim number matches, 202 were within 25 m and 14 exceeded 1 km. Its top-five coverage within 100 m was 68.38%. A district or unit centroid lacks the house evidence of an explicit address point. Neither distance nor coverage alone demonstrates leadership.

For [December 2025 ONS generalized council boundaries](https://www.arcgis.com/home/item.html?id=54b2a8f849f743aea669488cab415c8f), exclude references outside the expected district or within 100 m of its edge. Count an answer inside the district as correct. Among 3,613 eligible Bradford sites the Worker returned 3,613 inside, Nominatim 3,100 inside and 513 misses, and pgeocode 3,402 inside with 211 outside. All 211 outside pgeocode results are within 100 m of the generalized edge. Boundary simplification can affect this finding. This is a test of containment in one council per panel.

### Register integrity, revision 92f699a

Every one of 85,593 input records could be read from SDB with the expected source reference and coordinates. All 49,126 entries with locality labels passed the key parser round trip. A separate full test sent the 25,345 Copeland primary numbers and streets in lower case with the source town and no postcode through the local batch handler. Each yielded one number-level result with matching coordinates. This closed-world test measures lookup and serialization. It cannot establish independent residential accuracy in Copeland.

### Forward latency with street text

Local workerd and emulated R2, revision 92f699a. Use GB_DEV_PANEL with the Bradford development rows in the order of split.py. Take the first 3,000, then visit index (row × 1009) modulo 3,000. The first 300 repeat in the batch tests. Include the first request and check response shape and order. Timing covers local dispatch through JSON decoding.

|Rows per request|Requests|First ms|p50 / p95 / p99 ms|Mean process CPU ms|
|---|---:|---:|---|---:|
|1|300|40.95|7.26 / 23.14 / 29.08|8.10|
|25|120|112.01|123.84 / 281.75 / 455.65|145.00|

The process also hosts storage emulation. These figures do not establish production isolate CPU or memory compliance. No external network delay was simulated.

### Two additional city panels after the register change

Confirmation inputs for 92f699a included the following cases outside the gazetteer district. The percentage within 100 m uses all cases. Every query with a postcode returned an answer for both methods. Without postcodes the Worker returned no candidates. No regional Nominatim extract for these two cities was used.

|City|Cases|Number hits|Median / p95 m|Within 100 m|Over 1 km|Council inside / eligible|
|---|---:|---:|---:|---:|---:|---:|
|Nottingham|787|2|47 / 148|84.88%|0%|744 / 745|
|Bristol|1,200|2|36 / 97|95.75%|0%|1,162 / 1,162|

The pgeocode district baseline was within 100 m for 0% and 0.17% respectively, with medians of 2,019 m and 1,535 m. For each of the four house-number results the returned feature was within 25 m. Querying only the corresponding postal unit increased rounded distance in three cases and tied in one. The sample of four does not support extrapolation. These results leave large gaps in ordinary housing coverage and in searches without postcodes.

## Copeland register expansion, December 29, 2026

Revision 1d99583 passed the full 37,920-record API round trip including codes.uprn and coordinates. Revision 7f34dd8 also verified the 3,863 shorter name lookups and all 98,168 underlying SDB records. These are integrity checks.

A practical linking test used the [conditional planning applications](https://www.arcgis.com/home/item.html?id=75cd9acc01dc44d5a01dc8cbcd72a981) from Copeland Borough Council under OGL 3.0. Take non-null address and UPRN pairs, trim addresses, deduplicate case-insensitively by address and UPRN and submit the full strings in batches of 25. There were 3,700 rows and 2,269 pairs. Count only a first-result UPRN equal to the supplied identifier. The previous Worker encoded this value in its source record. A result without an identifier counts as no ID.

|Version|Correct|Different ID|No ID|Correct / all|Correct / IDs returned|
|---|---:|---:|---:|---:|---:|
|864b697|309|5|1,955|13.62%|98.41%|
|1d99583|456|13|1,800|20.10%|97.23%|
|7f34dd8|583|24|1,662|25.69%|96.05%|

Both datasets are maintained by the same council and may share records. The planning table was used during development of the shorter name route. It was never imported into the index. Sixty-six input labels have multiple target identifiers. A different ID is a mismatch against that record, even if another record shares the label. The extra coverage comes with more mismatches. Use the evidence field to exclude short-name matches where appropriate. These figures measure local record linkage only.

## Register label changes, December 30, 2026

On the same 2,269 development pairs, the previous Worker reproduced the previous counts on both snapshots. Disabling only the second locality lookup in the new bundle separates the effects.

|Lookup|Correct|Different ID|No ID|Correct / all|Correct / IDs returned|
|---|---:|---:|---:|---:|---:|
|Previous|583|24|1,662|25.69%|96.05%|
|Recorded ranges|589|25|1,655|25.96%|95.93%|
|Ranges and second locality|690|26|1,553|30.41%|96.37%|

These are identifier matches on same-council planning records. They do not measure independent residential or positional accuracy. The 5,643 confirmation queries across Bradford, Nottingham and Bristol gave byte-identical predictions to the prior runs both with and without postcodes. All 38,082 primary register labels and 3,863 short names returned the indexed identifier and coordinates. That check tests retrieval only.

## Built-up area lookup, December 30, 2026

Use the same previously released confirmation partitions and compare against 5dc7a0c. No application addresses or site polygons were imported. The areas are independent statistical settlement boundaries. The three cities are outside the new identifier sources. This is a repeated evaluation of site distances, not a new blind sample or an independent UPRN test.

|City|Cases|Without postcode before|Without postcode after|After within 100 m, all queries without postcode|
|---|---:|---:|---:|---:|
|Bradford|3,656|0|0|0%|
|Nottingham|787|0|1|0.13%|
|Bristol|1,200|0|2|0.17%|

Three new first results were within 100 m of the reference site centroid. All other queries without postcodes abstained. With postcodes the 5,643 output projections were byte-identical to the previous results. The independent panels cannot establish identifier accuracy. On the same-council Copeland development panel the counts remained 690 correct, 26 different identifiers and 1,553 unanswered identifiers.

The outline audit checks all 295 identifier joins against the SDB and verifies 261 forward queries that have an unambiguous built-up area. The other 34 require postcode evidence. Round trips check implementation consistency only.

## Street fallback, 2026-12-30 UTC

The independent source panel reuses 5,643 confirmation sites in Bradford, Nottingham and Bristol. It measures distance to residential application sites. It cannot establish occupant, unit, entrance or UPRN accuracy. No confirmation rows were indexed. The panel has been measured before. This is a regression comparison, not a new blind sample.

| Mode | Answers | Number matches | Within 100 m | Over 1 km | Answered median / p95 (m) |
| --- | ---: | ---: | ---: | ---: | ---: |
| No postcode, c07c704 | 3 | 3 | 3 | 0 | 5 / 11 |
| No postcode, street fallback | 4772 | 3 | 3377 | 32 | 60 / 323 |
| Full postcode, both | 5643 | 4 | 5177 | 0 | 41 / 120 |

On the same 3,656 Bradford queries without postcodes, the fallback answered 3,155 with 2,324 within 100 m, 21 over 1 km and 57 m median. Local Nominatim 5.3.3 answered 3,126 with 2,238 within 100 m, 115 over 1 km and 54 m median. Nominatim matched 222 numbers against zero here. This comparison uses the West Yorkshire extract only. OSM records remain isolated. See [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

## Council label comparison, 2026-12-30 UTC

On the original 4,149 council labels without postcodes, eba52b6 returned 1,108 answers. The register build returned 4,136, including 111 UPRN points, 4,019 postal points, one existing building and five street results. The 106 additional East Herts and Mid Devon keys returned postal points. These labels are build inputs. The figures measure lookup coverage and cannot establish out-of-sample accuracy.

Before adding the Epsom and Ewell rows, 66 of 111 queries returned street points and 45 were within 100 m of the directory point. All 111 now resolve by UPRN to the same directory used to build the index. No independent improvement in physical accuracy can be inferred from that round trip.

All predictions on the existing 5,643 residential application sites in Bradford, Bristol and Nottingham were byte-identical to eba52b6 with and without postcodes. The independent-source distance scores are unchanged. These cities do not measure accuracy within the five added councils.

## Copeland interpolation experiment

In the frozen 2023 register, 5,295 numeric residential entries were withheld. A same-parity road estimate was possible for 2,309 (43.61%). The median and p95 on those answers were 2.12 m and 11.74 m. Road-following estimates were within 10 m on 2,172 cases, compared with 2,160 for straight lines between the same endpoints. Both methods had 2,299 answers within 25 m and 2,309 within 100 m. These are unrounded projected distances. The unanswerable cases count against all-input coverage. See [method and restrictions](HOUSING.md).

## Three-city comparison, 2026-12-30 UTC

These are previously measured residential planning sites, not an unseen national sample. The references are compact application polygons represented by their centroids. Both modes use the same sites. The only input change is removal of the final postcode. Every projected GB result is byte-identical to 43bebf4. None of the new source areas is represented here.

Local Nominatim 5.3.3 used default imports of Geofabrik West Yorkshire, Bristol and Nottinghamshire respectively. No extra postcode files. Extract boundaries can affect results. © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. Only offline comparison used those data. The postal district comparator pgeocode 0.5.0 uses [GeoNames](https://www.geonames.org/) under CC BY 4.0. It cannot resolve house numbers.

Top-one distance thresholds use all inputs, including misses. Median and p95 use answers only. The number column counts house-number-level GB results or matching first numbers on Nominatim results. Neither confirms the address or dwelling. Pooled rows weight each query equally.

|Panel|Postcode|Method|Answers / total|Number|≤10m|≤25m|≤100m|Median / p95 m|>1km|
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
|Bradford|No|GB|3155 / 3656|0|0.16%|15.29%|63.57%|57 / 294|21|
|Bradford|No|Nominatim 5.3.3|3126 / 3656|222|5.36%|18.74%|61.21%|54 / 655|115|
|Bristol|No|GB|966 / 1200|2|0.17%|9.83%|52.08%|66 / 374|7|
|Bristol|No|Nominatim 5.3.3|1155 / 1200|972|74.83%|83.75%|90.83%|6 / 116|4|
|Nottingham|No|GB|651 / 787|1|0.25%|10.29%|54.38%|70 / 360|4|
|Nottingham|No|Nominatim 5.3.3|775 / 787|527|57.94%|67.47%|85.26%|8 / 263|21|
|Pooled|No|GB|4772 / 5643|3|0.18%|13.43%|59.84%|60 / 323|32|
|Pooled|No|Nominatim 5.3.3|5056 / 5643|1721|27.47%|39.36%|70.87%|32 / 447|140|
|Bradford|Yes|GB|3656 / 3656|0|10.72%|26.81%|91.9%|41 / 118|0|
|Bradford|Yes|Nominatim 5.3.3|3126 / 3656|221|5.36%|19.06%|62.94%|53 / 446|89|
|Bradford|Yes|pgeocode 0.5.0|3656 / 3656|0|0.0%|0.0%|0.22%|1646 / 4861|2769|
|Bristol|Yes|GB|1200 / 1200|2|12.92%|33.83%|95.75%|36 / 97|0|
|Bristol|Yes|Nominatim 5.3.3|1155 / 1200|972|74.92%|84.25%|92.67%|6 / 81|1|
|Bristol|Yes|pgeocode 0.5.0|1200 / 1200|0|0.0%|0.0%|0.17%|1535 / 2991|875|
|Nottingham|Yes|GB|787 / 787|2|7.5%|21.09%|84.88%|47 / 148|0|
|Nottingham|Yes|Nominatim 5.3.3|775 / 787|527|57.94%|67.85%|86.66%|8 / 180|20|
|Nottingham|Yes|pgeocode 0.5.0|787 / 787|0|0.0%|0.0%|0.0%|2019 / 3824|706|
|Pooled|Yes|GB|5643 / 5643|4|10.74%|27.5%|91.74%|41 / 120|0|
|Pooled|Yes|Nominatim 5.3.3|5056 / 5643|1720|27.49%|39.73%|72.57%|31 / 328|110|
|Pooled|Yes|pgeocode 0.5.0|5643 / 5643|0|0.0%|0.0%|0.18%|1681 / 4443|4350|
