# Evaluation protocol

Do not submit the replay panel to a remote service. Run locally after preparing the data.

    python bench/sample.py
    python bench/score.py .cache/dev.json .cache/dev-output.json

The DuckDB hash sample selects at most 200 numbered portals with a valid postcode from each province. Three variants keep original spelling, omit the postcode or add a floor and door with common abbreviations. Split entire municipalities by the first byte of SHA-256 of es-2026/ plus INE code (0–50 reserved). This tests parsing against known points. It gives no independent evidence of entrance accuracy, population representativeness or building use. Use the reserved split once after freezing. Never put raw inputs or row-level results in Git.

Predictions are an ordered array of objects with matching id and results including codes. Score each distance in metres by haversine. Median and nearest-rank percentiles condition on answers. Thresholds, wrong province, municipality and evidence rates include both denominators. Top k means the correct municipality within 100 m in the first k results. A number match describes the reported level, not validation of its location. For a genuinely independent panel, audit upstream lineage and coordinate acquisition, group parcel/building duplicates before splitting and keep the panel outside the entire build.

The optional civic smoke test (bench/public.py) calls only the six hard-coded town halls with a delay between requests. CartoCiudad documents a separate [CSV interface](https://www.idee.es/resources/documentos/Cartociudad/Instrucciones_conversor.pdf) of up to 60,000 rows. No batch uploads were made. The live find endpoint returned HTTP 204 five times and one different number on 2026-12-30 UTC. Do not use these as reference coordinates.

## Commands

From this directory, after the national build, use the same pinned dependencies for all commands.

```sh
python bench/sample.py
node_modules/.bin/tsx bench/run.ts dev
python bench/score.py .cache/dev.json .cache/dev-output.json >.cache/dev-metrics.json
python bench/errors.py .cache/dev-output.json
python bench/scenarios.py
node_modules/.bin/tsx bench/run.ts stress
python bench/score.py .cache/stress.json .cache/stress-output.json >.cache/stress-metrics.json
REGIONS=48,52 ./scripts/build.sh
node_modules/.bin/tsx bench/run.ts omitted
python bench/score.py .cache/omitted.json .cache/omitted-output.json >.cache/omitted-metrics.json
```

The small index omits the 50 other province groups. The omission panel draws ten development records each from those 50, without replacement. This severe test also removes the corresponding street evidence. For the reserved replay use check instead of dev in the run and score commands after freezing the code. The runner caches complete local files for scoring only. Do not use its process size or timing as an estimate of the Worker.

For a local profile use `PROFILE=.cache/dev.json SINGLES=100 node bench/local.mjs es 100 >.cache/profile.json` followed by `python bench/perf.py .cache/profile.json`. Substitute 0 for the final argument for the baseline. The harness picks evenly spaced development inputs, repeats the cold request and issues one POST of 25. Reported waves count non-overlapping groups of active reads. They are a proxy for serial waits. Process CPU counters are coarse and include runtime work. Sampled heap and backing storage omit native overhead. Process high-water RSS includes the entire test runtime. None is a billed CPU or peak isolate measurement.

## National build and local timing, 2026-12-30 UTC

Code 34504e5. DuckDB 2.0.1, SDB 0.22.0 and workerd 2026-12-17. Source SHA-256 8c4f6121c4493faa0d56a3f5363b372191fb97b88f7ac4d1a1d3717092742d82. All 52 province equivalents are present. Forward groups include 15,662,297 records. Reverse groups include 15,471,330 portals. 190,967 distance markers were excluded from reverse. Source counts do not imply that every dwelling is represented.

|Index|Files|Bytes|SDB build from prepared inputs|
|---|---:|---:|---:|
|Forward and completion|3|243,582,563|182.865 s|
|Reverse|3|280,551,809|182.986 s|

The following are the last local profiles. Each used 100 warm calls, one cold call and one batch. No HTTP errors occurred. Times are milliseconds. The reported CPU includes the workerd process. These are not production timings.

|Added delay per read|Cold|Second|p50|p95|p99|Mean CPU|Batch of 25 CPU|Process RSS high water (KiB)|
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|0|259|35|21|56|190|14.9|110|167,016|
|100|532|142|118|207|395|17.1|390|163,804|

The first lookup used 339,784 bytes and three reads. Warm means were 14,608 bytes and 1.47 reads, with 1.02 and 1.00 groups of overlapping requests. The second lookup used one read of 15,839 bytes. A batch used 38 reads totalling 381,605 bytes. Sampled heap plus backing storage reached 14.3 MB. Isolate peak memory has not been verified. Timings varied between runs. The previous 12 KiB run gave p95 of 36 and 510 ms with 0 and 100 ms delay respectively. A 64 KiB target used 44,623 warm bytes and 129,330 cold bytes, with p95 of 97 and 170 ms. The smaller target trades cold bytes for lower steady-state traffic. There is no demonstrated tail latency advantage under delay.

## Stress and omission

Using development inputs only, 520 per transformation, response rates were 519/520 with an inserted building label, 519/520 without municipality, 343/520 with two characters appended to the municipality, 510/520 without the address separator and 0/520 with invalid postal code 00000. Of the 519 answers without municipality, two had the wrong municipality. Omitting all local street and point data gave 0/500 answers. There is no independent road fallback. These are generated variants, not a sample of real customer inputs.

## Frozen replay, not independent accuracy

The 2026-12-30 run fixed matching at 34504e5 before opening the check split. Development included 25,287 variants. The check split included 1,942 source points across 50 province equivalents and 5,826 variants. Each source point is present in the index. Neither panel measures national residential accuracy or entrance survey error. Repeated variants are correlated. Excluding missing postcodes and irregular numbers from source selection favours cleaner data.

|Measure|All check inputs|Answered only|
|---|---:|---:|
|Response, reported number, portal and same municipality|99.846%|100%|
|Within 10, 25, 50, 100 or 250 m (same count)|98.919%|99.072%|
|Over 1 km|0.858%|0.860%|
|Wrong province or interpolation|0%|0%|
|Top 1 / 3 / 5|98.919 / 99.657 / 99.760%|99.072 / 99.811 / 99.914%|

There were 5,817 answers, nine abstentions and 50 errors over 1 km. The latter concentrated in León (13), Soria (8), Guadalajara (7) and Navarra (6). Without the postcode, 98.507% were within 100 m and 1.236% beyond 1 km. Both canonical and unit variants had 99.125% within 100 m and 0.669% beyond 1 km. Median, p90 and p95 were 0.038, 0.056 and 0.061 m. These tiny values mostly measure coordinate rounding. Multiple settlements can share an identical street and number within a municipality. Do not assume the first candidate is correct.

SHA-256 of generated JSON with the pinned dependencies:

* Development: c2e6b3ac10541d92d0ecfa5c5a8458fdf229e3e8cdd2f206ac9372595694ce22
* Check: 65df66779f689f7b7cac5c379cac405bf7e830b47a211e3dc7fd5fb9c8eda6f8

An independent comparison is still blocked by reference provenance. Catastro and several regional and local registers contribute to the index. Certificate coordinates with undocumented acquisition were also excluded. Public service responses are not ground truth.

Among the 50 check errors beyond 1 km, all 50 had multiple retrieved candidates and 45 had a point within 100 m in the top five. Debugging those addresses would consume this holdout. Use a new independent source for external validation.

## External reference intake

No source has yet cleared the external residential review. The following interface is tested with synthetic group identifiers only. Do not call this a measured benchmark until real inputs clear review.

1. Obtain the coordinates directly from an independent producer. Check the acquisition process, upstream relationships, redistribution terms, privacy, vintage and reference target. Exclude geocoder-produced coordinates. A metadata flag cannot prove independence.
2. Supply a local CSV with id, address, ine_mun, form, latitude, longitude, address_group, building and parcel. Use stable group identifiers across spelling variants, including at least one physical grouping per row. Remove contact and ownership fields before import. Keep the CSV outside source control.
3. Prepare a local JSON review containing sha256 of that CSV, HTTPS method_url, licence_url and source_url, attribution, upstream_review, method (survey, field_visit, orthophoto or building_footprint), target, crs (EPSG:4326), independence_reviewed and reuse_reviewed. Both review flags must be true. Retain review evidence with the digest.
4. Run `python bench/testsplit.py` and `python bench/independent.py REVIEW.json INPUT.csv`. Record the printed hashes. The es-sites-1 seed assigns connected components to one of five buckets. Reserve bucket zero. Keep the same snapshot and grouping for every system. Use `node_modules/.bin/tsx bench/run.ts external-dev` and score the corresponding local input and output. After freezing, repeat once with external-check. Do not give either file to the index builder.

## Build verification

A second national build on 2026-12-30 took 311.748 seconds using cached Parquet and intermediate checkpoints. Both SDB revisions and the SHA-256 digests of the SST and compressed index files matched the original build. This does not test a fresh download. Run `python scripts/audit.py` after each build and compare the resulting `.cache/receipt.json` files outside the cache.

## Single missing number experiment, 2026-12-30 UTC

This change follows the frozen results above. The check set was not reopened. Run `node_modules/.bin/tsx bench/run.ts gaps` with the national index and the original development panel. Score with `python bench/score.py .cache/gaps.json .cache/gaps-output.json`. To reproduce the baseline use the same harness with src/match.ts from fe117bd in a separate checkout. Compare the two local prediction files with `python bench/changes.py .cache/gaps.json BEFORE.json AFTER.json`.

Select canonical development inputs with a parsed positive integer and no suffix. For each query suppress the source ID and all numerically matching numbers from every retrieved street before ranking. Street keys and municipality metadata remain visible. The panel SHA-256 is a1a29a61ac51eb46082c15fff7632b6aee0dea7610c612d00400067ccd9cfc01. All 52 province equivalents occur in these 7,380 input rows. This simulated outage cannot establish accuracy on independent residential addresses.

|Metric|Street sample|Bounded midpoint with fallback|
|---|---:|---:|
|Answers|7,338|7,338|
|Confirmed numbers|0|0|
|Median error among answers|65.80 m|12.61 m|
|p95 among answers|591.98 m|442.89 m|
|Within 100 m of all inputs|63.01%|81.03%|
|Over 1 km of all inputs|210|180|

Of 4,314 first-result estimates, 4,253 were within 100 m and two exceeded 1 km. At 100 m, 1,344 changed from failure to success and 14 from success to failure. One new error exceeded 1 km. First results on all 25,287 unmasked development inputs were unchanged. When all points from 50 regions were missing, all 500 inputs still went unanswered.

## Area outage experiment, 2026-12-30 UTC

Run the national build, keep its INE index in place and run `REGIONS=48,52 node_modules/.bin/sdb build` for the separate two-region pilot. Use the existing development inputs from the protocol above, then run:

    python bench/scenarios.py
    node_modules/.bin/tsx bench/run.ts omitted
    node_modules/.bin/tsx bench/run.ts sections
    python bench/score.py .cache/omitted.json .cache/omitted-output.json
    python bench/score.py .cache/sections.json .cache/sections-output.json

The first panel uses ten canonical development queries per omitted province equivalent. The second simulates complete loss of the primary data by returning no rows for any primary key, including alias and postal keys. It uses all canonical development rows across 52 province equivalents. These panels overlap. Neither tests independent residential accuracy. Source coordinates enter scoring only. The previously frozen check panel was not reused.

|Panel|Inputs|Answers|Correct municipality|Within 100 m|Within 250 m|Over 1 km|Median among answers|
|---|---:|---:|---:|---:|---:|---:|---:|
|50 regions omitted|500|64|64|24|54|1|128.78 m|
|All primary keys unavailable|8,429|1,169|1,169|319|855|2|153.04 m|

All answers were section estimates. None confirmed a number. The original system answered zero in both scenarios. Without the envelope screen and before adding local road class aliases, the first panel had 183 answers with 86 beyond 1 km. The larger panel had 2,811 answers with 1,319 beyond 1 km. Even after screening, 30 of the 1,169 reference points fell outside the assigned polygons, including both errors over 1 km. A small section does not guarantee an accurate assignment. First results on the 25,287 ordinary development inputs were unchanged.

SHA-256 of the two input arrays, respectively:

- 2d7c64b889079f11f625505bdad9d1f09ca3b5cb33c46a2cca7686350f3cb56d
- daf2677acf45e6179ab959f2c7311e24f8b7af6452a8f2ae307ebb6b26f5a8ec

For local worker timing run `OMITTED=1 PROFILE=.cache/omitted.json SINGLES=50 node bench/local.mjs es 100` and repeat with 0 for no artificial delay. Omit OMITTED and use .cache/dev.json for routine national traffic. The pilot has a much smaller primary index.

On 50 warm local workerd outage queries, parallel lookups reduced mean read waves from 3.84 to 2.00. Both versions averaged 3.84 reads and 78,878 bytes. With 100 ms of delay per read, p50/p95 changed from 441/530 ms to 241/358 ms. Without added delay p50/p95 changed from 36/53 ms to 28/78 ms. Parallelism increased the no-delay tail and did not improve mean CPU (21.0 to 22.2 ms). These measurements are local and use a reduced primary index. The separate INE index adds 28,125,827 bytes, bringing total index storage to 552,260,199 bytes.

## Street axes and shared boundaries, 2026-12-30 UTC

Use the same two development panels as the area outage experiment, including the same IDs, ordering and masking. Preserve the prior outputs from ebbb755 locally as BEFORE.json. Run bench/run.ts with each panel after the new build. Then run `python bench/line_report.py INPUT.json BEFORE.json AFTER.json` for paired and regional aggregates. The inputs come from CartoCiudad. Administrative data may have common upstream sources. These results measure a simulated loss of the primary lookup. No frozen or independent residential panel was used.

|Panel|Queries|Answers before → after|Within 100 m before → after|Over 1 km before → after|Median among answers before → after|
|---|---:|---:|---:|---:|---:|
|50 regions omitted|500|64 → 89|24 → 48|1 → 1|128.8 → 90.5 m|
|All primary keys unavailable|8,429|1,169 → 1,485|319 → 788|2 → 2|153.0 → 91.7 m|
|Andalucía subset of 8,429|1,285|336 → 648|76 → 521|1 → 1|168.0 → 41.0 m|
|Remaining regions|7,144|833 → 837|243 → 267|1 → 1|145.3 → 143.0 m|

There were 316 new answers in the larger panel. Of those, 244 were within 100 m. Among inputs answered both times, 228 moved within 100 m and three moved beyond it. All 1,485 first municipalities matched. None were confirmed house numbers. There were 636 road samples (520 within 100 m), 66 shared boundaries (41 within 100 m) and 783 section interiors (227 within 100 m). The improvement is concentrated in Andalucía. The 6,944 abstentions remain in the denominator.

The enriched index occupied 30,869,672 bytes, up 2,743,845. The three SDB roots together occupy 555,004,044 bytes. Generation of the enriched input took 80.4 s from prepared tables and the section SDB build took 21.7 s. These times exclude acquisition and preparation of the source tables.

The ordinary 25,287 development inputs and 2,600 stress cases produced byte-identical prediction files before and after this change. On the reduced-primary outage profile (50 warm workerd queries), mean reads remained at 3.84 over two waves. Mean bytes increased from 78,878 to 80,455. Without simulated delay the new p50/p95 were 37/88 ms with 25.6 ms average CPU. With 100 ms per read they were 236/312 ms with 30.6 ms average CPU. These measurements apply to the outage profile only.

## Adjacent street sample, 2026-12-30 UTC

Repeat the missing-number protocol above at e4e3e8a and this revision. Save the first output as .cache/gaps-j.json before rerunning. Use the same national index and development inputs. These are masked source points, with no independent accuracy or holdout claim.

|Measure|Previous|Adjacent sample|
|---|---:|---:|
|Answers / 7,380|7,338|7,338|
|Confirmed numbers|0|0|
|Median among answers (m)|12.61|9.07|
|p90 / p95 among answers (m)|223.13 / 442.89|100.04 / 282.12|
|Within 10 / 25 / 50 m|3,395 / 4,467 / 5,263|3,849 / 5,385 / 6,138|
|Within 100 m|5,980 (81.03%)|6,603 (89.47%)|
|Within 250 m|6,665|6,946|
|Over 1 km|180|136|

Run `python bench/gap_report.py j gaps dev stress` after saving baseline outputs for each panel with the same suffix. Of 1,936 changed first results on gaps, 649 crossed into 100 m and 26 crossed out, including three beyond 250 m. Of 136 remaining misses over 1 km, 134 are street samples and two are midpoints. Only ten of these 136 changed. On dev (25,287) and stress (2,600), 135 and 13 rows changed lower candidates, with no changes to first results or top-3/5 hits. Sections (8,429) and omitted (500) outputs were byte-identical.

Run `PROFILE=.cache/dev.json SINGLES=50 node bench/local.mjs es 0` and repeat with 100 ms per read. Local warm p50/p95/p99 were 23/69/95 and 125/141/149 ms. Mean reads were 1.4 and 14,946 bytes in both runs. Mean sampled CPU was 16.2 and 14.2 ms. The zero-delay baseline measured 20/55/76 ms and 13 ms CPU. These short runs measure regular inputs and do not isolate time spent selecting a neighbour. No production measurements.

## Sparse numbering experiment, 2026-12-30 UTC

Use the same development-only single-number mask. At b3c7eab save outputs as .cache/PANEL-k.json for gaps, dev, stress, sections and omitted. Run the same panels at this revision. Compare with `python bench/gap_report.py k gaps dev stress` and `python bench/changes.py .cache/gaps.json .cache/gaps-k.json .cache/gaps-output.json`. The following alternatives apply only when the earlier same-parity rule yields no estimate, and require one known common postcode.

|Street sample rule|Within 100 m / 7,380|Over 1 km|p95 among answers (m)|
|---|---:|---:|---:|
|Previous|6,603|136|282.12|
|Unique consecutive record|6,648|111|236.42|
|Also allow a close pair of consecutive neighbours|6,702|105|194.22|
|Unique smallest number difference, unrestricted|6,685|99|207.92|
|Closest with range and tie guards (selected)|6,732|95|173.74|

The selected rule changed 506 first results. At 100 m, 148 entered and 19 left the threshold. At 1 km, 49 entered and eight left. There were still 7,338 answers and zero confirmed numbers. Median error was 8.97 m and p90 was 79.36 m. Counts within 10, 25, 50 and 250 m were 3,878, 5,453, 6,250 and 7,063. All four variations used the same development panel for selection. No independent or held-out accuracy is inferred.

Run `python bench/settlements.py k` and `python bench/settlements.py output` after prediction. This diagnostics-only join compares the target and the cited source portal (first endpoint for a midpoint). It uses the source settlement ID only for analysis. Nearby alternatives are counted in the target's original municipality, street name, type and postcode, excluding the target ID and number. These are opportunities in the source data, not necessarily retrievable results. Categories overlap.

Among 95 remaining errors beyond 1 km, 43 had different recorded settlement IDs, four had the same ID and 48 had missing evidence. For 56 there was another point within 100 m in the original street group. Only three had a returned top-five result within 100 m. A numerical gap greater than two occurred in 62 cases. These observations do not establish the cause of an individual error.

Of the 19 regressions from within 100 m, two went beyond 250 m and one of those went beyond 1 km. The 25,287 regular development inputs and 2,600 stress inputs changed 268 and 37 lower-candidate rows respectively, with unchanged first results and no top-3 or top-5 threshold crossings. Section-only and omitted-region results remained byte-identical. The SDB files are unchanged.

Local workerd with the same 50 regular inputs and 0 / 100 ms per read reported p50 of 20 / 121 ms, p95 of 52 / 145 ms and p99 of 59 / 221 ms. Both runs averaged 13.8 ms sampled CPU, 1.4 reads and 14,946 bytes, with zero HTTP failures. The regular panel does not isolate the missing-number path. This small sample cannot establish a production CPU improvement.

## Explicit locality replay, 2026-12-30 UTC

Use the original development panel only. Its canonical form supplies a municipality without a separate settlement field. Select 2,137 of the 7,380 numeric cases across 50 provincial prefixes with a distinct normalized settlement. Insert the recorded settlement name before the postal block. This synthetic enrichment gives the matcher extra information that may be absent in actual user input. It cannot establish independent accuracy. The old matcher (2d74b65) answered zero of the enriched inputs. The more informative control below omits the extra field on those same records.

|Input|Answers|Confirmed numbers|Within 100 m|Over 1 km|Answered p95 (m)|
|---|---:|---:|---:|---:|---:|
|Municipality|2,135|2,135|2,110|20|0.06|
|With settlement|2,135|2,135|2,134|0|0.06|
|Municipality, masked|2,125|0|1,865|48|299.89|
|With settlement, masked|2,095|0|1,918|3|153.92|

All counts refer to the same 2,137 inputs. The mask removes the original portal ID and every occurrence of the number in both street index paths. On paired answers, 72 entered and 12 left the 100 m radius. Of the 30 newly unanswered inputs, seven had been within 100 m and five beyond 1 km. No hidden ID appeared in a masked result or its interpolation endpoints.

After building, run the following in order with the existing development set.

```sh
node_modules/.bin/tsx bench/run.ts dev
node_modules/.bin/tsx bench/run.ts gaps
python bench/localities.py
for p in locality locality-gaps; do
  node_modules/.bin/tsx bench/run.ts "$p"
  python bench/score.py ".cache/$p.json" ".cache/$p-plain.json"
  python bench/score.py ".cache/$p.json" ".cache/$p-output.json"
done
python bench/locality_report.py
```

Of 43 earlier errors over 1 km with conflicting settlement IDs, five lacked a distinct label for this experiment. Among the other 38, the explicit label put 30 within 100 m, four more within 1 km, left one beyond 1 km and led to three abstentions. The original dev, stress, gaps, sections and omitted panel outputs remained byte-identical without the added label.

The locality SDB added 82,221,724 bytes to 555,004,044 bytes. It contains 5,077,141 portal references in 448,220 groups under 432,453 keys. These are references to existing source rows. They do not increase national address coverage. Generating provincial inputs took 24.7 seconds and building the index took 44.3 seconds locally.

Run `PROFILE=.cache/locality.json SINGLES=50 node bench/local.mjs es 0` and repeat with 100 ms per read. Warm local workerd p50/p95/p99 were 21/81/151 and 115/138/148 ms. Both runs averaged 1.08 reads and 10,177 bytes. Mean sampled CPU varied from 18.6 to 10.0 ms across runs, so this sample does not demonstrate a consistent CPU target or production performance. No HTTP failures occurred.

## Estimating a locality when its street is missing, 2026-12-30 UTC

Use the explicit locality development panels above. Save the previous locality-gaps output from d1c95fc as .cache/locality-gaps-m.json. Run `python bench/locality_support.py` to inspect the 30 cases where requiring locality lost an earlier answer. None retained another point on the requested street in that settlement and postcode. Four had points on other named streets. Nine had a matching INE municipality, street name and postcode, without establishing settlement identity. None matched an Andalusian axis by municipality and normalized street name.

The offline gazetteer experiment uses `python scripts/ngmep.py` and `python bench/gazetteer.py`. Requiring an unambiguous municipality, postcode and settlement yielded 1,282 candidates for 2,137 inputs. Only seven were within 100 m and 430 were beyond 1 km. No gazetteer coordinates are used in the API.

After the national build run `node_modules/.bin/tsx bench/run.ts` separately for locality, locality-gaps and locality-blind. Then run `python bench/check_extents.py`. The blind panel suppresses all direct street rows. Only per-street bounds can be read and the requested street is excluded from the estimate. The index still uses street counts for its key-size limit. These are synthetic development tests.

|Panel|Inputs|Answered|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|
|Masked number, prior|2,137|2,095|1,918|3|
|Masked number, with locality estimates|2,137|2,102|1,923|3|
|All direct streets suppressed|2,137|748|239|2|

Of seven additional answers, three came from the 30 previously lost and four from other unanswered cases. No extra house numbers or street matches were claimed. Among masked answers the median rose from 14.40 to 14.51 m and p95 from 153.92 to 154.35 m. Among the 748 blind answers the median was 142.63 m and p95 was 393.15 m. The blind panel cannot predict the frequency of missing streets in production.

Across the two masked panels we checked all 3,020 contributing endpoint references against the source after scoring. Every reference belonged to the target settlement ID and a different normalized street. This verifies selection for these inputs only. The seven additional answers included five within 100 m and none beyond 1 km. The three recovered from the earlier 30 had errors of 70, 74 and 459 m.

Generating support rows took 24.19 seconds locally. The support data cover 115,393 lookup keys and 400,898 street groups. Rebuilding the combined locality SDB took 110.22 seconds. Its size increased from 82,221,724 to 99,896,253 bytes. Total index size is 654,900,297 bytes.

For local workerd, run `python bench/extent_load.py` to substitute an invented street name, then `PROFILE=.cache/extent-load.json SINGLES=50 node bench/local.mjs es 0`. Repeat with 100 ms per read and with .cache/locality.json. The invented streets test latency only. Warm misses averaged 2.2 reads, 20,045 bytes and two sequential stages. Their p50/p95 were 25/54 and 228/322 ms, with mean CPU 13.4 and 21 ms respectively. Regular locality inputs averaged 1.06 reads, 10,274 bytes and one stage, with p50/p95 of 23/44 and 117/134 ms and mean CPU of 15 and 11.4 ms. No HTTP failures occurred. These measurements do not establish production resource limits.

## Conflicting settlement input, 2026-12-30 UTC

Use the development-only settlement panel described above. Before changing the matcher, select cases where another recorded settlement has the same municipality and postcode but a different normalized name and ID. Order alternatives by the SHA-256 of `es-swap-1/`, source ID, slash and alternative settlement ID, then label. Change only the settlement. Create a second copy using an invented suffix. Both panels contain 1,961 queries across 50 provincial prefixes. Keep the original coordinates as the intended destination. A substituted address might be a valid address in its own right. These are stress tests for detecting conflicting input, not independent accuracy estimates.

|Substituted real settlement|Previous|Grouped lookup|
|---|---:|---:|
|Answers|1,322|16|
|Within 100 m of original|10|1|
|Over 1 km from original|1,053|14|
|No answer|639|1,945|

The reduction in errors came from withholding estimates. All 16 remaining answers (15 direct numbers and one midpoint) were flagged ambiguous. No coordinates were returned for invented labels on either revision. Do not count abstentions as correct matches. The original all-settlement number mask also hides competing evidence. The additional locality-hole panel removes the source ID everywhere but removes the number only within the named settlement.

Run `python bench/swaps.py` after preparing the locality panel. With the previous Worker and index at 3021313, run `node_modules/.bin/tsx bench/run.ts swaps` and retain .cache/swaps-output.json as .cache/swaps-n.json. Preserve its locality and locality-gaps outputs with the same -n suffix. Rebuild the locality index and run the current runner for swaps, locality, locality-gaps, locality-hole and locality-blind. Run `python bench/ambiguity.py` and `python bench/swap_report.py .cache/swaps-output.json`. Only aggregate statistics should leave the cache.

With a correct settlement and only its number hidden, 2,089 of 2,137 queries received an answer, 1,913 were within 100 m and three exceeded 1 km. The old scoped index could see only the requested settlement, so its locality-gaps output is the paired control. Fourteen old answers were withheld, including eleven within 100 m. Trying both interpretations of N gained one answer within 100 m. Rejecting all estimates on conflict would have withheld 38 old answers including 35 within 100 m. Allowing guarded midpoints recovered 24 of these within 100 m. On intact locality inputs, 2,136 answered and 43 answers carried an ambiguity warning.

With numbers removed from all settlements, there were 2,103 answers and 1,924 within 100 m, each up one. The additional N interpretation also gained three answers on dev (25,287) and one on gaps (7,380). No first result changed on stress (2,600), sections (8,429) or omitted (500). All tests use the same development material. Neither stress test measures the prevalence of wrong labels in customer input.

Local workerd, 50 warm requests per cell, one 25-query batch per cell. Delay is injected per object read. CPU is a process estimate in milliseconds. The combined national indexes occupy 655,469,970 bytes.

|Panel|Delay ms|Cold / second ms|p50 / p95 / p99 ms|Mean reads / bytes / waves|Mean CPU|Batch wall / CPU ms|
|---|---:|---|---|---|---:|---|
|Missing street|0|131 / 37|27 / 54 / 90|2.22 / 21858 / 1.04|12.4|261 / 210|
|Missing street|100|500 / 146|126 / 145 / 147|2.22 / 21858 / 1|19.8|849 / 330|
|Locality|0|333 / 62|22 / 41 / 62|2.08 / 20436 / 1|15|273 / 170|
|Locality|100|450 / 153|128 / 156 / 286|2.08 / 20436 / 1|19.4|823 / 210|

At 100 ms delay the missing-street median fell from 228 to 126 ms by fetching both keys in one wave. Ordinary locality lookups rose from 117 to 128 ms and doubled the mean bytes read. No HTTP failures occurred. Maximum sampled heap plus backing storage was 12,824,192 bytes. Process peak RSS reached 150,540 KiB. Neither measure establishes production isolate memory compliance.
