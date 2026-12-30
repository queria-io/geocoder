# France evaluation, 2026-12-29 UTC

The reader and ranking were fixed at edcdb83 before scoring the reserved sample. The BAN snapshot is dated 2026-12-29. The 109 territorial exports contain 26,118,893 rows. Three files (984, 986, 989) were empty. The primary way projection excludes 958 rows lacking postal code and way. A row count is not a coverage estimate.

## Residential parcel diagnostic

There is **no verified independent national accuracy estimate**. [DVF](https://www.data.gouv.fr/datasets/demandes-de-valeurs-foncieres-geolocalisees/) uses parcel geometry, not surveyed front doors. Upstream cadastral information may overlap BAN. Transactions in the first half of 2026 exclude Alsace, Moselle and Mayotte. Recent sales, usable coordinates, numbered ways and simple parcel relationships are overrepresented. Parcel geometry and multiple dwellings on a single lot can affect distances. A different municipal code can reflect arrondissement conventions.

Use only local processing under the [DGFiP restrictions](https://www.data.gouv.fr/datasets/demandes-de-valeurs-foncieres/). Do not reidentify people, index transactions in external search engines, upload addresses to public geocoders or publish row-level files. Retain aggregate results only for reporting. The reference is never read by the index builder.

The panel keeps one residential observation per parcel where the formatted address and parcel are mutually unambiguous within the eligible rows. Split by commune, reserving SHA-256 prefixes 0, 1 and 2 of the UTF-8 string fr1/ followed by the commune code. This groups ordinary same-commune variants but cannot verify buildings spanning parcels or changed boundaries. Use deterministic parcel hash order. Of 319,278 eligible rows, 262,073 were allocated to development and 57,205 to confirmation. The confirmation sample caps each of 97 departments at 100.

|Panel|Inputs|Answers|Correct code %|Number %|Median m|Within 100 m %|Over 1 km %|
|---|---:|---:|---:|---:|---:|---:|---:|
|Reserved, capped|9,539|8,243|85.82|79.65|16|81.72|0.76|
|Development, 25 per department|2,425|2,096|86.14|80.45|15|82.43|0.48|
|Development, population weighted where available|2,500|2,215|88.08|83.12|16|84.04|0.86|
|In-index variant, ten per populated export|1,060|1,058|99.81|99.81|0|99.72|0|

Use all inputs for correct codes, house numbers and distances within a threshold. Median and over 1 km use answers. The script emits both denominators as [all, answered]. Distances follow the shared Worker approximation, rounded to meters. Top-k means at least one candidate within 100 m. The reserved result includes 7,092 houses (81.56% within 100 m) and 2,447 apartments (82.18%). Answer-only p90 and p95 are 58 and 108 m. With all queries as denominator, 25.66%, 62.56%, 76.21% and 84.48% fell within 10, 25, 50 and 250 m. Top 1/3/5 were 81.72/81.74/81.74%. The in-index variant lowercases and strips accents. It tests parsing only.

Removing a deterministic subset of communes from the departmental index for Lozère left four answers for 50 affected queries. All four codes were wrong. The same exact lookup with all communes returned 32 answers, 31 within 100 m. No road-range fallback is available. Shared postal codes are risky when coverage is incomplete.

## Reproduction

After the build, use the same Python environment, with a local redis-server executable and bench/requirements.txt for the optional comparator. The disposable server listens on a private Unix socket. Keep the panel and answers inside .cache. Run commands sequentially.

```sh
export PATH="$PWD/node_modules/.bin:$PATH"
python scripts/coverage.py
python bench/panel.py
python bench/sample.py
tsx bench/score.ts .cache/dev.json run 25
tsx bench/score.ts .cache/weighted.json run 2500
tsx bench/score.ts .cache/variant.json run 10
tsx bench/score.ts .cache/dev.json nozip 10
tsx bench/score.ts .cache/dev.json unit 10
python bench/withhold.py
python bench/compare.py 48
tsx bench/score.ts .cache/addok-48.json external 500
tsx bench/score.ts .cache/dev.json run 500 48
tsx bench/score.ts .cache/check.json run 100
```

## Local performance

```sh
PROFILE=.cache/weighted.json SINGLES=25 node bench/local.mjs fr 0
PROFILE=.cache/weighted.json SINGLES=25 node bench/local.mjs fr 100
```

The second argument adds milliseconds to each simulated object read. Measure the first request, repeat it and then use 24 more inputs. Finally request one batch of 25. All 54 requests returned HTTP 200. Linux CPU ticks cover the process. Heap plus backing store is sampled after responses. Neither is a production billing or peak isolate memory measurement.

|Added latency|Cold / repeat ms|Warm p50 / p95 / p99 ms|Mean process CPU ms|Batch elapsed / CPU ms|
|---|---|---|---:|---|
|0 ms|234 / 62|21 / 45 / 62|12.8|238 / 210|
|100 ms|868 / 250|118 / 297 / 338|14.0|1,041 / 180|

Cold reads totaled 429,575 bytes in six waves. Warm queries averaged 1.28 reads and 40,441 bytes. The largest observed heap plus backing store was 15,255,178 bytes. The process high-water mark reached 145,516 KiB. A 128 MiB isolate limit remains unverified. The jp option exercises a single fixture lookup from the same harness. It does not compare end-to-end geocoders.

SDB 0.21.0 produced 524,562,566 bytes in 166.8 seconds for the main index and 448,819,264 bytes in 126.2 seconds for auxiliary search. Timings exclude data preparation and deployment.

### Additional local diagnostics

Use Python 3.12 with the benchmark dependencies, pyogrio 0.13.0, Shapely 2.2.0 and pyproj 3.8.0. Put these three public inputs under .cache/roof and prepare the 2026 half-year file as above. Keep all transactions, query strings and output rows local.

* [DVF 2025](https://static.data.gouv.fr/resources/demandes-de-valeurs-foncieres-geolocalisees/20261020-114721/full-2025.csv.gz) as sales.gz
* [DGFiP parcels, June 2026](https://cadastre.data.gouv.fr/data/etalab-cadastre/2026-06-01/geojson/departements/69/cadastre-69-parcelles.json.gz) as cad.json.gz
* [Métropole de Lyon 2018 roofs](https://data.grandlyon.com/geoserver/metropole-de-lyon/ows?SERVICE=WFS&VERSION=2.0.0&request=GetFeature&typename=metropole-de-lyon:fpc_fond_plan_communaut.fpctoit_2018&outputFormat=shape-zip&SRSNAME=EPSG:2154) as lyon.zip

Run the commands below after building the index. The comparator uses a regional index, so it benefits from knowing the department. The country diagnostic uses up to 500 development queries per department and reuses local Addok outputs. Use a clean cache on version changes.

```sh
python bench/roofs.py
PANEL_SIZE=99999 OUTPUT=.cache/roof-addok.json python bench/compare.py 69 .cache/roof-dev.json
node_modules/.bin/tsx bench/score.ts .cache/roof-addok.json external 99999
node_modules/.bin/tsx bench/score.ts .cache/roof-dev.json run 99999
python bench/compare_all.py
node_modules/.bin/tsx bench/score.ts .cache/reference.json external 25
```

The roof diagnostic discards DVF coordinates, excludes 2026 parcels and matching addresses, and requires one substantial roof with matching parcel ID, at least 95% inside the plot. Coordinates represent the roof centroid in Lambert-93 transformed to WGS84. The dates differ and municipal mapping may share origins with BAN. This is a proxy. The 2026-12-29 run yielded 682 development and 174 reserved examples. Both implementations reached 93.26% within 100 m on development. Median errors were 14 m here and 15 m for Addok. House-level return rates were 91.50% and 91.64% respectively. The 1 km tail was worse here (1.17% versus 0.88%).

Across 25 development parcel samples from each of 97 departments, the locality and postal changes gave 2,412 responses in 2,425 attempts. The share inside 100 m rose from 82.43% to 88.25%, with 152 gains and 11 losses. The share beyond 1 km among responses rose from 0.48% to 3.52%. In the separate 50-query exact-index ablation, removing all corresponding municipality records yielded no answers, down from four incorrect municipality responses. Local workerd with the weighted development profile (25 warm singles) reached p50 43 ms, p95 365 ms and mean process CPU 52.4 ms during other local calculations. This misses the performance target.

### Independent survey coordinates

Run `bash bench/survey.sh 55` from this directory with both dependency sets and a local redis-server. The script builds two regional indexes from the **same June 7, 2023 BAN archive** in a separate working directory. It omits the recent postal, seat and rename sources. [Métropole de Lyon LiDAR](https://www.data.gouv.fr/datasets/nuage-de-points-lidar-2023-de-la-metropole-de-lyon) was flown from July 2023 through September 2024 using a Riegl VQ-780 II-S. These returns postdate the indexed positions. The publisher reports horizontal accuracy of 20 cm for measurements. Address assignment and centroid errors are additional. Credit Métropole de Lyon and CRAIG, survey 2023–24, Licence Ouverte 2.0.

The closed join uses 2022–24 DVF residential addresses and parcel keys, omitting coordinates, prices and owners. Exclude ambiguous address–parcel links and any parcel or exact municipality/address pair in 2025–26 sales. Commune-level splitting uses the same SHA-256 rule as the other panels. The 2026 cadastral boundary assigns returns to a parcel. Names and boundaries may still share administrative origins with BAN. Only the measured coordinates have demonstrated temporal independence.

Use class 6 in EPSG:3946, accumulating at least two returns per 0.5 m cell. Close small gaps and require one connected component contributing at least 20 m², with at least 40 m² from the selected component. Check that its clipped centroid falls inside both the plot and the component. Report components at least 95% contained as a separate subset. The others measure a parcel-clipped building area. Attached structures, several dwellings in one building, plot changes and differences from the entrance can bias errors. These are local diagnostics, with no national weighting.

Select the three tiles with most eligible plots, then prioritize the most detached houses. The initial dense tiles had no qualifying isolated components, so report them separately. The seven-tile pilot used 204 development queries (19 isolated) and reserved 94. The early reader and regional Addok both placed 203 within 100 m with median 9 m. The reserve is excluded from development. Input digests, per-tile retrieval receipts and split digests stay local. Cached tiles store counts instead of complete point clouds.

### Fiscal aliases and subdivision labels

On the fixed development sample of 2,425 addresses, exact fiscal aliases increased the 100 m share from 88.87% to 89.32%. A high-priority partial label match increased it to 89.57% but displaced a house match in the separate Corsican test. With low priority, the result is 89.44% (17 m median, 3.13% over 1 km) with all queries answered and 87.09% returning an address point. A base number with a missing suffix is counted as a point and flagged in the response. Audit this separately with `python bench/audit.py .cache/reference.json .cache/reader.json` using paired, equally sized files. Use `python bench/paired_report.py .cache/reference.json .cache/reader.json 25` for matched changes and a percentile interval based on 2,000 resamples of municipalities. These intervals describe sample variability, without correction for tuning.

### Frozen survey results

With the first 55 tiles, run `python bench/frozen.py` **once** after fixing the reader to evaluate the reserve. All subsequent work leaves that panel sealed. The December 29, 2026 UTC run of d70996e yielded 869 development cases in 27 municipalities and 217 reserve cases in six. On the reserve both answered every query in the right municipality. The reader reached 214/217 within 100 m versus 215/217 for regional Addok. Median errors were 10 m and neither exceeded 1 km. Only 28 cases had isolated components. Both placed those 28 within 100 m. The reader and reference each placed 78/80 houses within 100 m. For apartments the counts were 136/137 and 137/137.

The development panel exposed a temporal mismatch. All 34 omissions involved a merger after the 2023 snapshot. Applying [INSEE COG 2026 municipality events](https://www.insee.fr/fr/statistiques/fichier/8740222/v_mvt_commune_2026.csv) to both indexes updates administrative labels and codes without changing coordinates. This is a separate experiment. On development the reader improved from 819 to 853 within 100 m, versus 849 for Addok with either source. Both achieved median 11 m. The municipality-resampled 95% interval for the reader's gain included zero.

For a fresh test, exclude all municipalities even considered in the first 55 tiles, keep only the original reserve stratum, select 30 tiles with the most remaining eligible plots and the next 30 prioritizing houses. The build uses the same archive and the same projected names for both engines. Run the test after freezing the projection.

```sh
python bench/early.py --bridge
python bench/lidar.py 60 --additional
python bench/frozen.py --bridge
```

The two panels measure different samples. Do not subtract their hit rates to estimate the effect of updating administrative labels.

### December 30, 2026 UTC comparison

The additional LiDAR panel used **330 previously unseen addresses from 15 other municipalities**. Both regional builds used the pre-survey coordinates, with the same INSEE name and code changes. This experiment used the d70996e matching rules with the administrative projection documented above. It preceded the final spelling fallback. Neither survey reserve was used to design that fallback.

| Within 100 m | Reader | Addok |
| --- | ---: | ---: |
| Houses | 262/285 | 260/285 |
| Apartments | 41/45 | 42/45 |
| Isolated components, both kinds | 146/160 | 146/160 |
| All | 303/330 | 302/330 |

Both answered 330, got every municipality right, returned 298 address points and had a median of 17 m. The reader had zero errors over 1 km versus two. The 95% municipality bootstrap interval for the 100 m difference spans −0.72 to +1.33 percentage points. The one-case margin and the earlier one-case deficit leave the independent comparison inconclusive.

#### Larger development panel

With the nationwide SDB index and a **regional** Addok index for each department, the first 500 eligible development cases per department gave 47,701 queries over 97 departments. This panel uses DVF parcel coordinates. It overrepresents small departments and shares fiscal names with TOPO. The figures describe a development panel, with no population weighting or claim of independent national accuracy.

```sh
python bench/compare_all.py
node_modules/.bin/tsx bench/score.ts .cache/reference.json external 500 > .cache/reference-metrics.json
OUT=.cache/reader.json node_modules/.bin/tsx bench/score.ts .cache/dev.json run 500 > .cache/reader-metrics.json
python bench/regional.py .cache/reference-metrics.json .cache/reader-metrics.json
python bench/paired_report.py .cache/reference.json .cache/reader.json 500
python bench/audit.py .cache/reference.json .cache/reader.json
```

| Metric | Reader | Addok |
| --- | ---: | ---: |
| Responses | 47,681 | 47,657 |
| Correct municipality, all queries | 99.96% | 99.38% |
| Address point returned | 86.86% | 86.75% |
| Median / p95 of responses | 17 / 396 m | 17 / 479 m |
| Within 100 m, all queries | 42,717 (89.55%) | 42,442 (88.98%) |
| Within 100 m, responses | 89.59% | 89.06% |
| Over 1 km, responses | 1,398 (2.93%) | 1,709 (3.59%) |

An address point describes the returned level. In 415 reader results the requested suffix was unresolved. The comparator does not expose a comparable suffix flag. Within 100 m, 613 cases favored the reader, 338 favored Addok, and 46,750 had the same threshold outcome. The municipality bootstrap interval for the difference was +0.43 to +0.72 percentage points. The reader led in 62 departments, tied in 16 and trailed in 19. Of 338 losses, 186 were municipality fallbacks and 71 had a closer candidate within 100 m. The final correction recovered 42 missed queries with a unique postal-area municipality alias or spelling and a house point. On the smaller 2,425-case panel the change was neutral.

For 100 warm singles using the local weighted profile with zero simulated latency, p50 was 12 ms and p95 was 61 ms. Mean process CPU was 15.4 ms. Adding 100 ms per read produced p50 118 ms and p95 652 ms. No HTTP failures occurred. These measurements exclude real object storage and do not establish deployed CPU or memory compliance.

### Regional residential tests

Fetch the transaction inputs listed in survey_sources.py, then run
`python bench/regional_sources.py` and `python bench/regional_plots.py 974 971 53 61 08`.
Keep all records local. The 2024–25 transactions supply housing class, address
and parcel link, never coordinates. Exclude parcels and addresses also sold in
2022–23 or the 2026 sample. Use the June 2026 DGFiP cadastral building centroid
only for one building of at least 40 m² fully covered by the parcel, with no
second intersection of 20 m² or more. Check area in a local metric CRS.
The small-town flag uses population below 2,500 from the LO 2.0 municipal
flight coverage table. No flight coordinates are used.
Report separately the buildings entered after July 1, 2023 with no building
intersecting that plot in the July snapshot. This date concerns registration,
not construction. Cadastral and address records may have common ancestors.
These are diagnostics, not independent survey scores.

Use `python bench/early.py --regions --bridge` for the June 7, 2023 BAN reader.
The same municipal history updates apply to both engines. Use the existing
municipality hash split. With Redis and Addok available locally, run
`python bench/regional_compare.py dev REPORT_FOLDER`, then use check only after
freezing. Keep the source hashes and aggregate reports outside this repository.
Use a clean cache for a different release or reference build.

A separate external panel uses [Brest Métropole roof prints](https://geo.brest-metropole.fr/arcgis/rest/services/public/GPB_D3D/MapServer/1011004)
(LO 2.0, SIG / Brest métropole, aerial photogrammetry). Run bench/brest.py,
then regional_plots.py 29, early.py --brest --bridge and regional_compare.py
brest REPORT_FOLDER. Reserve every matched 2022–25 transaction for testing.
Exclude overlaps with the 2026 sample. Require one contiguous roof with at
least 95% of its area inside the parcel and its uncut centroid inside both.
The survey is independent of address matching. Capture dates by building
are unknown. Parcel selection and administrative names can still be shared.
Do not pool with cadastral tests or interpret a roof center as an entrance.

### Frozen reader changes

A missing house may receive a linear estimate only between two unique integer
observations of the requested parity. Exclude numbers at or above 5,000 from
this heuristic because large fiscal numbers need not reflect street order.
Cap the bracket at 40 numbers and 250 metres to avoid crossing long gaps.
The match stays at street level. The coordinate level is interpolation and
the source lists both bounding rows. These are straight chords, not road lines.
For a merged municipality, search up to three alternate postal directories
only after a local miss and require a single house match in the same municipality.

The primary SDB uses an 8 KiB compressed block target. Individual large rows,
adjacent blocks and the cold index can exceed that size. The locality index targets 4 KiB and the grid and postal directory
keep their original settings. Finish a full build with the primary table.
Compare warm workerd CPU over all 100 singles, including the repeated first
request. Record cold requests and the 25-address batch separately.

### New Lyon tiles after the model freeze

Use `python bench/lidar.py 60 --reserve --stage` then
`python bench/lidar.py 60 --reserve` and
`python bench/regional_compare.py reserve REPORT_FOLDER` with the bridged
pre-survey build. The first step is optional. It stages raw files, with
up to four transfers and at least 1.4 seconds between request starts.
The second step decodes one tile at a time and retains receipts.
Exclude all 55 initial tiles and all 60 additional tiles before selection.
Use only the original held-out municipality stratum, ranking remaining
tiles by eligible sale count, then tile identifier. A municipality can
recur across test rounds. Reject an address already evaluated. Report
this sample separately. Density-based selection is not population sampling.

The final reader defers locality and municipal seat lookups when a street
answer is sufficient. To verify this optimization, compare the entire
ordered output of bench/score.ts with the preceding revision on the same
development sample, including all candidates and source metadata.

Use `python bench/survey_summary.py REPORT_FOLDER BREST_TAG RESERVE_TAG`
for an exploratory pooled comparison and sensitivity to housing class and
roof isolation. Do not include the earlier test tiles. Treat municipalities
as clusters and keep the per-city-region results. A positive pooled interval
cannot establish superiority in rural France or overseas departments.

### Missing unsuffixed numbers

[Addok](https://github.com/addok/addok/blob/f2cd74bd39194da5b60478a27f61bbd8f7588893/addok/helpers/results.py)
distinguishes an actual house match from the enclosing street.
[Pelias interpolation](https://github.com/pelias/interpolation/blob/ded41cc9d0ddc0fc6e4a6f7b4da9ebedc15a503e/api/search.js)
checks the same numeric base before interpolation. Here a request for a
missing unsuffixed number below 5000 first looks for BAN points sharing the
same number on the selected street. Use their mean only when each point
lies within 50 m of it, limiting dispersion to half the 100 m evaluation
radius. A single suffix is allowed. This is a street estimate, with
`source.suffix_rows` identifying the supporting observations, never a
specific house ID. No external address data or additional index is needed.

Use `python bench/suffix_audit.py BEFORE AFTER` on paired score.ts outputs
to separate single and multiple suffixes and report threshold crossings.

### Settlement observations in seven departments

Reserve the entire new panel until the reader is frozen. Use 100 m top-one
success over all queries and a paired municipality bootstrap. A positive
95% interval is evidence for this sample only. Also report coverage,
subgroups, long errors and separate before/after comparisons.

1. Fetch the existing 2022–26 DVF files listed in survey_sources.py and
   the municipal population file used by regional_sources.py. Run
   `python bench/earth_sources.py`, then `python bench/settlement.py`.
   Credit DLR/EOC, [World Settlement Footprint 2019 v1](https://geoservice.dlr.de/eoc/ogc/stac/v1/collections/WSF_2019)
   ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). The settlement
   mask comes from multitemporal Sentinel-1 and Sentinel-2 imagery. It is
   a nominal 10 m settlement product, not a survey of individual entrances.
2. Run `python bench/earth_panel.py`. Join 2022–25 residential sales to the
   June 2026 DGFiP cadastral parcels. Never read transaction coordinates.
   Require one address and housing class per plot, one plot per address,
   no parcel or address in the 2026 sample, and one substantial building
   recorded before 2019 and entirely inside the parcel. Remove ambiguous
   intersections. All records and coordinates stay local.
3. The primary group (whole) takes the uncut mean of an eight-connected
   settlement component at most 11 pixels across either axis. It must
   avoid the window boundary and its center must fall inside the selected
   building. The building acts as a filter. Secondary groups use the sole
   settled pixel in the plot (single), or the mean of pixels in the building
   (clipped). Do not pool those groups as independent survey truth. Small
   means recorded population below 2,500. Report unknown populations separately.
   All groups can share administrative names and parcel lineage with BAN.
   This procedure selects compact settlements with stable boundaries.
4. Run `python bench/early.py --earth --bridge` and
   `python bench/earth_compare.py REPORT_FOLDER` from countries/fr in the
   repository with history. Use the same June 2023 BAN and municipal events
   in the three reader revisions and department-local Addok. Keep the
   transaction and satellite files out of index construction. Use a clean
   cache for a different release. Keep all raw result files private.
5. Separately select the next 40 Lyon tiles beyond the previous 60 reserve
   tiles using `python bench/lidar.py 40 --reserve --extension --stage`,
   then repeat without --stage. Run `python bench/earth_compare.py OTHER_FOLDER --extension`
   using the existing bridged Lyon reader. Reject any previously evaluated
   input. This sample uses post-index airborne returns, not satellite pixels.

For a second geographic test, set `export FR_REPLICATION=1` for steps 1–4.
Use a separate report directory. This selects departments 46, 15, 12, 87,
16, 971 and 974 in an isolated cache. For 971 and 974 take 2022–23 sales
only. The earlier regional panel excluded all 2022–23 parcels and addresses
before drawing 2024–25 sales. Keep its dev and check files to verify
disjointness at scoring time. Unset FR_REPLICATION for the first panel.
Run `python bench/earth_errors.py > REPORT_FOLDER/errors.json` after
each run. Use `python bench/earth_sensitivity.py FIRST/errors.json SECOND/errors.json`
to inspect equal department weights, leave-one-out estimates and resampling
by department. These are exploratory checks on geographic concentration.
The comparison covers selected departments and cannot estimate national
performance without a defensible sampling design.

The street fallback expands French road and title abbreviations in
candidate signatures only. See the [Addok French synonyms](https://github.com/addok/addok-fr/blob/5b0ad17/addok_fr/resources/synonyms.txt)
for related examples. Where no number, suffix cluster or interpolation is
available, temper the point mean with the coordinate median for streets
with at least three observations and at most 250 m between both estimates.
The response keeps its original precision level.

After both panels finish, run `python bench/earth_pool.py SUMMARY_FOLDER`
for descriptive pooled municipality intervals. The "other" group excludes
Dordogne as a post-hoc sensitivity test after the first run. Report the
second panel on its own, even if it disagrees with the first.

### Transfer to additional municipalities and earlier sales

Keep the check addresses out of parameter selection. The reference reader
is revision 5640a74. Run the following from the country directory with
the existing source caches, Addok environment, Redis and Git history.
Use separate report directories. Keep all intermediate answers local.
The 100 m denominator includes unanswered requests. Report differences
with paired municipality bootstrap intervals. Report the whole component
subset separately from cadastral proxies.

* Set `FR_RURAL=1` for earth_sources.py, settlement.py and earth_panel.py
  with FR_REPLICATION unset. This selects 2022–23 in 08, 53 and 61. Prior
  regional experiments excluded these sales by parcel and address.
  Unset FR_RURAL and use `python bench/transfer.py rural REPORTS` with the
  regional June 2023 BAN index. This comparison uses the prebuilt regional
  index and checks the previous regional dev and check files.
* Run `python bench/transfer.py overseas REPORTS` with the national index
  and the original panel.py split. Skip the first 100 check cases per
  department used by the initial benchmark. Treat the remaining 2026
  DVF coordinates as a parcel diagnostic only.
* For the older overseas sample, download
  [DVF 2021 H2](https://static.data.gouv.fr/resources/demandes-de-valeurs-foncieres-geolocalisees/20261020-113024/full-2021-s2.csv.gz)
  (DGFiP, Licence Ouverte 2.0) to `.cache/islands/sales.gz`. Run
  `python bench/earth_panel.py --older` with FR_REPLICATION first set
  to 0, then 1. Use the original satellite, plot and building caches.
  Exclude every parcel or municipality/address pair present in eligible
  2022–26 sales. Run `python bench/transfer.py islands REPORTS` with
  the national index. The folder name includes French Guiana.
* Use a clean cache for different input releases. The optional
  `--reference-only` flag prepares department-local Addok results ahead
  of reader scoring. The complete run verifies their input order.

A missing number without a suffix group or a same-side interpolation
may use the mean of two to eight distinct nearby numbers within four
of the request. At least one must be within two, and all must be within
60 m of their mean. The response retains street precision and reports
the contributing rows. Only plain numbers below 5000 are eligible.

The overseas and older samples revealed a country suffix parsing error.
Treat both subsequent runs as diagnostic replays. For a separate check,
repeat the two older extractions with `--older --footprints` and run
`python bench/transfer.py footprints REPORTS`. This selects the unscored
remainder with a single qualifying building and an interior footprint
centroid. It allows later cadastral records and excludes every home
accepted by the satellite procedure. A cadastral centroid is a proxy,
and the building may postdate the sale. The script rejects previous
queries. Report this group separately from independent observations.

### Overseas coverage and code changes

DVF department 971 can include Saint-Martin and Saint-Barthélemy. For
the national index, include BAN 977 and 978 alongside 971 in Addok.
Do not use older 971-only references for these queries. If either file
is absent, the comparison fails on affected inputs. The benchmark uses
the following INSEE COG 2026 correspondence, with raw codes retained
in all inputs, outputs and the separate raw_commune metric.

| Historical commune through February 2007 | Current COM code | Name |
| --- | --- | --- |
| 97123 | 97701 | Saint-Barthélemy |
| 97127 | 97801 | Saint-Martin |

See INSEE [historical communes](https://www.insee.fr/fr/statistiques/fichier/8740222/v_commune_depuis_1943.csv)
and [overseas subdivisions](https://www.insee.fr/fr/statistiques/fichier/8740222/v_commune_comer_2026.csv).
This correspondence affects only municipality scoring. Distances are
always measured on the original coordinates. To refresh the four
previous comparisons, use `python bench/territories.py REPORTS` with
the three transfer caches, .cache/reference.json and the 500-per-area
national reader output .cache/rFast.json. Start with an empty
.cache/surveyS directory when the BAN release changes. The script
reruns 971 against the expanded area and checks every paired input.

### Additional overseas observations

Use `python bench/worldcover.py` to download the 2021 v200 map from
[VITO on AWS](https://registry.opendata.aws/esa-worldcover-vito/).
© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel
data (2021) processed by ESA WorldCover consortium.
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Use the same two source caches as the first settlement experiments.
Run `python bench/earth_panel.py --worldcover` twice with FR_REPLICATION
set to 0 and 1, respectively, then `python bench/transfer.py worldcover REPORTS`.
Keep FR_RURAL unset. This excludes previous settlement inputs and
requires a cadastral building recorded before 2021. Use class 50
(built-up) with the same 41 by 41 window and component rules as above.
The whole-component subset is reported separately. The class is a
10 m land-cover observation and does not certify a roof or entrance.
Both satellite products use Sentinel imagery. Parcel linkage and
cadastral selection limit independence even for disjoint households.

### Saint-Martin subdivision diagnostic

Use the replication cache from the settlement runs, including the
2021 H2 sale extract, the 971 parcel file and previous regional,
settlement and footprint exclusions. Run `python bench/island_panel.py`
for 2022–25, then repeat with `--reserve` for 2021 H2. Each cohort
excludes parcels and queries from the other and from 2026. Require a
unique plot, address and housing type and an interior parcel centroid.
The area range is 60–5,000 square metres. These are cadastral proxies.
Keep the development, check and earlier-period results separate.
The first split hashes the label remaining after removing the first
number token and the postal suffix. The earlier period can share street
names but does not reuse the same parcel or query.

Run `python bench/island_compare.py REPORTS` with the national index,
Git history and the Addok environment used for the transfer tests.
The script runs the previous reader (4c0a025), current reader and
department-local Addok including BAN 977 and 978. It resamples fiscal
labels within the single commune, with 2,000 draws. Compare distances
within 100, 250 and 1,000 m and report coverage separately. Do not infer
population-wide performance from these small clustered samples.

For postal code 97150, an explicit subdivision or residence prefix
may be followed by a development name and a district. When there is
one verified district suffix in commune 97801, retain exact aliases
and close spelling matches, but prefer locality precision to a weak
street similarity match. A district centroid is never an entrance.

### Four overseas departments and a new roof sample

After preparing the regional, replication, settlement, island, footprint
and WorldCover inputs, run `python bench/overseas_panel.py`. Use the
2022–25 sales with one residential type and a one-to-one parcel/address
relationship. Exclude overlapping eligible 2021 H2 and 2026 sales, then
drop previous panel queries. The target is the interior centroid of a
compact parcel. This diagnostic shares cadastral lineage with the index.
It does not establish building or entrance accuracy. Split by municipality
and fiscal street label before scoring. Keep the check file sealed while
choosing rules. With local Redis available, run from the country directory:

```sh
set -e
for dep in 971 972 973 974; do
  OUTPUT=.cache/u/ref-$dep.json PANEL_SIZE=99999 python bench/compare.py "$dep" .cache/u/check.json
done
python - <<'PY'
import json
from pathlib import Path
root = Path(".cache/u")
rows = [r for d in ("971", "972", "973", "974")
        for r in json.loads((root / f"ref-{d}.json").read_text())]
if [{k:v for k,v in r.items() if k != "answers"} for r in rows] != json.loads((root / "check.json").read_text()):
    raise ValueError("Unpaired inputs")
(root / "reference.json").write_text(json.dumps(rows))
PY
node_modules/.bin/tsx bench/score.ts .cache/u/reference.json external 99999
OUT=.cache/u/check-final.json node_modules/.bin/tsx bench/score.ts .cache/u/check.json run 99999
python bench/paired_report.py .cache/u/reference.json .cache/u/check-final.json 99999
python bench/audit.py .cache/u/reference.json .cache/u/check-final.json
```

Across postal prefixes 971–974 a unique district can also supply a
locality when no road is recovered. If the remaining development label
matches a road exactly after abbreviation expansion, require one house
with a matching suffix in the same municipality within 1 km of the
district center. Keep the full-label search first.

For the next 20 Lyon tiles after the 40-tile extension, run
`python bench/lidar.py 20 --reserve --extension --continuation --stage`
once, then repeat without `--stage`. Run
`python bench/earth_compare.py REPORT_FOLDER --continuation` with the
same archived index as the extension. Report this sample separately.
The airborne measurements locate roofs, while cadastral plots associate
them with sales. Multiple tiles may belong to the same municipality.

### Small municipalities in Ain

Use [CRAIG LiDARAURA 2021](https://www.data.gouv.fr/api/1/datasets/6932214b98d2031ba60f7ed3/)
under Licence Ouverte 2.0. The acquisition predates the sales and some
buildings may have changed. Place the published tile GeoPackage
`TA_LiDAR_2021_LiDAR_L93.gpkg` in `.cache/ain/tiles.gpkg` and the June 2026
Etalab department 01 parcel GeoJSON gzip in `.cache/ain/cad.gz`. Use the
same DVF inputs as Lyon and the municipal population file from the
settlement benchmark (see `bench/regional_sources.py`). Keep all samples outside the index.

Run `python bench/lidar_plots.py --ain` followed by
`python bench/lidar.py 15 --ain`. Tiles use Lambert-93 northwest corners.
Choose the 15 most populated eligible tiles by distinct input count
before reading returns. Restrict to municipalities with positive recorded
population below 2,500 and retain only roofs with at least 95% of the
connected component in one parcel. Compare both readers on current BAN
rather than pooling this test with the historical Lyon benchmark.

```sh
OUTPUT=.cache/ain/reference.json PANEL_SIZE=99999 python bench/compare.py 01 .cache/ain/check.json
node_modules/.bin/tsx bench/score.ts .cache/ain/reference.json external 99999
OUT=.cache/ain/current.json node_modules/.bin/tsx bench/score.ts .cache/ain/check.json run 99999
python bench/paired_report.py .cache/ain/reference.json .cache/ain/current.json 99999
```

For an offline availability audit only, save the development run with
`OUT=.cache/u/dev-locked.json node_modules/.bin/tsx bench/score.ts .cache/u/dev.json run 99999`
and run `python bench/number_coverage.py`. Among first-choice misses it
counts BAN points with the same base number and municipality near the
parcel target. A nearby number can belong to a different road. Never feed
these target-dependent counts or coordinates into the reader.

The municipality name directory covers the entire country. When a
municipality is already identified under a 971–974 postal prefix, restrict
alternate codes to that prefix before applying the search cap.
Unrelated namesakes can otherwise exhaust the cap. This change follows
inspection of the first overseas aggregate results. Report later runs
on those same inputs as regression checks only.

### New municipalities in Ain

From the same ranked Ain plan, reserve all municipalities in the first
15 tiles, including those without usable roofs. From the remaining tiles
take the first 20 that contain none of these municipalities. Run the
following commands with the same count to separate development and testing:

```sh
python bench/lidar.py 20 --ain --diagnostic
python bench/lidar.py 20 --ain --fresh --stage
python bench/lidar.py 20 --ain --fresh
```

The diagnostic uses interior parcel centroids outside both sets of
municipalities. Use it only for development. The fresh test retains the
class-6 roof isolation checks. Run the Ain comparison above with
`fresh.json` instead of `check.json` and distinct output paths. Report
each sample separately. Repeat tests on the first 15 tiles are regression
checks. The new test uses independently measured roof positions but
relies on administrative records for the address-to-parcel association.

### Allier airborne transfer check

Use the same CRAIG 2021 tile catalogue and DVF releases as for Ain.
Place the June 2026 Licence Ouverte 2.0
[Etalab parcels for Allier](https://cadastre.data.gouv.fr/data/etalab-cadastre/2026-06-01/geojson/departements/03/cadastre-03-parcelles.json.gz)
in `.cache/allier/cad.gz`. Select department 03 without the small-town
population filter. Exclude this department when developing the rules.
Freeze the 20 highest-count eligible tiles before inspecting roof
returns. Use the same single-component and 95% isolation requirements.
Do not interpret this dense-tile subset as representative of Allier.

```sh
python bench/lidar_plots.py --allier
python bench/lidar.py 20 --allier --stage
python bench/lidar.py 20 --allier
OUTPUT=.cache/allier/reference.json PANEL_SIZE=99999 python bench/compare.py 03 .cache/allier/check.json
node_modules/.bin/tsx bench/score.ts .cache/allier/reference.json external 99999
OUT=.cache/allier/reader.json node_modules/.bin/tsx bench/score.ts .cache/allier/check.json run 99999
python bench/paired_report.py .cache/allier/reference.json .cache/allier/reader.json 99999
```

Check first-choice hits within 100 m, retaining missing results in
the denominator. Keep the four-department overseas regression separate
from this airborne test. A tie on a small sample with no misses gives
little information about harder cases.

### Concentrated postal retry workload

For a separate stress profile, take the four-department development set
in its original order. Select cases that changed from municipality to
address between revisions 3c4d0af and 15a889a. Store the 26 inputs in a
private JSON array in the same format as the development set. This
deliberately concentrates difficult queries in one region. It measures
repeated directory access, not nationwide traffic or accuracy.

Run `PROFILE=.cache/w/stress.json SINGLES=26 node bench/local.mjs fr 0`
in a new process for each trial. Repeat with a 100 ms delay. The first
call is reported separately. The measured batch reuses the first 25
inputs after the individual calls. Compare complete candidate arrays
before and after caching, including ordering and evidence fields.

Run `node_modules/.bin/tsx --test bench/reader.test.ts` with the local
national SDB snapshot to check concurrent reads, bucket isolation,
partial cache hits and recovery from a failed read.

The street and postal tables must be built from the same BAN snapshot.
A warm directory can suppress an absent street lookup. Before releasing
a snapshot, verify that both normalizers agree on every road label:

```sh
set -e
python - <<'PY'
from pathlib import Path
import duckdb
db = duckdb.connect(config={"threads":1,"memory_limit":"1GB"})
db.execute(Path("macros/keys.sql").read_text())
db.execute("""copy (
  select json_extract_string(v,'$[0]') as label,
         norm(json_extract_string(v,'$[0]')) as expected
  from '.cache/aux.parquet' where k like 'p/%'
) to '.cache/labels.ndjson' (format json)""")
PY
node_modules/.bin/tsx bench/verify_labels.ts < .cache/labels.ndjson
```

### Loire airborne check

Use the same CRAIG catalogue, fiscal exclusions and isolation rules as for
Allier. Store the June 2026 Licence Ouverte 2.0
[Etalab parcels for Loire](https://cadastre.data.gouv.fr/data/etalab-cadastre/2026-06-01/geojson/departements/42/cadastre-42-parcelles.json.gz)
in `.cache/loire/cad.gz`. Flag a fiscal number of at least 5000 or a
whole token LOT, RES, HAM, DOM, CITE or LD anywhere in the address.
Select all 51 tiles with any flagged plot before inspecting point clouds.
Keep unflagged plots in those tiles as a separate stratum. The flag is a
text heuristic, and can also match a town name. This deliberately biased
sample cannot estimate departmental accuracy. Coordinates are roof
proxies. Parcel attribution still depends on fiscal records.

```sh
python bench/lidar_plots.py --loire
python bench/lidar.py 51 --loire --stage
python bench/lidar.py 51 --loire
OUTPUT=.cache/loire/reference.json PANEL_SIZE=99999 python bench/compare.py 42 .cache/loire/check.json
node_modules/.bin/tsx bench/score.ts .cache/loire/reference.json external 99999
OUT=.cache/loire/reader.json node_modules/.bin/tsx bench/score.ts .cache/loire/check.json run 99999
python bench/paired_report.py .cache/loire/reference.json .cache/loire/reader.json 99999
```

### Dispersed first-batch test

Pass the national and overseas development panels in that order. The
sampler uses only department, municipality and input text. It excludes
Loire and interleaves 25 high numbers, 25 common abbreviations, 25
other mainland inputs and 25 overseas inputs across distinct towns.
Keep all input files local. Repeat each lag in fresh processes.

```sh
python bench/mixed.py "$NATIONAL_DEV" "$OVERSEAS_DEV" .cache/mixed.json
for lag in 0 100; do
  COLD_BATCH=1 PROFILE=.cache/mixed.json SINGLES=100 node bench/local.mjs fr "$lag" > ".cache/mixed-$lag.txt"
done
python bench/performance.py .cache/mixed-*.txt
```

With COLD_BATCH=1 the first request contains 25 addresses, followed by
100 individual requests and the same batch again. The final column of
performance.py reports first-request process CPU in milliseconds.

When testing missing postcodes, use `bench/score.ts PANEL nozip 50` for
the first 50 rows per department. For paired external scoring, remove
the same five-digit token from a local copy of each input before passing
that copy to both engines. Preserve the original coordinates. A directory
retry is allowed only after a direct miss with a number and exactly one
town/postcode plan. It must return one house, including any requested
suffix. This does not resolve ambiguous town names.

### High fiscal numbers and Puy-de-Dôme

Use the same DVF vintages, CRAIG catalogue and parcel filters as Loire.
Store the June 2026 Licence Ouverte 2.0
[Etalab parcels for Puy-de-Dôme](https://cadastre.data.gouv.fr/data/etalab-cadastre/2026-06-01/geojson/departements/63/cadastre-63-parcelles.json.gz)
in `.cache/puy/cad.gz`. Exclude department 63 from parameter selection.
Freeze the 24 tiles with the most numbers of at least 5000, resolving
ties by the Loire criteria. Keep all eligible plots on those tiles.
This overrepresents high fiscal numbers and detached homes. It does
not estimate population accuracy. The optional Rayon setting below
limits parallel point decoding to three threads within one tile.

```sh
python bench/lidar_plots.py --puy
python bench/lidar.py 24 --puy --stage
RAYON_NUM_THREADS=3 python bench/lidar.py 24 --puy
OUTPUT=.cache/puy/reference.json PANEL_SIZE=99999 python bench/compare.py 63 .cache/puy/check.json
OUT=.cache/puy/reader.json node_modules/.bin/tsx bench/score.ts .cache/puy/check.json run 99999
python bench/paired_report.py .cache/puy/reference.json .cache/puy/reader.json 99999
```

Use `python bench/street_audit.py OLD NEW` with paired numbered DVF
files from score.ts and the matching local BAN point snapshot. The tool
checks the first street match on inputs starting at 5000. It groups
streets by maximum distance from their previous representative point
(up to 100 m, up to 250 m, or farther). A nearby BAN point indicates
spatial coverage only. Its number may differ from the requested one.

For each miss with no point on the selected street within 100 m, the
audit also checks neighbouring grid cells for other BAN records within
100 m. Counts are mutually exclusive, preferring another raw street
label in the same commune, then the same label under another postcode,
an unnamed point, a different commune, and finally no point. Different
spellings can describe the same physical road. These diagnostics use
reference coordinates only after scoring and never affect the reader.

Run `python bench/shift_report.py OLD NEW` to count top-coordinate
movements, including changes that do not cross a distance threshold.
The files must have identical inputs and top-result metadata. Compare
commit 7c41898 with experimental commit 28c9ad2 on the same BAN index.
The latter moved a street estimate toward a nearby concentration of
addresses for unresolved numbers of at least 5000. It improved the
national development count at 100 m but worsened distances on the
airborne checks. The default reader retains the previous estimate.

### Street labels across BAN snapshots

Use the high-number development and reader files from the street audit,
in the same order. The historical scan is optional and offline. It uses
the [7 June 2023 BAN departmental release](https://adresse.data.gouv.fr/data/ban/adresses/2023-06-07/csv/)
under Licence Ouverte 2.0. Retain the archive manifest and checksums.
Existing panel, earth and replication files must be from this release.

```sh
python bench/legacy_sources.py "$OLD" > .cache/legacy-receipts.txt
python bench/legacy_points.py
python bench/street_audit.py "$OLD" "$NEW" --history
```

For a different nearby label in the same municipality, check normalized
spelling, then the label without a road type and article, then explicit
aliases and locality names. In unresolved cases, look for the requested
or selected label in the archive within 100 m of the reference. Report
pairs within 10 m of a current point separately by shared road ID, same
number and suffix, or proximity alone. Neither proximity nor a shared
number establishes a formal rename. No historical point is used to
answer a request.

### Additional Puy-de-Dôme towns

Exclude every municipality on the original 24 planned tiles. Freeze the
first 20 remaining tiles in the original order. Use the procedure above
with `--puy --fresh` for both staging and extraction and read
`.cache/puy/fresh.json`. Compare identical inputs with and without the
postcode. Keep each variant separate. When scoring with Addok, remove
the postcode from a copy before import and search against the same
departmental index. Do not report an unanswered query as a success.
