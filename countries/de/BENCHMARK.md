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

## State releases, 29 December 2026 UTC

At ca1399c the full index replaced the city pilots with North Rhine-Westphalia and Hesse releases and added Thuringia. Of 4,514,112 distinct NRW IDs, 4,464,387 had eligible quality codes. The Thuringia join retained 557,442 of 623,802 features. Hesse supplied 1,630,801 house references without postal attributes. In all, 16,774,934 eligible points represent 16,753,277 distinct within-state tuples of locality, street, number, suffix and postal code. Neither figure counts households.

### Indexed controls

500 inputs per state from pinned sources, using supplied postal attributes where available. The original three panels use the first 500 from bench/sample.py. The other eight select A, G or P by salted ID hash. These measure retrieval of known inputs. A different ID can land within the distance threshold.

|State|Points|Answers|Same ID at 1 / 3 / 5|Within 100 m|Over 1 km|State warnings|
|---|---:|---:|---|---:|---:|---:|
|NW|4,464,387|500|500 / 500 / 500|500|0|55|
|BW|3,093,287|500|498 / 500 / 500|498|1|45|
|NI|2,568,494|496|496 / 496 / 496|496|0|17|
|HE|1,630,801|500|500 / 500 / 500|500|0|23|
|RP|1,405,908|500|499 / 500 / 500|499|1|16|
|SN|991,191|500|499 / 500 / 500|499|1|0|
|BE|395,153|500|500 / 500 / 500|500|0|0|
|BB|866,631|500|499 / 500 / 500|499|1|0|
|TH|557,442|500|499 / 500 / 500|499|1|31|
|HH|285,001|500|500 / 500 / 500|500|0|0|
|MV|516,639|500|498 / 500 / 500|498|2|46|

Across 5,500 controls, 5,496 answers recovered 5,488 original IDs at rank one. One answer was in the wrong state and 233 answers carried a state warning. These counts can overlap.

### Independent positions

The final draw includes 893 sites in 12 municipalities, separate from the 504 sites above. The abbreviation check pairs only the 553 inputs ending the street name in Straße. It changes that suffix to Str. The no-code test uses all 893. All variants use the same first-answer distance test. Nominatim uses the local Saarland import described above.

|Panel and mode|Inputs|Answers|Number|Municipality|Median / p90 / p95 m|Within 100 m|Over 1 km|Known wrong state|
|---|---:|---:|---:|---:|---|---:|---:|---:|
|Earlier area|504|470|0|0|2069 / 6190 / 6769|2|357|0|
|Earlier Nominatim|504|444|369|364|4 / 87 / 211|403|1|0|
|Strict|893|0|0|0|—|0|0|0|
|Area|893|787|0|0|2170 / 6438 / 6737|4|587|0|
|Nominatim|893|826|758|655|4 / 26 / 74|795|3|0|
|Area without code|893|531|10|0|2165 / 5896 / 8010|2|381|10|
|Nominatim without code|893|830|760|657|4 / 30 / 92|790|10|0|
|Area before abbreviation|553|498|0|0|1746 / 6241 / 6500|4|350|0|
|Area after abbreviation|553|498|0|0|1746 / 6241 / 6500|4|350|0|
|Nominatim before abbreviation|553|508|474|403|4 / 14 / 44|493|2|0|
|Nominatim after abbreviation|553|508|474|403|4 / 14 / 44|493|2|0|

In the earlier 1,000-site check without postal codes, wrong states rose from 17 to 24 after incorporating the state releases. The 504-site draw went from one to two. The 893-site draw had ten. Every one of those wrong states was flagged. A blanket refusal would also drop 232 correct first IDs among 233 warnings on the indexed controls. The counts come from bench/abstain.py, which reconstructs the warning from the saved first IDs and postal names. This build retains the warning and the candidate. Do not rely on an unqualified number match without a verified postal code.

### Register addresses

Same Bundesnetzagentur.de selection as above, with Erfurt added. These are counts of returned house numbers. Positions are unverified.

|City|Inputs|Previous numbers|State release numbers|Multiple results|
|---|---:|---:|---:|---:|
|Wesel|41|24|24|0|
|Hannover|657|310|310|0|
|Frankfurt am Main|291|252|257|0|
|Mainz|167|139|139|0|
|Rostock|133|124|124|1|
|Hamburg|1864|1617|1617|0|
|Dresden|241|174|174|0|
|Erfurt|124|—|100|0|
|Frankfurt subset|26|21|22|0|

The five original cities gave 854 number answers out of 1,289, up from 849. Frankfurt accounts for the five additional responses. The state file lacks postal codes, so code checks are weaker. In the 26-address central subset the new file gave 22 number answers, versus 17 matching number tags from the clipped Nominatim import. The subset is included in Frankfurt and excluded from totals.

Across the eight cities, 2,745 of 3,518 inputs returned numbers. Before checking postal constraints, bench/gaps.py found 2,775 full keys, 660 with the street but a different set of numbers, and 83 with no matching town and street key. Of 347 unanswered Hannover inputs, 318 lacked the number on a known street. These are tests of normalized keys. They cannot distinguish a missing building from an equipment location, different notation or an incorrect register entry. The register coordinates were excluded.

### Local run

A rebuild from cached projections took 498.447 seconds and wrote 583,823,673 bytes, including the manifest. The build budget was 5,000,000,000 bytes. This changed alongside the data, so the timing does not isolate either effect.

|Run|Requests|First / next ms|p50 / p95 / p99 ms|CPU ms/request|Reads/request|Bytes/request|Process high water KiB|
|---|---:|---|---|---:|---:|---:|---:|
|state-single|60|194.33 / 27.6|16.43 / 41.85 / 292.71|25.0|2.03|61461|137496|
|state-delay|20|512.22 / 141.73|138.4 / 418.16 / 512.22|50.5|2.1|71289|123008|
|state-batch|10|429.14 / 326.75|205.06 / 440.67 / 440.67|285.0|48.7|1367777|150524|

The 640 postal controls recovered all original IDs at rank one. No dispatch failed in these timing runs. The five additional inspector batches sampled up to 17,676,832 bytes of used heap after dispatch. These measurements cannot establish peak isolate memory or remote latency.

Run the build and the comparison setup above first. For a local repeat, set REGISTER_CSV to the pinned register path and LOCAL_NOMINATIM=1 with the local Saarland service running, then run `bash bench/repeat.sh /tmp/de-results` in a fresh output directory. The Frankfurt subset needs the separate city import and CENTRAL command above. The comparative run uses fixed input panels and reuses the same comparator outputs across index revisions. No individual results belong in the repository.

## Independent street positions and school symbols

The index uses none of the site observations below. Neither panel measures the true distance to a front door. Both are city-specific and lack housing-type labels. All inputs to each pair of systems are the same free-form strings, capped at five candidates. Only top-one results enter the main distances. Unanswered queries count as failures at the distance thresholds. The first-answer percentiles exclude unanswered queries.

### Hamburg

