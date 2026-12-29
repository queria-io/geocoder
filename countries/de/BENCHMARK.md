# German forward search evaluation

Run date 2026-12-29 UTC. This is a regional prototype. Only the postal index spans all 16 states. Do not infer national house coverage or residential accuracy from the results below.

## Independent positions

[INSPIRE Saarland addresses](https://geoportal.saarland.de/gdi-sl/inspirewfs_Adressen_Hauskoordinaten?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetCapabilities) © GeoBasis DE/LVGL-SL (2026), [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0), www.lvgl.saarland.de, Daten geändert. Evaluation only. None of these points feed the index. Of the first 50,000 WFS records, 49,329 distinct addresses survived the administrative building and component checks. We treat EPSG:4258 coordinates as WGS84 for these distances. Service order and content can change. Keep the cached responses and receipts.

Split by municipality using the first SHA-256 byte of the name prefixed by sl1. The development and check partitions had 13,793 and 35,536 sites across 26 municipalities each. Take the first 1,000 per partition by hash of the prefixed object ID. This is a clustered sample of official addresses. Building use, apartment count, rurality and population weights are unknown. There is no Saarland cadastral layer in this build. The test measures missing-state behavior.

At 062096c strict search returned 16 numbers on the check panel. All 16 were in another state. An absent postal attribute passed the filter. At 646b526 we require state support and expose ambiguous area alternatives. The repeated check is diagnostic. We also scored all 186 records from the eight remaining check municipalities after that change. This small reserve has little geographic balance.

Counts below use the whole panel. Distances in metres use first answers only. A blank median means no answers. Strict is the default. Area allows postal fallback. A number counts a house-level match, including a matching house-number tag in Nominatim. It does not prove that the geometry is a building.

|Panel and method|Inputs|Answers|Number|Municipality label|Median m|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|---:|---:|---:|
|Check, original strict|1000|16|16|0|142540|0|16|
|Check, original area|1000|639|16|0|2062|3|474|
|Check, revised strict|1000|0|0|0||0|0|
|Check, revised area|1000|635|0|0|1991|3|467|
|Check, pgeocode|1000|1000|0|0|1477|4|701|
|Check, Nominatim|1000|952|912|855|4|930|2|
|Reserve, revised strict|186|0|0|0||0|0|
|Reserve, revised area|186|186|0|0|2224|0|160|
|Reserve, pgeocode|186|186|0|0|2224|0|160|
|Reserve, Nominatim|186|147|95|116|6|117|1|

Nominatim led revised area mode by 92.7 percentage points within 100 m on the check panel. Its corresponding distance rate among answers was 930/952 versus 3/635. A postal fallback increases answers while often locating the wrong neighbourhood. The comparison cannot isolate parsing, interpolation or ranking effects from missing street data. No ranking change can recover a missing building.

No postal code is a separate stress test. On the same 1,000 check addresses, area mode went from 923 answers with 498 known wrong states to 441 answers with 16 known wrong states. The remaining 16 were house matches. Without a code, a homonymous town in another state can still satisfy the whole key. Requiring postal evidence for every street would also remove valid answers in sources without codes. Do not use this build for unattended address lists.

The comparator is Nominatim 5.2 with a local address import of the [Geofabrik Saarland extract](https://download.geofabrik.de/europe/germany/saarland.html) retrieved 2026-12-29, © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Only the comparator uses that extract. It sees the same free-form German string, country filter de and limit five. The second baseline, pgeocode 0.5.0, takes the postal code alone and averages the original German GeoNames postal file. It shares source data with the postal index. Neither the service response nor tag equality distinguishes interpolation from measured entrances reliably.

Use the repository distance function, nearest-rank percentiles and thresholds of 10, 25, 50, 100, 250 and over 1,000 m. The scorer reports rates over all inputs and over answers. The top 1/3/5 distance test counts any candidate within 100 m. Municipality equality requires a state and an identical name. A missing tag fails this test, and a postal locality carries no verified municipality. A missing state does not count as a known wrong state. These are label checks, not polygon tests.

## Indexed controls

From the rated postal file, 40 records per state returned their source row first in all 640 lookups. This checks retrieval only. In the three states with house coverage the raw counts were 395,153 (BE), 3,385,223 (BW) and 867,290 (BB). After excluding C records, 4,355,071 points remained. The full SDB build used 147,506,030 bytes and took 123.409 s from cached projections. Quality A samples reuse the indexed coordinates. A zero median here measures record reconstruction. The top 1/3/5 ID check applies only to these controls.

|Control at 646b526|Inputs|Answers|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|
|Berlin with postal attributes where supplied|20000|20000|20000|0|
|Baden-Württemberg without postal attributes|1000|1000|998|1|
|Brandenburg municipality|2000|1999|1993|6|

The first 1,000 Berlin records without a code at 062096c gave just 943 within 100 m and 57 over 1 km. In Brandenburg using the source postal place instead of the municipality returned 1,999 within 100 m on the same 2,000 records. These changes expose the risk of repeated street names. Rejecting every no-code number in a place found in multiple states would have suppressed the 16 cross-state errors but also 80 correctly reconstructed Baden-Württemberg records. Run bench/risk.py after the three matching controls and the no-code Saarland panel. The overlap audit found no common object IDs, municipality names, exact points, or code/street/number tuples between the two independent partitions. Parcel IDs were unavailable.

## Local Worker measurements

Linux workerd via Miniflare. New process per run. The first two single calls repeat one BW address, then subsequent inputs change. Measurements include startup on the first dispatch. The adapter serves SDB ranges from disk. Delay adds 100 ms to each successful read.

|Run|Requests|First / next ms|p50 / p95 / p99 ms|CPU ms/request|Reads/request|Bytes/request|Process high water KiB|
|---|---:|---|---|---:|---:|---:|---:|
|Single|60|167.34 / 21.57|9.32 / 21.57 / 167.34|9|1.03|17938|124240|
|Single with delay|20|488.73 / 136.79|116.90 / 158.66 / 488.73|21|1.10|20466|118680|
|Batch of 25|10|279.97 / 123.04|123.04 / 279.97 / 279.97|141|25.20|424502|144568|

No request-level failures. The first single request read 97,186 bytes in three reads, the second 16,117 bytes in one. The timing is consistent with three serial waits then one on this path. Batch reads overlap. A separate five-batch inspector run sampled up to 10,725,444 bytes of used heap after requests. Process high water includes runtime overhead and exceeds 128 MiB in the batch run. Neither this nor sampled heap establishes peak isolate memory or production fit. The in-process scoring adapter uses a different file cache and is excluded from all timing claims.

## Reproduce locally

Follow the README first. For the comparison, prepare an isolated Nominatim 5.2 instance with address import style and the Saarland PBF at localhost port 18081. Keep all addresses and individual outputs local. The WFS is a mutable snapshot. Run the following from countries/de.

```sh
pip install -r bench/requirements.txt
python bench/sample.py
node_modules/.bin/tsx bench/score.ts check nozip 1000
node_modules/.bin/tsx bench/national.ts
node_modules/.bin/tsx bench/score.ts dev plain 1000
node_modules/.bin/tsx bench/score.ts bb plain 2000
node_modules/.bin/tsx bench/score.ts check plain 20000
python bench/saarland.py
python bench/draw.py sl-dev sl-check
python bench/reserve.py
python bench/overlap.py
bash bench/paired.sh sl-dev
bash bench/paired.sh sl-check
node_modules/.bin/tsx bench/score.ts sl-check-paired
AREA=1 node_modules/.bin/tsx bench/score.ts sl-check-paired nozip
python bench/risk.py
python bench/postal.py sl-reserve
for flag in COMPARE=postal COMPARE=nominatim AREA=1 AREA=; do
  env "$flag" node_modules/.bin/tsx bench/score.ts sl-reserve
done
node bench/local.mjs full 0 60 > /tmp/de-single
BATCH=1 node bench/local.mjs full 0 10 > /tmp/de-batch
node bench/local.mjs full 100 20 > /tmp/de-delay
HEAP=1 BATCH=1 node bench/local.mjs full 0 5 > /tmp/de-heap
python bench/performance.py /tmp/de-{single,batch,delay,heap}
```

## Regional expansion on 2026-12-29 UTC

A second sample excludes all earlier check and reserve IDs, exact coordinates and postal code / street / number combinations. The first draw includes at most 30 sites per remaining municipality (504 records, 18 municipalities). The next draw also excludes those 504 and caps each remaining municipality at 100. These are still samples of the same Saarland WFS snapshot.

|Strict postal input, then optional area fallback|Indexed points|Strict answers / 504|Area answers / 504|Area within 100 m|Area over 1 km|
|---|---:|---:|---:|---:|---:|
|Original three states|4355071|0|470|2|357|
|Wesel and Frankfurt only|109483|0|470|2|357|
|Eight states with two partial, e4b9cf1|8955595|0|470|2|357|
|Ten states with two partial, cf6b547|10231787|0|470|2|357|

On the same 504 inputs Nominatim returned 444 answers, 369 matching number tags, 403 within 100 m and one over 1 km. The median was 4 m versus 2,069 m with area fallback. The new states do not provide a local house layer for this evaluation. A matched number in the wrong state remains possible without a postal code.

### External address list

[Bundesnetzagentur.de](https://www.bundesnetzagentur.de/DE/Fachthemen/ElektrizitaetundGas/E-Mobilitaet/Ladesaeulenkarte/start.html), charging register of 8 December 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), filtered and deduplicated. Use the [CSV release](https://data.bundesnetzagentur.de/Bundesnetzagentur/DE/Fachthemen/ElektrizitaetundGas/E-Mobilitaet/Ladesaeulenregister_BNetzA_2026-12-08.csv). Only streets, simple numbers with optional letter, five-digit codes and place names enter this exercise. Operators submit coordinates whose measurement method is unknown. This exercise evaluates answer coverage alone. It cannot establish building accuracy or residential coverage.

|City|Unique inputs|Number at e4b9cf1|Number at cf6b547|
|---|---:|---:|---:|
|Wesel|41|24|24|
|Hannover|657|0|310|
|Frankfurt am Main|291|252|252|
|Mainz|167|139|139|
|Rostock|133|0|124|
|Hamburg|1864|Unmeasured|1617|
|Dresden|241|Unmeasured|174|

The original three-state index returned no numbers in the first five cities. The change from 415 to 849 number responses on the same 1,289 inputs follows the handling of administrative titles in NI and independent cities in MV. The expanded SDB took 169.222 seconds and 295,416,529 bytes at e4b9cf1, then 258.797 seconds and 366,137,762 bytes at cf6b547. Timings include cached projection validation.

For the 26 records in postal areas 60311 and 60313, local Nominatim returned 26 answers with 17 matching house number tags. Strict search returned 21 house matches. The comparator used a clipped [BBBike Frankfurt extract](https://download.bbbike.org/osm/bbbike/Frankfurt/), © OpenStreetMap contributors, retrieved on 29 December 2026. The small sample and the import boundary limit comparison. For reproducibility, use osmium 4.4.0 and bench/frankfurt.py with input and output PBF paths, import into Nominatim 5.2 with address style and use loopback port 18082. Only the comparator uses this extract.

```sh
python bench/extension.py
python bench/extension.py --confirm
python bench/regional.py
node_modules/.bin/tsx bench/score.ts NI-control
COMPARE=nominatim node_modules/.bin/tsx bench/score.ts sl-extension
AREA=1 node_modules/.bin/tsx bench/score.ts sl-extension
python bench/charging.py /path/to/register.csv
node_modules/.bin/tsx bench/coverage.ts NW NI HE RP MV HH SN central
CENTRAL=1 COMPARE=nominatim node_modules/.bin/tsx bench/coverage.ts central
```
