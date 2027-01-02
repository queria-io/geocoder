# New Zealand benchmark · 30 December 2026 UTC

National search data, regional external evaluation. Matching frozen at 25eedea. The external reference is a council rating parcel, not a verified residential entrance. Address spelling may share a municipal origin with the national register. Consequently **no fully independent national accuracy figure is available**.

## South Taranaki

South Taranaki District Council [Assessment](https://www.arcgis.com/home/item.html?id=9500c6f5a6c14d84a8dc1171b5ab65ba) 1793300477551, CC BY 4.0, adapted by computing centroids. The authority describes boundaries derived from cadastral parcels, sometimes split manually, and its internal rating database. No AIMS point or geocoder output supplies the reference location. No rating record enters the index. Property type is missing for 15,447 of 15,821 features. Use plot size only as plot size.

[Sampling and reproduction](bench/README.md). Retain 10,613 unique numbered single-ring plots with interior centroid and no crossing of the 2 km split grid. Of these, 9,411 are development sites. The unseen 1,202 sites were evaluated only after freezing the search method. Block allocation is deterministic and clusters the sample geographically. Identifiers, private inputs and per-record results are excluded. Only address text is sent to each local engine.

|Run|Inputs|Answered|Authority correct|Number returned|Median / p90 / p95 m|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|---:|---:|---:|
|Development, initial|9,411|9,159|9,159|9,159|12 / 40 / 89|8,761|58|
|Development, final|9,411|9,179|9,179|9,159|12 / 38 / 80|8,834|4|
|Held out, NZ Worker|1,202|1,172|1,172|1,165|17 / 90 / 274|1,068|0|
|Held out, Photon 1.3.0|1,202|1,194|1,192|1,172|18 / 136 / 399|1,056|13|

Photon uses a regional spatial extract of the 2026-12-27 NZ dump (© OpenStreetMap contributors, ODbL). Its narrower candidate pool can reduce collisions. The NZ Worker has national candidates. This is a system comparison, not an isolated test of ranking. No general conclusion about other regions or engines follows. Authority is evaluated against the council name. For Photon an explicit district name in the returned administrative fields is used. A numbered hit means the engine returned a house number, without implying that it is correct. Seven held-out Worker results were interpolated. Photon geometry provenance cannot be inferred from a returned number.

|Held out|≤10 m|≤25 m|≤50 m|≤100 m|≤250 m|Top 3 / 5 within 100 m|
|---|---:|---:|---:|---:|---:|---:|
|NZ Worker|255|854|993|1,068|1,112|1,068 / 1,068|
|Photon|252|829|971|1,056|1,110|1,060 / 1,060|

Within 100 m as a share of all inputs is 88.85% vs 87.85%. Among answers it is 91.13% vs 88.44%. Percentiles use answered records and nearest ranks. Distances use the shared rounded local approximation. Missing replies do not count as far errors. The Worker returned 22 fewer answers, seven fewer numbered hits and 20 fewer correct authority labels. With plots below 1,000 m² it placed 340 of 346 within 100 m. At 1,000 to under 10,000 m² this was 636 of 654. At 10,000 m² and above only 92 of 202 met that threshold. A driveway and the plot centre can be far apart. Large parcels and non-matching locality labels need independent building and access evidence.

## National matching controls

* 1,200 register sites, up to five per authority and number class. The initial and final versions each recovered all source IDs.
* The same 1,200 after punctuation, case, road type and country variants. Source ID recovery improved from 1,186 to 1,200. Municipality is absent on one source row.
* 1,200 sites allocated by 2023 census population, with Auckland local boards combined. All source IDs recovered. Population and dwellings supplied by Stats NZ, CC BY 4.0.

These samples have no postcodes. They test retrieval of indexed points. They cannot establish residential accuracy, completeness of unregistered buildings, postal deliverability or resilience to arbitrary errors.

The development road-only control (no address points) returned 59 of 200 sites, 15 within 100 m, nine over 1 km. This fallback is disabled. See [LINZ addressing roads](https://www.arcgis.com/home/item.html?id=09ff3b0ab03f498f96170a8ee7d3ab5f), Crown copyright (c) - Land Information New Zealand, CC BY 4.0, line midpoints derived here.

## Resource measurements

Node 24, SDB 0.22.0. Nationwide point and reverse files used 119,672,903 bytes. Input preparation, SDB build and bundle took 153 s on the initial run after Parquet creation. The separate place ranking index adds 21,860 bytes. Linux workerd via Miniflare 5.20261208.1, 100 single requests, then a separate delayed run. The first input is repeated once. A new process starts for each condition. Linux CPU ticks include runtime overhead and peak resident size includes the entire process.

|Case|First / second ms|p50 / p95 / p99 ms|Mean CPU ms|Mean reads / bytes|Peak KiB|
|---|---|---|---:|---|---:|
|NZ|228 / 35|26 / 48 / 228|17.5|1.02 / 36,075|131,688|
|NZ, 100 ms per read|546 / 127|122 / 157 / 258|14.3|1.02 / 36,075|118,608|
|NZ, ten batches of 25|702 / 389|286 / 702 / 702|290|25.2 / 888,896|154,952|
|Japanese town-index fixture|200 / 25|15 / 26 / 45|5.3|2.02 / 293|107,216|
|Same fixture, 100 ms per read|562 / 229|220 / 263 / 301|7.6|2.02 / 293|104,864|

Zero HTTP errors in these timed requests. The Japanese fixture exercises only the transport and two town records. Equal national speed, production latency, billed CPU and compliance with the isolate memory limit are unverified.

In a separate instrumented run, the largest of ten post-batch V8 used-heap plus backing-store samples was 47,745,548 bytes. These snapshots can miss in-request peaks.

## Additional geographic audit and subsequent change

[TRC Property Rating](https://www.arcgis.com/home/item.html?id=73214348e9a242349384bf18d116618b), revision 1792612237515. Contains data sourced from Taranaki councils and partners and licensed for reuse under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We computed interior plot centroids. Of 38,441 records intersecting the northern envelope, 31,775 passed the filters in the [protocol](bench/README.md). Boundary and spelling provenance are insufficient for independent evaluation. There is no authority label in this sample.

|Version|Answered|Number returned|Median / p90 / p95 m|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|---:|
|Before inspecting northern results|22,656|22,542|11 / 33 / 69|21,936|5|
|After adapting number spacing|28,625|28,511|11 / 31 / 64|27,776|8|

The second row is **development** performance. Existing answers were preserved. Of 5,969 additional answers, 5,840 were within 100 m and three were beyond 1 km. The southern development sample gained six answers, all within 100 m. The three national control runs produced byte-identical prediction files. The original southern held-out scores and timing table above apply to the earlier method. A fresh external sample is needed to assess the change.

## Follow-up on building location and retrieval cost

The original southern check fold remains closed to tuning. These additional measurements use **development data**. On the existing register and after number-spacing support, keeping only [single-roof plots](bench/README.md) leaves 2,073 southern and 10,216 northern sites. The two sets share no building IDs. Predictions were held fixed as the reference location changed.

|Region and reference|Answered|Median / p95 m|Within 10 m|Within 100 m|
|---|---:|---:|---:|---:|
|South, plot|2,035|11 / 35|929|2,013|
|South, roof|2,035|9 / 30|1,264|2,017|
|North, plot|9,963|9 / 27|5,810|9,883|
|North, roof|9,963|8 / 25|6,663|9,906|

The choice of reference changes the 10 m count by 1,188 across both samples and the 100 m count by only 27. Multi-building farms and complexes are systematically excluded. Roof outlines are separate from the point index. A roof centre is neither evidence of occupancy nor an entrance survey. These results cannot establish independent residential accuracy.

### Block size experiment

With matching fixed at 734e68d, only the main SDB read setting changed. Two fresh local workerd runs per setting used the same 100 inputs. A separate run used ten batches of 25. All three output files matched byte for byte between settings.

|Budget|Main index bytes|Mean CPU ms, runs 1 / 2|Mean bytes per single|Batch CPU ms|
|---|---:|---:|---:|---:|
|256 KiB|119,672,903|17.5 / 18.2|36,075|422|
|16 KiB|125,730,577|9.2 / 8.0|10,993|138|

The first request read 94,875 bytes with the smaller blocks, up from 67,977. A new directory is more expensive on cold starts. The smaller blocks cut warm reads enough to justify the increase. A separate 21,860-byte place index remains unchanged.

With the new range handling and 16 KiB budget, the same workerd harness measured the following. These results include cold starts.

|Condition|First / second ms|p50 / p95 / p99 ms|Mean CPU ms|Reads / bytes|Peak KiB|
|---|---|---|---:|---|---:|
|Single|311 / 33|16 / 32 / 81|6.7|1.02 / 10,993|118,964|
|100 ms per read|490 / 132|116 / 159 / 290|10.0|1.02 / 10,993|118,596|
|25 inputs|304 / 118|192 / 304 / 304|162|25.2 / 261,979|136,696|

No HTTP errors. In a separate run the largest of ten post-response heap and backing-store samples was 17,618,187 bytes. Whole-process peak RSS and these samples cannot certify isolate memory use during execution.

### Number fallback results

The updated method returned 9,190 of 9,411 southern development inputs and 29,492 of 31,775 northern inputs. Of 872 additional answers, 867 were within 100 m of the plot centre. No existing answer changed. Range midpoints account for 165 additions. The other 707 are ambiguous parent points, counted as numbered replies but never as confirmed units. Counts over 1 km remained four and eight respectively. Among the single-roof cohorts, the new results placed 2,017 southern and 9,917 northern inputs within 100 m of the roof centre. All three national control outputs remained byte-identical.

The same regional Photon configuration was evaluated on two deterministic 200-site roof panels within its window. The filter excluded 465 northern sites before sampling. These are development comparisons on predominantly single-structure plots. Neither engine saw reference geometry.

|Panel|Engine|Answered|Numbered|Median / p95 m|Within 100 m|Over 1 km|
|---|---|---:|---:|---:|---:|---:|
|South|NZ|193|192|8 / 28|193|0|
|South|Photon|196|191|8 / 52|193|1|
|North|NZ|197|197|8 / 25|195|0|
|North|Photon|200|198|7 / 44|195|2|

The systems tied on the all-input 100 m count. The Worker missed six more inputs across the panels. No panel prediction changed after enabling the ambiguous parent fallback.

## Waimakariri District, South Island

[Protocol, attribution and commands](bench/WAIMAKARIRI.md). Contains data sourced from Canterbury Maps and partners licensed for reuse under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Waimakariri District Council orthophoto outlines, CC BY 4.0. Plot and roof centroids computed here.

On 30 December 2026 UTC the input comprised 30,649 council rating polygons and 70,560 orthophoto features. After land use, label and geometry filters, the spatial split retained 14,612 development and 4,615 confirmation records. We compared the national Worker with a local regional Photon 1.3.0 import of 99,935 documents. All confirmation centroids fell inside the import window. Every query includes the district. The district assigns numbers reported to LINZ, so **these are regional supplemental results with shared numbering provenance**.

### Development

Version 237469f left 548 unanswered. Of these 405 carried a PVT annotation and 97 a state highway annotation. Requiring a unique place-qualified register hit after removing a recognized road annotation added 460 answers, 453 within 100 m. Previously returned answers were unchanged. Counts over 1 km remained at 20. Of these, 19 had competing points. A separate experiment allowing abbreviated district names in northern Taranaki introduced two distant results and was rejected.

### Confirmation, frozen at b2440b1

|Reference and engine|Inputs|Answered|Correct district|Numbered|Median / p90 / p95 m|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|---:|---:|---:|
|Plot, NZ|4,615|4,587|4,587|4,577|12 / 88 / 120|4,220|2|
|Plot, Photon|4,615|4,598|4,598|4,573|13 / 85 / 119|4,241|9|
|Roof, NZ|1,565|1,555|1,555|1,551|10 / 15 / 18|1,546|1|
|Roof, Photon|1,565|1,565|1,565|1,553|10 / 16 / 18|1,554|0|

|Reference and engine|≤10 m|≤25 m|≤50 m|≤250 m|Top 3 / 5 within 100 m|Within 100 m, all / answered|
|---|---:|---:|---:|---:|---:|---:|
|Plot, NZ|1,695|3,660|3,867|4,569|4,221 / 4,221|91.44% / 92.00%|
|Plot, Photon|1,672|3,662|3,885|4,567|4,244 / 4,244|91.90% / 92.24%|
|Roof, NZ|943|1,528|1,540|1,554|1,547 / 1,547|98.79% / 99.42%|
|Roof, Photon|934|1,532|1,546|1,565|1,554 / 1,554|99.30% / 99.30%|

The Worker used 4,577 register points and ten interpolated locations on the plot cohort. Photon geometry provenance remains unknown. All-input proximity by land use follows. Each cell gives NZ / Photon counts within 100 m.

|Actual use|Plot inputs|Plot hits|Roof inputs|Roof hits|
|---|---:|---:|---:|---:|
|Residential single|3,681|3,658 / 3,657|1,530|1,519 / 1,527|
|Residential multi|55|54 / 55|7|7 / 7|
|Lifestyle single|803|458 / 476|27|19 / 19|
|Lifestyle multi|76|50 / 53|1|1 / 1|

Residential plot hits tied at 3,712 of 3,736. The net 21-hit deficit came from lifestyle plots. In that stratum Photon alone was within 100 m on 31 inputs, the Worker alone on ten. Only 28 of the 879 lifestyle plots passed the single-roof filter. The data cannot distinguish many driveway, roof and plot-centre differences. A direct entrance or dwelling reference is needed. On roofs eight additional Photon successes corresponded to missing Worker answers. The remaining disagreements at 100 m cancelled in the aggregate. These two reference cohorts overlap and must not be added.

## Numeric routes and Canterbury districts, 2026-12-30 UTC

The national index contains 2,437,919 current points. [Reproduction, sources and filters](bench/CANTERBURY.md). The following register tests measure known-ID recovery. Top-k in these two rows means exact ID.

|Generated input|n|Previous top 1|Current top 1|Current top 3|Current top 5|
|---|---:|---:|---:|---:|---:|
|State highway, 41 authorities|16,207|4,058|16,205|16,207|16,207|
|Town or repeated district plus authority, 67 authorities|3,586|360|3,573|3,583|3,583|

All generated inputs received answers. Two route labels had several indistinguishable IDs. All 13 first-choice errors on authority probes exceeded 1 km. Ten were ambiguous ties and three selected a registered place over repeated district evidence. Four of the errors already occurred before the change. These tests deliberately include unusual strings and do not measure their frequency.

### External plot references

Contains data sourced from Canterbury Maps and partners licensed for reuse under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). District names were supplied. Council and register street labels can share origins. The panels do not measure independent nationwide performance. Photon 1.3.0 used a separate regional import for each group from the 2026-12-27 NZ dump, © OpenStreetMap contributors, ODbL. All sampled centroids were inside the respective windows. Competing places outside the windows were excluded for Photon. Both systems received identical text, no postcode and no coordinate hint.

The first three districts became development data after the initial evaluation revealed repeated place names. That initial result remains in the table. The last two districts were scored after freezing the method at cd141d5. Counts use all inputs, except quantiles in metres use answers. Number denotes a result with house-number granularity. Top 5 means any result within 100 m of the plot centroid. Inside includes the plot boundary.

|Group and method|n|Answers|Number|District|Median|p95|Within 100 m|Over 1 km|Top 5|Inside|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|Development, initial|7,214|6,285|6,274|6,285|14|111|5,916|1|5,917|6,272|
|Development, revised|7,214|7,089|7,075|7,089|14|119|6,620|2|6,621|7,073|
|Development, Photon|7,214|7,210|7,136|7,210|12|134|6,651|38|6,674|7,038|
|Check, revised|11,473|10,645|10,628|10,645|14|112|10,041|8|10,045|10,586|
|Check, Photon|11,473|11,467|11,324|11,451|14|156|10,538|68|10,616|11,174|

The previous version on the same check had 10,480 answers, 9,991 within 100 m, eight over 1 km and a 92 m p95. The revision added 165 answers, 50 within 100 m. No existing first-result distance increased. Answered-only p95 rose to 112 m.

On all check inputs the Worker reached 87.52% within 100 m against 91.85% for Photon. Among answers the rates were 94.33% and 91.90%. Only the Worker succeeded on 35 inputs and only Photon on 532. In 527 of those 532 the Worker abstained. Hurunui accounted for 429 of the net 497 fewer successes. Photon exceeded 1 km on 50 inputs where the Worker abstained.

|Check stratum|Inputs|Worker within 100 m|Photon within 100 m|
|---|---:|---:|---:|
|Residential single|9,734|9,138|9,530|
|Residential multi|591|562|574|
|Lifestyle single|1,089|328|415|
|Lifestyle multi|59|13|19|

The national Worker returned a point inside the reference plot but over 100 projected metres from its centroid 581 times, including 515 lifestyle properties. Photon did so 715 times. Counts within 25 m of the plot were 10,624 and 11,234 respectively. The distance to a polygon cannot distinguish several dwellings sharing land. No plot geometry entered either search request.

A post-score spatial audit of 828 unanswered check plots found 23 without a current same-district point inside, 153 with no literal first-token number match among their points, 60 with a matching number but a different road string and 592 with both number and folded road prefix. Of these 592, 575 were in Hurunui. A matching prefix may leave extra tokens. This analysis cannot establish that every such point is correct.

### Local workerd rerun

Same performance protocol as above. No HTTP errors. Reads are mean calls per request. CPU estimates use process ticks and peak memory is process high-water RSS. The Japanese two-row fixture measures transport only.

|Condition|Requests|First / second ms|p50 / p95 / p99 ms|CPU ms|Reads / bytes|Peak KiB|
|---|---:|---:|---:|---:|---:|---:|
|NZ|100|111 / 14|5.6 / 15.2 / 19.7|3.8|1.02 / 10,993|118,920|
|NZ, 100 ms per read|100|542 / 125|117 / 199 / 361|9.8|1.02 / 10,993|117,824|
|NZ, 25 per batch|10|323 / 139|127 / 323 / 323|107|25.2 / 261,979|136,596|
|Japanese fixture|100|82 / 17|11 / 22 / 27|5.5|2.02 / 293|105,668|
|Japanese fixture, 100 ms per read|100|515 / 222|220 / 270 / 403|10.1|2.02 / 293|103,960|

The batch process exceeded 128 MiB RSS. In a separate run with identical responses the maximum sampled V8 used heap plus backing store after a batch was 18,673,451 bytes. Neither measure establishes peak isolate memory or production compliance.

## Official road bodies and locality names, 2026-12-30 UTC

[Protocol and commands](bench/CANTERBURY.md). Worker fb6c799 and baseline 9113e9a share the national index of 2,437,919 current points. The expanded places SDB uses the official road and locality files. The first trial required a unique road before considering the house number. The revision can resolve competing road types when all candidates share a prefix and only one matches the number. The following two tests have different reference standards.

### Dependent spelling probes

Across 67 authorities, exact first-choice address ID matches rose from 3 to 4,282 of 5,257 generated forms. The intermediate trial matched 4,173. All returned first IDs agreed with the source on this sample. The revised method matched 2,411 of 2,680 road-body inputs, 1,871 of 2,574 additional names and none of three major-name controls. Three additional-name probes already worked via earlier paths. These are constructed examples with full authority context.

### Geographic development

Contains data sourced from Canterbury Maps and partners licensed for reuse under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The comparison measures distances to derived plot centroids. The authority was provided and the original street labels can share lineage with the national address register. Treat this as a regional test of council input formats. None of the council records entered the search index.

|Timaru, 15,718 plots|Answered|Within 100 m|Over 1 km|Median / p95 m among answers|
|---|---:|---:|---:|---:|
|Previous|82|80|0|11 / 62|
|Unique road trial|12,143|11,808|0|11 / 75|
|Revised|13,014|12,670|0|11 / 73|

The previous method required road types that are often absent here. All 12,932 extra answers used road_name_body. No previous first result became more distant. Single residential plots had 10,755 successes within 100 m out of 12,867. Multi-residential plots had 422 of 952. Of the 530 unanswered multi-residential inputs, 358 had a hyphenated first token. Assigning a range to a specific unit would require stronger evidence.

### Geographic check and local comparator

The full check covers 25,816 qualifying Selwyn plots and 746 qualifying Waitaki plots in the Canterbury service. The sample is dominated by Selwyn. Of 26,562 inputs the Worker answered 26,013, with 25,965 address points and 48 interpolations. Median and p95 among answers were 11 m and 141 m. There were 23,894 first results within 100 m and 40 over 1 km. Of those 40, 38 were marked ambiguous and 36 had a candidate within 100 m in the first five. None of the new name variants fired. The results cannot establish an improvement on these original strings. Of the answers, 25,939 were inside the plot and 2,081 were inside but over 100 projected metres from its centroid.

Photon 1.3.0 ran locally with a 464,405-document regional import from the 2026-12-27 NZ dump, © OpenStreetMap contributors, ODbL. This limits competing candidates outside the region. The Worker used its national index. Both received the same text and requested up to five results. The check panel weights the districts equally, 250 each. The Timaru panel is a development subset. No panel should be added to its parent cohort.

|Panel and method|n|Answers|Number|District|Median / p95 m|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|---:|---:|---:|
|Timaru, Worker|250|208|208|208|12 / 65|204|0|
|Timaru, Photon|250|250|250|250|12 / 70|243|3|
|Check, previous|500|452|450|452|11 / 99|430|0|
|Check, revised|500|452|450|452|11 / 99|430|0|
|Check, Photon|500|482|473|479|10 / 139|447|5|

In Timaru all 39 additional Photon hits occurred on abstentions. In the check, both systems were within 100 m on 425 inputs. The Worker alone succeeded on five and Photon alone on 22. Selwyn tied at 230 hits. Waitaki accounted for the 17-hit deficit. Answered-only rates in the check were 430/452 and 447/482. The all-input rates were 86.0% and 89.4%. The results do not establish national superiority.

### Post-check omission test

The full original check returned byte-identical candidate lists before and after the revision. To test transfer of the rule we subsequently removed the terminal road type from 250 eligible check panel strings, 226 in Selwyn and 24 in Waitaki. No changes were made to matching after this diagnostic. These edited inputs overrepresent Selwyn.

|Method|Answered|Number|Median / p95 m|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|---:|
|Previous|0|0|unavailable|0|0|
|Revised|230|230|10 / 132|215|0|
|Photon|250|246|9 / 179|225|5|

The Worker alone was within 100 m on five inputs and Photon alone on 15. The Worker abstained on all 15. This stress test measures tolerance to a specific omission and does not estimate its prevalence.

### Cache isolation, local workerd

After freezing the matcher, ea058e8 separated the SDB memory maps. All ordered results on the 100 Timaru panel singles matched before and after, including the delayed runs. Each run starts cold. Delay is simulated per read. CPU uses process ticks. The national control uses the existing population probe protocol. Machine load can affect timing. Mean reads equal the observed serial waves here.

|Input and configuration|First / second ms|p50 / p95 / p99 ms|Mean CPU ms|Reads / bytes|Peak RSS KiB|
|---|---:|---:|---:|---:|---:|
|Timaru shared|157 / 76|46.8 / 75.4 / 120.4|27.8|4.16 / 107,653|144,660|
|Timaru separate|168 / 45|15.8 / 37.4 / 49.5|10.7|2.22 / 23,625|130,864|
|Timaru shared, 100 ms delay|729 / 462|455 / 677 / 835|35.7|4.16 / 107,653|143,840|
|Timaru separate, 100 ms delay|759 / 227|229 / 363 / 628|19.9|2.22 / 23,625|128,756|
|National control separate, 100 singles|143 / 28|10.2 / 25.6 / 63.4|6.4|1.02 / 10,993|118,848|
|Timaru separate, ten batches of 25|338 / 153|127 / 351 / 351|167|52.6 / 550,523|173,272|

No timed HTTP errors. Batch RSS exceeded 128 MiB. With the inspector enabled the highest sampled post-response V8 heap plus backing store was 38,947,619 bytes. Neither metric establishes the peak isolate footprint or production performance.

## Same-name roads, 2026-12-30 UTC

[Protocol, inputs and split](bench/COLLISIONS.md). The national register has 23,432 exact authority, road and number groups with multiple current points, covering 51,679 points in 56 authorities. In 23,414 groups every member has a different non-null locality. These counts describe the register. They do not estimate the frequency of incomplete input.

### Register ID test

The 3,866 sampled points included 1,886 distinct input strings without locality and 3,862 with locality. Without locality both versions reached 1,886 exact first IDs, 3,861 in the first three and 3,866 in the first five. With locality, first-choice ID recovery rose from 3,860 to 3,862 and all IDs appeared in the first three. The remaining four first-choice misses are indistinguishable on the supplied text. Each distinct string has one first result, so changing a tie-break alone cannot raise the total.

### Council development data

Contains data sourced from Canterbury Maps and partners licensed for reuse under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Use distances to internal rating-plot centroids, with the authority supplied. A plot is not a dwelling entrance. The council and register may share street labels. None of these cohorts constitute independent national validation.

On 175 multi-candidate responses among 46,955 previous development inputs, existing ordering gave 151 within 100 m. Preferring the road with more registered points gave 128, the larger suburb 149, the larger town 150 and greater reported locality population 149. All four alternatives were rejected.

The four development districts were Timaru, Mackenzie, Kaikoura and Waimate. The following comparisons use identical locality-qualified queries across versions. The first trial checked supplied locality or town after a missing road type. The revision also distinguished homonymous road IDs by their registered localities. The two cohorts overlap.

|Cohort|Inputs|Previous answers / within 100 m|First trial|Revised|
|---|---:|---:|---:|---:|
|Sample|12,212|6,327 / 5,960|10,148 / 9,669|10,782 / 10,302|
|Repeated labels|826|28 / 28|193 / 190|695 / 690|

No previously answered first point became more distant. Timaru accounts for 796 of the repeated labels. This is primarily a test of missing road types in one local format.

### Christchurch geographic check

The method was frozen at d723025 before scoring Christchurch. Of 188,565 council records, 151,089 met the paired eligibility criteria. On the original check inputs the previous and revised versions returned identical ordered candidates. Adding the council locality changes the query, so comparisons between rows below measure the effect of input fields.

|Input form|Inputs|Answered|Median / p95 m among answers|Within 100 m|Over 1 km|Top 5 within 100 m|
|---|---:|---:|---:|---:|---:|---:|
|Sample, street and authority|5,000|4,983|9 / 22|4,950|6|4,956|
|Sample, locality included|5,000|3,359|9 / 22|3,340|0|3,340|
|Repeated, street and authority|964|962|11 / 13,613|788|168|954|
|Repeated, locality included|964|648|10 / 26|641|0|641|

All 168 distant repeated-label answers were marked ambiguous. With locality supplied, 128 moved within 100 m and 39 became unanswered. Another 275 formerly close answers became unanswered. Stricter locality matching reduces coverage. The separate unique-street control reached 4,956 within 100 m on 5,000 inputs.

### Local Photon comparison

Each cell shows Worker / Photon counts for the same 500 records. Photon 1.3.0 uses the previous regional import of 464,405 documents, © OpenStreetMap contributors, ODbL, 2026-12-27 dump. The Worker uses the national SDB. These panels are subsets of the check. They share the same eligibility and geographic limitations.

|Panel|Answers|Number|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|
|Sample, authority|498 / 500|498 / 498|496 / 496|1 / 2|
|Sample, locality included|344 / 500|344 / 494|343 / 492|0 / 3|
|Repeated, authority|500 / 500|500 / 500|410 / 407|86 / 88|
|Repeated, locality included|338 / 500|338 / 476|333 / 450|0 / 13|

All 149 additional Photon successes on the sample with locality were Worker abstentions. The repeated-label panel with locality had four Worker-only and 121 Photon-only successes. A lower count over 1 km must be read together with the unanswered count.

### Performance on local workerd

Use the national control as before. For the locality workload, concatenate the four development repeated-place cohorts in the order in the protocol. Use the first 100 as single requests and the first 250 as ten batches of 25 with run.mjs. Ordered predictions matched the Node run. All timed requests succeeded. CPU is estimated from process ticks.

|Workload|First / second ms|p50 / p95 / p99 ms|Mean CPU ms|Mean reads / bytes|Peak RSS KiB|
|---|---:|---:|---:|---:|---:|
|National control|79 / 15|7.2 / 15.4 / 20.0|4.5|1.02 / 10,993|118,756|
|Locality singles|120 / 26|13.2 / 33.8 / 100.2|9.8|2.90 / 32,697|129,732|
|Locality, 100 ms delay per read|925 / 331|220 / 331 / 468|15.1|2.90 / 32,697|132,388|
|Locality batches|156 / 118|107 / 156 / 156|107|52.2 / 560,895|171,720|

With simulated delay, the locality singles averaged 1.97 observed serial read waves. The places tree grew from 1,250,030 to 1,301,320 bytes. Batch process RSS exceeded 128 MiB. Peak isolate memory, production timings and billing remain unverified.

## Town order and Queenstown Lakes, 2026-12-30 UTC

[Reproduction, filters and attribution](bench/ORDER.md). Same national SDB build, a13632b and 042958d. The matching probes use registered addresses. With the town before the separate locality, first-choice ID matches rose from 1 to 6,616 out of 6,616 sites. Conventional order retained all 6,616. Neither build answered any of the 6,616 invalid-locality variants. These are dependent parsing tests.

|Canterbury development input|N|Answered|Within 100 m|Over 1 km|Median / p95 metres among answers|
|---|---:|---:|---:|---:|---:|
|Locality supplied, before|12,212|10,782|10,302|0|13 / 93|
|Locality supplied, after|12,212|11,562|10,990|1|13 / 100|
|Repeated street labels, before|826|695|690|0|12 / 28|
|Repeated street labels, after|826|697|691|0|12 / 29|

All 780 newly answered rows in the first comparison were from Kaikoura. No previous answers changed. Of these, 778 fell inside or on the rating plot and all were within 25 m of it. The point over 1 km from the centroid was inside its plot. This does not prove entrance accuracy. The repeated-label group can overlap the larger sample.

### External property-centre proxy

Queenstown Lakes District Council Building Consents, 45,617 filtered records, 23,643 property identifiers and 20,793 eligible properties. All supplied strings lacked commas, so this check measures regional performance and cannot test the new rule. Both bundles returned identical results. No building use restriction was applied. This is a regional property proxy with uncertain shared lineage, unsuitable for a national independent accuracy claim.

|Run|N|Answers|Number|Correct authority|Median / p95 m|Within 100 m|Over 1 km|Top 3 / 5 within 100 m|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
|NZ full sample|20,793|17,516|17,246|17,516|11 / 70|16,906|28|16,906 / 16,906|
|NZ paired|500|425|418|425|10 / 56|413|0|413 / 413|
|Regional Photon 1.3.0 paired|500|433|426|430|10 / 101|411|5|415 / 415|

The full sample includes 270 interpolations. Counts use all inputs and distance percentiles use answers. Photon used 76,935 regional documents from the 2026-12-27 NZ dump, with no query bias. Its number flag indicates the presence of a house number. Among paired inputs 375 were within 100 m for both systems. The difference of two first hits does not establish superiority. Photon answered eight more inputs. Its first hit was within 100 m on 35 NZ abstentions. For 24 of these a point within 100 m had the same number and a road name matching the start of the remaining normalized text. This diagnostic does not identify the correct site. The sample was closed after scoring.

### Local workerd on swapped inputs

50 singles per mode and ten batches of 25 per build. These are selected register probes. The second request uses a different address. All responses had HTTP 200 and matched Node. CPU is mean Linux process CPU per request. Peak RSS covers the process, including runtime overhead.

|Build and delay per read|First / second ms|p50 / p95 / p99 ms|CPU ms|Mean reads / bytes|Peak KiB|
|---|---:|---:|---:|---:|---:|
|Before, 0|152 / 35|18.5 / 37.0 / 151.8|14.6|4.86 / 53,786|127,212|
|After, 0|305 / 44|18.7 / 43.7 / 304.7|12.6|1.04 / 12,127|115,952|
|Before, 100 ms|906 / 339|335.0 / 369.7 / 906.5|22.0|4.86 / 53,786|127,144|
|After, 100 ms|415 / 114|115.2 / 147.6 / 415.0|8.8|1.04 / 12,127|114,964|
|Before, batch, 0|255 / 128|127.6 / 255.0 / 255.0|157|93.6 / 973,517|207,220|
|After, batch, 0|246 / 87|87.3 / 260.3 / 260.3|101|25 / 266,368|136,524|

With simulated delay, observed read waves fell from 3.04 to 1.04 per single request. Without delay the first request and p95 were slower. Batch process RSS remained above 128 MiB. Production isolate memory is unverified.

## Shared locality names, 2026-12-30 UTC

[Reproduction and limitations](bench/SHARED.md). Compare 08ab568 with 357d551. These synthetic tests measure first-choice address ID recall using LINZ on both sides. The new split separates authorities for these probes. It does not establish independence from earlier experiments on the national register.

|Additional-name input|Sites|Previous correct|With candidate suburb|With boundary checks|
|---|---:|---:|---:|---:|
|Development, 53 authorities|3,869|1,978|3,642|3,658|
|Check, 12 authorities|783|419|Unmeasured|783|

On development, 1,681 sites gained a response and one lost a response. The original text join could attach a label from another polygon. Among 227 development sites with duplicate canonical names, 16 labels were verified by containment and the new build returned their exact locality IDs. All 211 unverified combinations, including the lost response, remain in the denominator. Nine check sites had duplicate names, all nine returned verified IDs. With canonical input both versions recovered every ID. Appending an invalid word to each additional label yielded zero responses. Substituting another actual locality from the same authority produced identical responses in both versions, 15 on development and one on check. A conflicting label can itself describe another real address.

### External regression and regional comparison

On the 12,212 development rating plots with locality fields, all ordered predictions were unchanged. The following is a separate balanced subset of the same plots, 125 per district. Use the J extract of Photon 1.3.0 with 72,993 documents, no query bias. Distances are to rating plot centroids.

|System|Answered / 500|Number|Correct authority|Median / p95 m among answers|Within 100 m|Over 1 km|Top 3 / 5 within 100 m|
|---|---:|---:|---:|---:|---:|---:|---:|
|NZ|476|476|476|13 / 134|445|0|445 / 445|
|Regional Photon|500|499|500|11 / 144|464|2|465 / 465|

Both systems were within 100 m for 444 inputs. Photon was within 100 m on 19 NZ abstentions, including 15 in Timaru. On multi-residence residential plots the respective counts were 20 and 28 of 28. No improvement in real-world recall was demonstrated by the synthetic gains.

### Place index and workerd

The places tree grew from 1,301,320 to 1,376,562 bytes. The revised build used 2.18 s for hint preparation and 1.60 s for SDB on cached inputs. Rebuilding reproduced the SSTable payload. These figures exclude the point tree. Workerd used 50 development additional-name singles per mode and ten batches of 25. No HTTP errors or differences from Node were observed. Measurements cover the local process.

|Mode|First / second ms|p50 / p95 / p99 ms|Mean CPU ms|Reads / bytes|Peak KiB|
|---|---:|---:|---:|---:|---:|
|Previous|127 / 16|19.4 / 47.4 / 126.7|14.4|3.86 / 42,720|125,780|
|Revised|143 / 27|16.9 / 51.4 / 142.8|14.2|3.16 / 35,144|127,256|
|Previous, 100 ms per read|919 / 265|241 / 384 / 919|18.2|3.86 / 42,720|123,940|
|Revised, 100 ms per read|886 / 241|225 / 303 / 886|20.2|3.16 / 35,144|126,648|
|Previous batch|222 / 137|137 / 222 / 222|139|69.1 / 724,371|183,048|
|Revised batch|639 / 223|194 / 639 / 639|219|53.8 / 571,582|178,224|

With simulated delay the mean observed serial waves fell from 2.50 to 2.12. Batch CPU and latency increased in this small run. Peak batch RSS exceeded 128 MiB. Production isolate memory remains unverified.