Source: Freie und Hansestadt Hamburg, Behörde für Umwelt, Klima, Energie und Agrarwirtschaft, [Straßenbaumkataster 2020-07-13](https://www.daten-hamburg.de/umwelt_klima/strassenbaumkataster/Strassenbaumkataster_HH_2020-07-13.zip), [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0), Daten geändert. The municipal inventory describes continuing survey work and tree inspections. It provides street-side positions independently of the cadastral address points. How the city assigned individual street labels is less clear. Tree locations can be offset from buildings. The survey predates the 2026 address layer.

Of 223,205 city records, retain 142,158 with simple positive numbers, street, district and a point inside the test window. Exclude relative labels such as opposite, ranges, missing positions and the separate port layer. Group by normalized street and number. Reject groups spanning more than about 30 m along either axis or with conflicting districts. Choose one measured point by salted ID hash and discard repeated coordinates. This leaves 65,437 sites. Split by normalized street before sampling, with 300 development, 600 check and 600 additional audit sites. Use no postal codes. Compare plain lines, a leading number, and Hamburg followed by a hyphen and district. The latter two are constructed input variants. They share sites with the plain panel and must not be added to it.

For the paired 100 m difference, resample whole streets with replacement 5,000 times using seed 25119. Report the difference in percentage points over all inputs with a percentile interval. This captures sampling variation within this design. It cannot quantify bias in the surveyed locations or map coverage.

### Hannover

Source: © Landeshauptstadt Hannover (2026), [school map](https://opengeodata.hannover-stadt.de/SKH20_Schulstandorte.zip), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), digitized and transformed. Use the 2026/27 school map, the accompanying EPSG:25832 world file and the [JedeSchule directory](https://jedeschule.de/daten/) (CC0) for addresses alone. The city reports its own survey. The precise source of the underlying placement of each symbol is unknown. The diagram can displace symbols and the directory can have older street names or campus addresses. Treat these 39 named schools as a separate map reading exercise, outside the independent accuracy score.

In the JPEG use two adjacent crops of 3,200 × 2,800 pixels starting at (4,400, 3,400) and (4,400, 6,200). Read the centres of identifiable school symbols at 35% scale. Match labels to the directory by school name, ignoring duplicate records and satellite campuses. Store only the reference keys and the measured centre offsets in bench/schools.py. The diameter of a symbol corresponds to approximately 120 m. Distances under 100 m require particular caution.

### Repeat the comparisons

Use the same local Nominatim 5.2 address import as for Saarland, separately for each city. Use [BBBike](https://download.bbbike.org/osm/bbbike/) Hamburg and Hannover PBF extracts retrieved 29 December 2026, © OpenStreetMap contributors. Keep these files outside all index and site preparation steps. The filter retains selected features, boundaries and dependencies in or near the study area. A clipped import changes the candidate set and can affect both address and locality labels.

```sh
python bench/hamburg_osm.py Hamburg.osm.pbf hh.osm.pbf HH
python bench/hamburg_osm.py Hannover.osm.pbf ni.osm.pbf NI
# Serve the Hamburg import on loopback port 18083.
python bench/frontage.py Strassenbaumkataster_HH_2020-07-13.zip
bash bench/frontage.sh /tmp/sites nominatim dev check audit
bash bench/frontage.sh /tmp/sites final dev check audit
python bench/paired.py > /tmp/sites/front-paired.json
STREET=1 bash bench/frontage.sh /tmp/sites street dev check audit
python bench/paired.py > /tmp/sites/front-street-paired.json
node_modules/.bin/tsx --test bench/estimates.test.ts
# Serve the Hannover import on loopback port 18084.
python bench/schools.py SKH20_Schulstandorte.zip
for mode in plain nozip first; do
  COMPARE=nominatim node_modules/.bin/tsx bench/score.ts schools-ni "$mode"
  node_modules/.bin/tsx bench/score.ts schools-ni "$mode"
done
```

Use osmium 4.4.0 for clipping. SHA-256 of the local clips was b367ab43610eb6dc2a560d5721463015188b5038fe28eb1b173ca77520d0730c for Hamburg and 8eb308965fd744d5d7af84af635be335c0b9677fc32110a38b56869e55835098 for Hannover. The source hashes in the clipping script lock the inputs. Use the same release for both sides of each comparison. Save the paired output before moving on to another method because the local hit flags are replaced.

The final build uses strict matching by default. Rows marked street enable fallback=street, fixed after the development run. The Number column excludes both kinds of estimates. For Nominatim it counts returned matching number tags. The first variant omits the postcode in both cities.

### Hannover roof subset

[Auszug aus den Geodaten des Landesamtes für Geoinformation und Landesvermessung Niedersachsen](https://www.lgln.de), © 2022. [DOP20 RGB](https://opengeodata.lgln.niedersachsen.de/), [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0), Daten geändert. The aerial observations share a publisher with the Lower Saxony cadastral input. Their coordinates come from orthorectified flight imagery measured here, independently of the cadastral geometry and of either search result. We cannot exclude shared mapping control or survey ancestry. Use this as a small campus check.

Use the [tile list](https://single-datasets.opengeodata.lgln.niedersachsen.de/pro-download-indices/dop/lgln-opengeodata-dop20.geojson) for the flight of 8 May 2022. Mosaic 2 km RGB tiles with lower left corners at eastings 546, 548 and 550 km and northings 5798, 5800, 5802, 5804 and 5806 km in EPSG:25832, skipping the three unneeded western tiles at 5800, 5804 and 5806. For each of 39 school symbols round its projected position to the nearest metre and inspect a north-up square of 1,600 by 1,600 native pixels centered there. Average to 320 by 320 pixels. Use the centre of the recorded pixel on a recognizable school roof close to the symbol, excluding unclear sites such as adjoining campuses. The 23 readings in bench/roofs.py were fixed before reviewing search outcomes. No search results enter the reference file. A reader could select a different wing. The flight predates the school map, and assignments have no field confirmation. The 20 cm pixel size does not measure horizontal accuracy.

The schools-ni comparison stores the local candidate lists keyed by input string in ignored files. Run that comparison first. For roof readings, reuse exactly the candidates for the corresponding school query. A missing key stops the run.

```sh
python bench/roofs.py
for mode in plain nozip first; do
  COMPARE=nominatim node_modules/.bin/tsx bench/score.ts roofs-ni "$mode"
  node_modules/.bin/tsx bench/score.ts roofs-ni "$mode"
done
```

### Measurements, 29–30 December 2026 UTC

The first panel compares the original parser at 08b0b53, the number-first rule at 104b018, the regional district trial and the final build. HH and NI use separate local comparator imports. Each reuses its fixed reference file across revisions.

|Panel / method|Inputs|Answers|Number|Municipality|Median / p90 / p95 m|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|---|---:|---:|
|Dev base plain|300|275|275|275|14 / 26 / 33|270|2|
|Dev base first|300|0|0|0|–|0|0|
|Dev base district|300|0|0|0|–|0|0|
|Dev inverted plain|300|275|275|275|14 / 26 / 33|270|2|
|Dev inverted first|300|275|275|275|14 / 26 / 33|270|2|
|Dev inverted district|300|0|0|0|–|0|0|
|Dev district plain|300|275|275|275|14 / 26 / 33|270|2|
|Dev district first|300|275|275|275|14 / 26 / 33|270|2|
|Dev district district|300|272|272|272|14 / 25 / 30|269|1|
|Dev final plain|300|275|275|275|14 / 26 / 33|270|2|
|Dev final first|300|275|275|275|14 / 26 / 33|270|2|
|Dev final district|300|272|272|272|14 / 25 / 30|269|1|
|Dev street plain|300|279|275|279|14 / 26 / 34|274|2|
|Dev street first|300|279|275|279|14 / 26 / 34|274|2|
|Dev street district|300|276|272|276|14 / 26 / 32|273|1|
|Dev nominatim plain|300|300|262|300|19 / 65 / 165|277|4|
|Dev nominatim first|300|300|262|300|19 / 65 / 165|277|4|
|Dev nominatim district|300|300|259|300|19 / 65 / 163|277|2|

The confirmation draws use different streets from development. The main measure is the plain form. For each variant, the counts include the same sites once.

|Panel / method|Inputs|Answers|Number|Municipality|Median / p90 / p95 m|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|---|---:|---:|
|check final plain|600|540|540|540|14 / 29 / 44|530|1|
|check street plain|600|550|540|550|14 / 30 / 45|540|1|
|check nominatim plain|600|599|538|599|19 / 67 / 185|555|6|
|check final first|600|539|539|539|14 / 29 / 44|529|1|
|check street first|600|549|539|549|14 / 30 / 44|539|1|
|check nominatim first|600|599|538|599|19 / 67 / 185|555|6|
|check final district|600|537|537|537|14 / 29 / 44|528|0|
|check street district|600|547|537|547|14 / 29 / 44|538|0|
|check nominatim district|600|598|535|598|19 / 62 / 163|556|2|
|audit final plain|600|540|540|540|15 / 33 / 44|530|0|
|audit street plain|600|549|540|549|15 / 34 / 46|538|0|
|audit nominatim plain|600|600|535|599|19 / 64 / 170|555|8|
|audit final first|600|539|539|539|15 / 33 / 45|529|0|
|audit street first|600|548|539|548|15 / 34 / 46|537|0|
|audit nominatim first|600|600|535|599|19 / 64 / 170|555|8|
|audit final district|600|537|537|537|15 / 32 / 44|528|0|
|audit street district|600|546|537|546|15 / 33 / 45|536|0|
|audit nominatim district|600|600|530|600|19 / 66 / 161|554|3|

|Within 100 m|Both|DE only|Nominatim only|Neither|DE minus Nominatim pp|95% interval pp|
|---|---:|---:|---:|---:|---:|---|
|dev final plain|260|10|17|13|-2.33|-5.63 to 1.0|
|dev final first|260|10|17|13|-2.33|-5.63 to 1.0|
|dev final district|258|11|19|12|-2.67|-6.04 to 0.72|
|check final plain|522|8|33|37|-4.17|-6.43 to -2.03|
|check final first|521|8|34|37|-4.33|-6.63 to -2.2|
|check final district|521|7|35|37|-4.67|-6.93 to -2.51|
|audit final plain|525|5|30|40|-4.17|-6.25 to -2.23|
|audit final first|524|5|31|40|-4.33|-6.41 to -2.4|
|audit final district|521|7|33|39|-4.33|-6.47 to -2.32|
|dev street plain|263|11|14|12|-1.0|-4.17 to 2.14|
|dev street first|263|11|14|12|-1.0|-4.17 to 2.14|
|dev street district|261|12|16|11|-1.33|-4.7 to 2.03|
|check street plain|532|8|23|37|-2.5|-4.34 to -0.68|
|check street first|531|8|24|37|-2.67|-4.55 to -0.85|
|check street district|531|7|25|37|-3.0|-4.89 to -1.15|
|audit street plain|532|6|23|39|-2.83|-4.7 to -1.02|
|audit street first|531|6|24|39|-3.0|-4.89 to -1.2|
|audit street district|528|8|26|38|-3.0|-5.06 to -1.02|

The following readings concern the school map only.

|Panel / method|Inputs|Answers|Number|Municipality|Median / p90 / p95 m|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|---|---:|---:|
|Hannover final plain|39|38|38|0|26 / 53 / 69|38|0|
|Hannover nominatim plain|39|39|38|0|18 / 51 / 65|39|0|
|Hannover final nozip|39|38|38|0|26 / 53 / 69|38|0|
|Hannover nominatim nozip|39|39|38|0|18 / 51 / 65|39|0|
|Hannover final first|39|38|38|0|26 / 53 / 69|38|0|
|Hannover nominatim first|39|39|38|0|18 / 51 / 65|39|0|

These are the subset with separately digitized school roofs. They reuse school queries, so count them separately from the symbol readings.

|Panel / method|Inputs|Answers|Number|Municipality|Median / p90 / p95 m|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|---|---:|---:|
|Roof final plain|23|23|23|0|22 / 53 / 59|23|0|
|Roof nominatim plain|23|23|23|0|24 / 54 / 57|23|0|
|Roof final nozip|23|23|23|0|22 / 53 / 59|23|0|
|Roof nominatim nozip|23|23|23|0|24 / 54 / 57|23|0|
|Roof final first|23|23|23|0|22 / 53 / 59|23|0|
|Roof nominatim first|23|23|23|0|24 / 54 / 57|23|0|

On the Hamburg audit set, optional estimates add seven clusters and two interpolated positions to the 540 exact responses. Eight of those nine additions fall within 100 m. On the check set all ten additions are clusters and fall within 100 m. Neither set closes the gap with the local comparator on that measure. Fewer large misses coincide with more unanswered inputs. Keep estimates opt-in. Distances here are to street trees, so the difference in medians among answers cannot establish a ranking for building accuracy.

Municipality requires both literal name and state code. For Hannover this definition gives zero on both sides for different reasons. The German index includes the administrative suffix “, Landeshauptstadt” and the clipped comparator omits the state code. The secondary cityOnly measure drops that suffix and tests the city alone. The knownState field reports state-code availability. To repeat the school-symbol scoring from the same local candidates, set REPLAY=1 with COMPARE=nominatim on schools-ni after the initial import and run. The roof subset always reuses those candidates.

Across all three query formats, the city alone matched 38/39 German results and 39/39 comparator results on the symbol panel, and 23/23 for each on the roof subset. The state code was present for every German answer and no comparator answer in this city. No other metric changed on replay. Neither the roof sample size nor its selection supports a conclusion about residential performance.

## Input boundary experiment (30 December 2026 UTC)

Compare f1a0ca3 with 1a55045 using the same full index. Preserve the baseline files when switching code. Start with the pinned tree inventory above. Reserve excludes every normalized street from the three earlier Hamburg samples. Within each original street partition, order remaining sites by SHA-256 of the string reserve2: followed by the inventory ID. Draw 1,000 development sites on 525 streets, 3,000 checks on 935 streets and 3,000 audit sites on 915 streets. Keep optional street estimates enabled on these three panels. All reference limitations from the tree experiment apply here too.

For each sample run plain, joined (remove the space before the number) and marker (insert Nr.). These are constructed variants. Combining them as independent observations or treating the gain as a change in performance on ordinary requests would overstate the evidence. Results from the earlier Nominatim experiment are for other queries and streets. No external search service received these variants.

```sh
python bench/frontage.py Strassenbaumkataster_HH_2020-07-13.zip --reserve
python bench/markers.py
mkdir -p /tmp/variants
# Run with tag=base on f1a0ca3, then tag=final on 1a55045.
# Use the marker fixture generated above for both runs.
for split in dev controls check audit; do
  node_modules/.bin/tsx bench/variants.ts "$split" "$tag" > "/tmp/variants/variant-$split-$tag.json"
done
node_modules/.bin/tsx bench/score.ts marker-names
if [ "$tag" = base ]; then cp .cache/marker-names-plain.ids .cache/prev-markers.ids; fi
# After both runs, use the latest benchmark helpers.
python bench/verify_variants.py /tmp/variants
python bench/neighbors.py
```

The point-only development experiment tried expanding coverage on 93 unanswered inputs. Dropping a letter suffix when a unique plain number existed found seven candidates, four within 100 m, with a worst error of 599 m. Using same-parity neighbors within four numbers on each side, sharing a postal code and separated by at most 120 m, added only two candidates. Extending the limit to six yielded six candidates, four within 100 m and a maximum miss of 644 m. Ignoring parity with a four-number limit gave six within 100 m from ten additions, with a maximum miss of 718 m. These local planar approximations use the literal street label. None of these expansions is enabled.

|Hamburg input|Sites|Answers|Number|Within 100 m|Over 1 km|Median m|
|---|---:|---:|---:|---:|---:|---:|
|Development plain or marker|1,000|907|889|896|1|15|
|Development joined|1,000|760|746|750|1|15|
|Check plain or marker|3,000|2,684|2,638|2,623|1|15|
|Check joined|3,000|2,141|2,108|2,095|0|15|
|Audit plain or marker|3,000|2,692|2,640|2,658|2|14|
|Audit joined|3,000|2,227|2,188|2,203|2|14|

The baseline returned zero for both constructed forms in every Hamburg draw. Plain top IDs including misses remained identical. Every nonempty joined result had the same top ID as its plain counterpart. The joined grammar still missed 1,008 previously answered sites across the two confirmation panels. It requires an explicit address boundary and a recognized road ending.

For indexed controls, take the first 100 rows per region from the three initial samples and nine regional fixtures, including the Haar pilot. Disable estimates. Plain and marker forms returned 1,199 answers with 1,195 correct top IDs out of 1,200. Joined forms returned 1,045 answers with 1,042 correct IDs. The DE- prefix returned 400 answers with 399 correct IDs on the subset carrying a postal code. All three constructed forms had zero answers before the change. This is a retrieval check on indexed points. The separate marker-name scan found 1,239 source rows ending in a number label across six states. All 1,228 eligible rows retained their original top ID. For the eight unmodified charging panels the house count stayed at 2,745/3,518. The directory includes 289 zero-number entries in Hannover alone. Do not infer an actual missing building from that value.

### Marker lookup cost

Run `VARIANT=marker node bench/local.mjs full 100 20` and repeat with zero delay. At 1a55045 the literal lookup preceded the marker-free lookup. At 4959d72 both run concurrently and a literal candidate always wins. Local workerd median / p95 in milliseconds over 20 calls, including initialization and a repeat of the first input, were 28.27 / 73.67 sequential and 24.41 / 39.14 concurrent. Adding 100 ms per storage request gave 248.22 / 280.73 and 124.91 / 184.95. Both marker runs averaged 3.1 reads per query. The plain reference averaged 2.1. Concurrency can add a read for a literal marker street even if its primary key resolves. The local measurements do not predict production latency.

Repeat the four marker panels with `MARKER_ONLY=1` and tag parallel, then compare their ignored .ids files with the final marker files. Repeat marker-names separately to check literal precedence. The timing harness also accepts VARIANT=joined. Three of its 20 sample inputs returned no candidate and are counted as failures in both delay settings.

All 8,200 marker queries and 1,228 indexed literal-name controls retained the same top IDs after parallelization, including empty results.

## Postal locality recovery on unmodified registry labels (30 December 2026 UTC)

Reuse the 8 December 2026 Bundesnetzagentur.de charging register cited above, CC BY 4.0, filtered and reformatted. Exclude the eight earlier city labels. Strip surrounding whitespace and retain nonempty streets and towns with a five-digit postal code and a positive number of up to four digits with an optional letter. Exclude 14,087 rows by format and deduplicate the five fields including state. No operator or coordinates enter the experiment.

Of 54,338 distinct records, set aside 14,155 in BY, HB, SH, SL and ST where statewide address coverage is absent. Hash the remaining postal codes with SHA-256 and the prefix postal3: modulo three, then order by a second digest with prefix public3: on the serialized tuple. A postal code cannot cross the three splits. Hamburg is excluded by its earlier city label. The confirmation draws cover ten states with a nonrepresentative distribution of charging sites. Postal-code splits do not guarantee separate municipalities.

|Sample|Queries|Strict house responses|Locality enabled|Added|Wrong state among additions|
|---|---:|---:|---:|---:|---:|
|Development|1,500|1,231|1,271|40|0|
|Check|3,000|2,495|2,533|38|0|
|Audit|3,000|2,462|2,523|61|0|
|Five states without statewide coverage|1,000|3|3|0|0|

The first pass at b027e40 returned 1,267 on development. Supporting abbreviated prepositions at 0837608 raised that to 1,271. Freeze before comparing the two confirmation sets. Combined house response coverage rose from 82.62% to 84.27%. Resampling the 2,133 postal clusters 5,000 times with seed 913 gives a 95% interval of 1.19 to 2.19 percentage points for the paired increase of 1.65 points. All previously returned first IDs were retained. Added results comprised 65 geographic qualifiers, 22 district forms, nine spelling corrections and three preposition abbreviations. Of the 99, only four had a postcode on the underlying address point. The other 95 use state support. All 99 agreed between batch and single lookup. Distances from the postal reference had a median of 1,144 m, p95 of 4,927 m and maximum of 8,226 m. This is a consistency check using the same source that suggested a name. It cannot establish correctness of the house, district or coordinates. No ranking against another service follows.

Run from the country directory with the current full index. Use tag base for strict mode and final for locality recovery. For historical comparisons the baseline was cbaf769. The result counts per state are inputs, house responses, mismatched states, ambiguous responses, responses with a point postcode, and locality variants.

```sh
python bench/registry.py /path/to/register.csv
for tag in base final; do
  for panel in dev check audit outside; do
    node_modules/.bin/tsx bench/registry.ts "$panel" "$tag"
  done
done
python bench/registry_pairs.py
node_modules/.bin/tsx bench/registry_audit.ts
VARIANT=registry LOCALITY=1 node bench/local.mjs full 100 40
VARIANT=registry LOCALITY=1 RECOVERED=1 node bench/local.mjs full 100 20
VARIANT=registry LOCALITY=1 BATCH=1 node bench/local.mjs full 0 10
```

In local workerd with 100 ms added per storage read, the 40-call development sample had median latency of 235.85 ms with serial locality processing (798f78c) and 123.92 ms with parallel postal lookup (51e478a). Mean reads increased from 1.85 to 2.05. Both had five unanswered queries. For 20 calls selected from the newly answered development rows, median latency changed from 340.53 to 238.00 ms with 3.2 reads in both. The first input is repeated in each single-request run. At zero delay the parallel 40-call run had median 10.75 ms, p95 75.69 ms and 13.75 ms CPU per query. Ten batches of 25 averaged 240 ms CPU per batch. Small local samples cannot establish production latency.

### Paired locality diagnostics (2026-12-30 UTC)

Freeze the base and final registry ID files above at 9543049 and prepare roofs-ni as above. The 14 postal codes in bench/registry_agreement.ts deliberately include clusters with many additions. They cover 31 of the 99 additions, 20 original hits and three misses. The register supplies text only. Its [filing guide](https://www.bundesnetzagentur.de/DE/Fachthemen/ElektrizitaetundGas/E-Mobilitaet/_DL/HandbuchMeldeportal.pdf?__blob=publicationFile&v=6) describes operator input and plausibility checks. Independent surveying is unconfirmed. For positional error use the earlier 23 manually interpreted school roofs. Repeat each school with the original name, an adjacent transposition and a dropped repeated letter. These are reused sites with constructed variants, including a case that motivated development.

Use [BBBike extracts](https://download.bbbike.org/osm/bbbike/) © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL, solely for the local comparator. Frankfurt and Hannover were obtained December 29, the others December 30. Name the five originals City.osm.pbf using the city names in the script. Use the earlier Hannover clip as the third argument. The script checks hashes and uses osmium 1.18.0. Local boxes, tag selection and missing administrative context can change ranking and suppress answers. This is a clipped address import. Keep a fresh ignored cache for each changed import because the candidate filename hashes only the query list.

```sh
bash bench/registry_osm.sh /path/to/originals /path/to/compare/reg /path/to/ni.osm.pbf
docker run -d --name de-benchmark-registry --memory 6g --cpus 3 --shm-size=1g \
  -p 127.0.0.1:18085:8080 -v /path/to/compare:/osm:ro \
  -e PBF_PATH=/osm/reg/combined.osm.pbf -e THREADS=3 -e IMPORT_STYLE=address mediagis/nominatim:5.2
# Wait for /status to return OK. Run strict and locality at aec5170.
for mode in strict locality nominatim; do
  node_modules/.bin/tsx bench/registry_agreement.ts "$mode"
done
python bench/doubled.py
node_modules/.bin/tsx bench/doubled.ts
python bench/registry.py /path/to/register.csv --doubles
node_modules/.bin/tsx bench/registry.ts doubles before
# With the revision, repeat doubled.ts and use the following tags.
node_modules/.bin/tsx bench/registry_agreement.ts improved
node_modules/.bin/tsx bench/registry.ts doubles current
```

The 123 identical strings hash to 7108ae2d9938fe6968ba94ad55b02fd028b8792191a2ec34efc5ba87a19398c1. Both searches use limit five and score the first result. Nominatim uses free text, countrycodes=de, jsonv2 and addressdetails=1. Compare the lowercased house tag and normalized road, pedestrian or residential field with the input. A local house response already requires the normalized street and number key. Pairwise separation measures agreement only. A shared error is possible.

|Subset|Local strict house|Local with variants, before → after|Nominatim road and number|
|---|---:|---:|---:|
|Registry, 54|20|51 → 51|49|
|Original, 20|20|20 → 20|19|
|Recovered, 31|0|31 → 31|30|
|Unanswered, 3|0|0 → 0|0|

Nominatim answered 52 including three without matching numbers. All 49 shared top hits were within 100 m of one another, median 14 m and p95 70 m. The 30 paired additions had median 17 m and p95 88 m, all within 100 m. None of the 51 local points carried their own postcode. Selection by known gains prevents extrapolation to other sites.

|School name input|Within 100 m before → after, locality enabled|Nominatim within 100 m|
|---|---:|---:|
|Hannover|23 → 23|23|
|Hannvoer|23 → 23|0|
|Hanover|0 → 23|23|

Each row has denominator 23, including misses. Every answered form gave median / p95 roof error of 22 / 59 m locally and 24 / 57 m for Nominatim. The comparison does not identify which alias an engine used.

For an indexed control outside Hannover, bench/doubled.py chooses one nearby house per eligible normalized town and state across eight states, using a seeded hash order. Remove one of a repeated pair from a seven or eight character postal name. Of 226 names, nine shortened labels also occur in the postal index. At b3978fd all nine remained unanswered, the other 217 went from zero to 217 correct first IDs. All 226 originals retained the expected ID and all 226 shortened queries with Berlin code 10115 stayed unanswered. Each output array counts inputs, hits, expected first IDs, spelling responses and state mismatches. This checks retrieval only. In 54,338 distinct eligible registry inputs just one postal pair qualified for this edit. Its house answer changed from absent to present with no point-level postcode. Correctness is unknown.
All 8,500 top IDs including nulls stayed identical across dev, check, audit and outside. Repeat registry.ts with tag repeated and compare its .ids files with final.

### Historical single-tile Munich test (2026-12-30 UTC)

Use e60187f and its README for this earlier experiment.

The [state catalog](https://geodaten.bayern.de/opengeodata/json/opengeodata_datensaetze.json) lists weekly release and EPSG:25832. The [product notes](https://geodaten.bayern.de/odd/m/3/pdf/hinweise_daten_lod2_download.pdf) describe addresses in CityGML. For the tile locked in munich.json, require municipality 09162000 and München, one ThoroughfareName ending in one plain number with an optional letter, and a single valid ground polygon after union. Keep holes. Drop duplicate street and number combinations. Transform an interior point to WGS84. Of 5,499 buildings, 2,998 lacked the address field, 111 had other formats and 2,390 were retained. No duplicate exclusions were needed. Version changes, mixed-use buildings and multi-address sites require further review.

Use the [municipal directory](https://karten.muenchen.de/resources/gsm/__docs/adressen_aktuell.txt) from GeodatenService München, [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0), modified for text comparison only. The script checks the file digest. After building the Munich panel as in README.md, run

```sh
python bench/munich.py /path/to/adressen_aktuell.txt
PANEL=munich node_modules/.bin/tsx bench/munich.ts directory
PANEL=munich node_modules/.bin/tsx bench/munich.ts
```

Of 162,417 distinct directory pairs, the tile matched 180 literally, 2,206 after folding case, punctuation, German letters and terminal Str., and 2,385 uniquely after expanding terminal Pl. to Platz. Five tile labels remained unpaired. Freeze those 2,385 paired labels for a development check. At a94eddc, 2,206 retrieved the paired ID. At c17ad02, all 2,385 did. The latter build adds 180 forward-only abbreviated keys derived exclusively from the tile, leaving reverse rows unchanged. The panel grew from 2,076,685 to 2,078,500 bytes. All 2,390 original forms returned the expected ID. All 2,390 trials with Berlin postcode 10115 were unanswered. The directory provides no coordinates and may share upstream records. These figures measure text agreement and retrieval. They cannot establish positional accuracy or citywide recall.

### Explicit house lists on two Munich tiles (2026-12-30 UTC)

At 7941cc9, prepare both locked tiles per README and use the same municipal text file as above. The second tile is east of the original and uses the same parser. The original had 5,499 buildings and the east tile 4,540. Across both, 5,167 lacked address fields and two failed the format check. Of 4,870 accepted buildings, 159 listed multiple addresses. All 2,390 original single-address rows survived unchanged. No normalized keys collided. The filter preserves a unique single-address row over competing shared labels and rejects competing shared labels.

```sh
python bench/munich.py /path/to/adressen_aktuell.txt
export PANEL=munich
SINGLE_ONLY=1 python scripts/entries.py
node_modules/.bin/sdb build
node_modules/.bin/tsx bench/munich.ts directory shared
python scripts/entries.py
node_modules/.bin/sdb build
node_modules/.bin/tsx bench/munich.ts directory
node_modules/.bin/tsx bench/munich.ts negative
node_modules/.bin/tsx bench/munich.ts
unset PANEL
```

|Group|Tile labels|Unique municipal pairs|Expected first ID on paired forms|
|---|---:|---:|---:|
|West single|2,390|2,385|2,385|
|West shared|273|271|271|
|East single|2,321|2,320|2,320|
|East shared|131|130|130|

Of 404 shared labels, 401 paired uniquely. For those same municipal strings, expected first IDs rose from 0 to 401. All 5,115 original forms retrieved their IDs. No responses on 5,115 conflicting Berlin postcode queries or 170 constructed controls absent from both sources (142 swapped street and number combinations and 28 gaps). Absence in both files cannot prove nonexistence. Nine labels remain unpaired. Municipal pairing checks text only and shares normalization rules with search. No independent entrance error was measured.

With the same Haar and postal data, SDB grew from 2,157,498 to 2,164,612 bytes. The 404 labels produced 428 forward keys including abbreviations. Both builds contained 23,241 grid entries. Querying the entries parquet for values containing :multi: returned only house keys.

### Street evidence (2026-12-30 UTC)

Use the full index from the original 11-state collection plus Haar and its corresponding entries parquet. Keep the same ignored cache between runs. Run the first block at 4c502aa and the second at 201ebe7. The municipal and registry source files stay local.

```sh
python bench/evidence.py
python bench/registry.py /path/to/register.csv --street
node_modules/.bin/tsx bench/evidence.ts before
```

```sh
for mode in strict expanded negative; do
  node_modules/.bin/tsx bench/evidence.ts "$mode"
done
```

Of 68,859 repeated house keys, 910 had distinct original street strings. Select different street labels in the same state with compatible or missing postcodes and a town matching the index key. The resulting 430 source queries intentionally concentrate ambiguity. At equal source quality, preferring the original spelling changed 199 first IDs, all towards the originating record. ID agreement rose from 199 to 398. All 430 remained ambiguous. The remaining 32 were cadastral district queries without postcodes from Mecklenburg-Western Pomerania with a higher-ranked candidate in Rhineland-Palatinate. No state or district was hardcoded.

For Berlin, Brandenburg, Saxony and Hamburg, the seeded sample takes up to 100 postcode-bearing points per state and form. Replace a title with its full form or shorten Platz. Of 1,099 constructed queries, the previous search recovered zero IDs and spelling mode recovered 220/220 Doktor, 177/177 Professor, 302/302 Sankt and 400/400 Pl. Neither removing the code nor substituting 00000 returned hits on those same 1,099 queries. These indexed controls test retrieval.

Among 54,338 distinct eligible registry strings, 1,994 met the street pattern. Requiring a point postcode at 6889d0c left house responses at 1,016. Allowing a unique matching postal locality with the same town and state raised that to 1,035. The 19 additions lack point postcodes. No previous registry answer changed. This is an exploratory text sample with no positional truth. Across all 3,523 original benchmark inputs strict first IDs including misses stayed unchanged. Output arrays count inputs, hits, first-ID agreement (unused for registry), ambiguous hits, state mismatches, street variants and hits with point postcodes.

### Cross-state collisions (2026-12-30 UTC)

After the street evidence experiment, retain the expanded IDs, the collision parquet and the unchanged full index. Use abb08be for the first two commands and 3d62c6d for the rest.

```sh
python bench/state_scope.py
node_modules/.bin/tsx bench/state_scope.ts before
node_modules/.bin/tsx bench/state_scope.ts current
node_modules/.bin/tsx bench/state_scope.ts scoped
for mode in plain nozip; do
  node_modules/.bin/tsx bench/score.ts roofs-ni "$mode"
  DE_STATE=NI node_modules/.bin/tsx bench/score.ts roofs-ni "$mode"
  COMPARE=nominatim node_modules/.bin/tsx bench/score.ts roofs-ni "$mode"
done
for panel in front-new-check front-new-audit sl-check-paired sl-confirm; do
  node_modules/.bin/tsx bench/score.ts "$panel" nozip
  case "$panel" in front*) code=HH ;; sl*) code=SL ;; esac
  DE_STATE="$code" node_modules/.bin/tsx bench/score.ts "$panel" nozip
done
```

Use spelling mode without postcodes and supply the known source state only in scoped runs. Sample 1,000 cross-state keys in seeded order excluding Neuendorf, with the municipality or district label matching the city key. Keep the earlier 32 failures and 20 successes for that locality separate. Output counts are inputs, hits, first-ID matches, wrong first states, ambiguous responses, state warnings and expected IDs among the first 20.

|Panel|Inputs|First ID before → scoped|Wrong state before → scoped|Still ambiguous with state|
|---|---:|---:|---:|---:|
|Previous failures|32|0 → 32|32 → 0|32|
|Previous successes|20|20 → 20|0 → 0|20|
|Other keys|2,063|996 → 2,026|1,064 → 0|73|

Unconstrained first IDs stayed fixed on all 2,115 inputs. On other keys the warning count rose from 2,015 to 2,063. State is supplied information. These controls measure retrieval under deliberate collisions and do not estimate general accuracy.

On the earlier Hamburg tree proxies without postcodes the first IDs were unchanged for 6,000 queries. The counts within 100 m were 2,581 and 2,608 out of 3,000 each. Both Hannover roof forms retained 23/23 within 100 m with and without the state, median 22 m and p95 59 m. Cached local Nominatim results on the same strings without a state filter gave 23/23, median 24 m and p95 57 m. These are repeated checks on the same sites. The Saarland holdouts have no indexed houses. With no postal code the unconstrained search returned 24 wrong-state hits on 1,000 paired queries and ten on 893 confirmation queries. With SL it abstained on all of them.

### Cologne permit proximity

Use the [City of Cologne LIS WFS](https://geoportal.stadt-koeln.de/wss/service/lis_extern_wfs/guest?REQUEST=GetCapabilities&SERVICE=WFS), [dl-de/zero-2-0](https://www.govdata.de/dl-de/zero-2-0), EPSG:25832. Download the three active layers to an empty local directory after preparing evidence-expanded.ids at 201ebe7. Keep the municipal file separate from the index.

```sh
set -e
mkdir -p .cache/lis
for layer in bis49kw bis149kw ueber149kw; do
  curl -fsS "https://geoportal.stadt-koeln.de/wss/service/lis_extern_wfs/guest?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=ms:$layer&OUTPUTFORMAT=application%2Fjson%3B%20subtype%3Dgeojson" -o ".cache/lis/lis$layer"
  sleep 2
done
python bench/cologne_lis.py .cache/lis
```

The only Cologne addition among the 19 recovered registry labels was 537 m from the nearest of 443 distinct municipal operating sites. They cover public street space and lack a street and house-number join. There is no confirmed site pair, so this is a review flag only. Exclude it from positional accuracy metrics.

### MV municipality and district experiment (2026-12-30 UTC)

Freeze the previous full index from de8ef61 and scope.json from the previous experiment. Use d93c7b8 for the input scripts, 5081c09 for the first joined lookup, 7c0e735 for within-town ranking and the latest code for parallel reads. The optional admin panel builds the complete new index alongside the baseline. A normal fresh full build uses the same join.

```sh
PANEL=admin python scripts/entries.py
PANEL=admin node_modules/.bin/sdb build
python bench/registry.py /path/to/register.csv --mv
python bench/mv.py
PANEL=full node_modules/.bin/tsx bench/mv.ts before
PANEL=admin node_modules/.bin/tsx bench/mv.ts fast
PANEL=admin node_modules/.bin/tsx bench/state_scope.ts mv
VARIANT=control-town node bench/local.mjs admin 100 30
VARIANT=control-both node bench/local.mjs admin 100 30
```

The 5,786 queries hash to a366aa19a2dfaba33ffaa119e648844a0255c84254cdc6ec85fdd84206c20f49. Arrays count inputs, hits, expected top IDs, wrong states, ambiguity, municipality labels, expected IDs in the first 20, and AGS on the first result. The registry has no expected IDs. No run supplies a state constraint.

Of 516,639 MV rows, 43,713 previously had a verified municipality. All 516,639 now have unique containment, agreeing codes and corroborating names across 724 municipalities and 3,456 populated cadastral districts out of 3,533 district polygons. There are 217,970 additional forward keys. The total house point count is unchanged. The full SDB grew from 597,325,879 to 602,140,416 bytes. The new entries and index steps took 281 seconds together on cached data.

Select one indexed point per district by hash, then 1,000 districts by hash with distinct town and district keys, excluding Neuendorf. These are deliberately hard retrieval checks. No coordinates or postcodes enter these queries.

|Input|Expected first ID before|First joined build|Ranked|Ambiguous after ranking|
|---|---:|---:|---:|---:|
|District alone|990|990|990|83|
|Municipality alone|16|976|971|109|
|Municipality OT district|0|1,000|1,000|0|

For town-only controls ranking gained two expected IDs and lost seven compared with the first joined build. All 1,000 expected IDs remained in the first 20. A postal center may favor central addresses over outlying districts. For the previous 32 failures, municipality alone retrieved all 32 first with 16 ambiguous. Adding OT and the district retrieved all 32 without ambiguity. The original district-only input still ranked another state first on all 32. Appending an invalid district suffix to all 1,032 combined inputs gave zero answers. The additional context is essential. On the earlier 2,063 unqualified cross-state controls, first-ID agreement stayed at 996 and wrong states changed from 1,064 to 1,054.

The separate MV registry panel has 829 eligible labels outside the previously sampled cities. With postcode, house answers increased from 487 to 654, with no wrong states. Removing postcodes gave 490 to 656 and retained two wrong states. Previously answered registry first IDs were unchanged after ranking. This measures response coverage only.

#### School directory agreement

[Landkreis Ludwigslust-Parchim](https://geoportal.kreis-lup.de/ows/gdimrh/schulen-lup?SERVICE=WFS&REQUEST=GetCapabilities), [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0), modified. Use the [school WFS snapshot](https://geoportal.kreis-lup.de/ows/gdimrh/schulen-lup?service=wfs&request=getfeature&typename=Schulen&version=1.1.0). The official school directory is separate from the index. The coordinate acquisition method is undocumented, so treat distances as agreement only. Use only street, number, town, postcode and geometry. From 99 features, retain 78 simple distinct addresses and exclude one with conflicting locations. Keep local files private.

```sh
python bench/mv_schools.py /path/to/schools.gml
for mode in plain nozip; do
  PANEL=full node_modules/.bin/tsx bench/score.ts mv-schools "$mode"
  PANEL=admin node_modules/.bin/tsx bench/score.ts mv-schools "$mode"
done
```

Both input forms had identical summary distances. These 77 development sites informed ranking. Misses count against coverage and the 100 m rate. Percentiles use answers only.

|Version|Answers|Within 100 m|Over 1 km|Median / p95 metres|
|---|---:|---:|---:|---:|
|Earlier index|66|63|0|10 / 94|
|Joined|74|67|2|10 / 195|
|Ranked|74|69|0|10 / 121|

The tail among answers remains worse than the earlier index. There is no independent survey or new Nominatim comparison for this panel.

#### Local performance

For 30 control-both calls with 100 ms simulated storage delay per read, median / p95 latency changed from 224.06 / 338.01 ms at 7c0e735 to 113.87 / 179.74 ms at f5f08e2. Reads fell from 92 to 62. All calls returned results and all 5,786 first IDs including misses matched across the optimization. With zero delay the medians were 15.54 and 15.83 ms. This small local workerd sample repeats the first input. It cannot establish production latency.

### MV school tail and separate aerial references, 2026-12-30 UTC

**Follow-up audit:** Only 32 of the 46 marks below were verified inside an address-matched school footprint. Three were inside schools at other addresses. The historical figures below include these mistakes. See the building audit at the end before interpreting them.

Code c7cb76a, previous implementation d4c6886. No state input or area fallback. The Landkreis Ludwigslust-Parchim directory above is a development check. Its position method remains unknown. On the 66 common answers all top IDs and distances stayed fixed. Nearest-rank p95 stayed at 94 m on that cohort. Of eight newly answered sites, six were within 100 m and two had only one candidate each, 195 and 424 m from the directory symbols. Both engines differed substantially from those symbols. The two indexed points were roughly 58 and 4 m from *other* school symbols respectively. The [regional school](https://www.rts-boizenburg.de/) and [gymnasium](https://www.elbe-gymnasium.de/) publish the directory numbers. Building assignments remain uncertain. No records were moved or suppressed.

Separate position source: [MV digital orthophotos](https://www.geodaten-mv.de/dienste/adv_dop?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities), © GeoBasis-DE/M-V 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), manually derived points. The WMS describes rectified aerial imagery. The address inventory supplies no roof coordinates for evaluation. For each zero-based sorted directory site, round the EPSG:25833 location to metres and request a square extending 150 m each way (WMS 1.3.0 GetMap, mv_dop, empty styles, EPSG:25833, 300 × 300, image/jpeg, dopmv{index}.jpg). Interpret likely school wings from roof shape, yards and sports facilities. Retain 46 marks, omit 31 unclear or shared sites. One pixel represents one metre. Roof choice, image vintage and campus extent introduce much larger uncertainty. These are independent image measurements with directory-guided site identification. The directory discrepancies were already known. This is an exploratory check with possible building misidentification, unsuitable for certification of entrances or residential accuracy.

Top result, with postcode. Counts use all inputs. Quantiles are metres among answers.

| Reference | System | Answered | ≤25 m | ≤50 m | ≤100 m | Median | p95 |
|---|---|---:|---:|---:|---:|---:|---:|
| Directory 77 | Earlier index |66|49|57|63|10|94|
| | Current default |74|54|62|69|10|121|
| | Spelling |76|56|64|71|10|121|
| | Local Nominatim |75|39|56|66|23|183|
| Roof 46 | Earlier index |38|26|35|37|18|70|
| | Current default |44|30|39|41|16|123|
| | Spelling |46|31|41|43|16|123|
| | Local Nominatim |44|30|38|39|11|197|

On 44 common roof answers, spelling and Nominatim had 41 and 39 within 100 m. Their medians and p95s matched the table. Nominatim had 42 matching house numbers among 44 results. Without postcodes spelling equals current default here and Nominatim counts and quantiles remain unchanged. As a post-hoc sensitivity check, 37 roof sites have no other directory symbol within 300 m. With postcodes, spelling and Nominatim had 36 and 32 within 100 m, with p95 of 69 and 169 m. Keep the unfiltered results primary. On the earlier 23 NI roofs both methods remained within 100 m throughout, with p95 of 59 and 57 m respectively.

Local Nominatim 5.2.0, address style, port 18085. [Geofabrik MV 2026-12-29](https://download.geofabrik.de/europe/germany/mecklenburg-vorpommern/mecklenburg-vorpommern-261229.osm.pbf), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. Comparator only. The clipped import can omit administrative context, POIs and competing towns. Results do not represent a national import. Use the pinned directory from above and retained pre-mv and full indexes. Run each tag in a separate process.

```sh
osmium extract -b 10.62,53.05,12.37,53.82 -s complete_ways mv.osm.pbf -o mv-box.osm.pbf
osmium tags-filter mv-box.osm.pbf nwr/addr:housenumber w/addr:interpolation w/highway nwr/place r/boundary=administrative,postal_code -o mv-sites.osm.pbf
python bench/mv_roofs.py /path/to/tiles
for panel in mv-schools roofs-mv; do
  for mode in plain nozip; do
    for tag in pre-mv full spelling nominatim report; do
      node_modules/.bin/tsx bench/school_tail.ts "$panel" "$mode" "$tag"
    done
    SPELLING=1 node_modules/.bin/tsx bench/score.ts roofs-ni "$mode"
    COMPARE=nominatim node_modules/.bin/tsx bench/score.ts roofs-ni "$mode"
  done
done
```

### Residential buildings and school location audit, 2026-12-30 UTC

At 396af41, using the unchanged full index and the same isolated Nominatim 5.2.0 MV import described above. [ALKIS buildings](https://www.geodaten-mv.de/dienste/alkis_wfs_einfach?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetCapabilities) and [orthophotos](https://www.geodaten-mv.de/dienste/adv_dop?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities) © GeoBasis-DE/M-V 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), modified. Directory attribution and terms as above.

**These results measure consistency.** The MV index and building labels can share ALKIS lineage. The aerial marks come from a separate observation, but assigning a mark to an address relies on a cadastral polygon. Even an exact footprint hit gives no entrance guarantee. Keep these results separate from fully independent evaluations.

Use the [Boizenburg WFS window](https://www.geodaten-mv.de/dienste/alkis_wfs_einfach?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=ave:GebaeudeBauwerk&SRSNAME=EPSG:25833&BBOX=215138,5922769,216588,5924069,EPSG:25833) saved as boizb. The pinned response has 2,105 features. Select AGS 13076014, Wohnhaus with a label, then expand comma-separated numbers before matching. An initial parser treated 56 lists as single addresses. Discard that run. The corrected sample has 620 single-number buildings and 56 multi-number buildings accounting for 192 more queries. A number count does not establish the number of dwellings. Use Boizenburg/Elbe with 19258, repeat without postcode and repeat with Boizenburg and postcode. Do not pass a state. Verify input hashes and score the first answer for each identical string. All three forms gave the same aggregate counts and rounded quantiles. Neither tool saw the target polygons or aerial marks during lookup.

| Measure | Full default | Local Nominatim |
|---|---:|---:|
| Answers / 812 | 812 | 812 |
| House-level or matching number tag | 812 | 802 |
| Point in or on expected footprint | 812 | 760 |
| All numbers in footprint / 676 buildings | 676 | 643 |
| Within 25 m of roof mark / 228 addresses | 208 | 208 |
| Within 50 m / 228 | 228 | 227 |
| All numbers within 25 m / 167 roofs | 153 | 155 |
| Median / p95 to roof mark, m | 5.4 / 27.6 | 2.7 / 28.0 |

For the manual check use two rows of five adjacent WMS squares, starting at EPSG:25833 (215250, 5922900), 250 m sides, 500 pixels per side, same layer and format as the earlier MV check. Move east first, then north. Mark apparent roof centers before overlaying the footprints. Of 187 marks, keep one strictly interior mark per unambiguously matched residential building, yielding 167 roofs. The first five tiles were checked before the second five. This convenience sample favors clear roofs. Of 228 queries, 147 have one number per building. Their respective p95s were 9.4 and 7.6 m. For the other 81, one shared roof mark per building gave 32.1 and 32.6 m. A long block can have many legitimate entrance positions. Moving the address points to the roof center would lose that distinction.

Keep residential records, marks and individual results private. On the retained snapshot the local .cache/roof-marks.txt has one line per marked tile, zero-based tile index then integer column/row pairs from top left. Without this file the footprint checks still run. Hashes guard against changed inputs. WFS timestamps change on a fresh request, so review new snapshots before repinning. Use the school files and comparator from the previous section. For each directory site request the same WFS type over a 440 m square around the rounded EPSG:25833 symbol, saving mvsb followed by the zero-based index. For Boizenburg include the larger window too.

```sh
python bench/mv_buildings.py /path/to/boizb
for system in de nominatim; do
  for mode in plain nozip short; do
    node_modules/.bin/tsx bench/mv_sites.ts homes-mv "$mode" "$system"
  done
done
for system in de spelling nominatim; do
  node_modules/.bin/tsx bench/mv_sites.ts mv-schools plain "$system"
done
python bench/mv_buildings.py /path/to/boizb --report
python bench/mv_school_audit.py /path/to
```

#### School audit results

The [town directory](https://www.boizenburg.de/stadtleben/bildung-und-sport/schulen/) and named school footprints support the two addresses. The [regional school history](https://www.rts-boizenburg.de/Das-sind-wir/Schulhaus/) records renovations during operation. No relocation was established. The directory symbols lie 405 and 156 m from the corresponding named footprints. The full index returned points inside both, while the comparator points were 5.4 and 5.8 m outside. These distances measure the nearest building edge for outside points. Reporting zero for containment does not imply zero positional error.

Across 77 symbols, 65 had a school-use polygon with matching street and number in the search window after folding case, punctuation and Str. endings. Four symbols lay over 100 m from the corresponding building. On all 65 the full index returned a point inside or on the boundary. Local Nominatim did so for 49. The remaining 12 directory entries lack a verified match under this procedure.

Of the 46 earlier roof marks, 32 fell inside a matching footprint, three inside a school with a different address, three outside an available matching footprint and eight lacked a match with no identified conflict. Two marks were over 100 m from the expected building and within 10 m of a different school. Keep the original figures for traceability only. On the 32 verified marks, default and spelling both returned 26 within 25 m and 32 within 100 m, median 14.4 m and p95 32.8 m. Nominatim returned 27 and 31, median 7.7 m and p95 34.8 m. This post-hoc subset favors address agreement with the index source. The new p95 describes a different cohort and distance calculation (EPSG:25833 planar, unrounded before ranking). It does not demonstrate an algorithmic gain.
