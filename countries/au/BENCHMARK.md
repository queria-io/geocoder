# Evaluation protocol

No approved independent records yet. No national or residential results. Keep truth outside this repository. Require reviewed provenance for both address and coordinates. Reject geocoded reference points, upstream overlaps and unverified property links. Record vintage, method and uncertainty. Run python bench/split.py input.json private-output on an array with globally reconciled building, parcel and canonical_site IDs. Preserve the manifest and seal confirmation until freeze.

Call panels from bench/score.mjs with an array of {truth,results} pairs in input order including misses. Each truth needs suite (independent, spelling, withheld or practical), split, region, kind, source, postcode (present or absent) and numeric latitude and longitude. Score each engine separately on identical IDs. The caller must resolve LGA independently for truth and predictions using the same boundary vintage. Missing predicted LGA counts against correctness but is not a known wrong area. Numbered measures claimed resolution. Top-k uses 100 m proximity, not identity. Distances use the first answer, metres gives p50/p90/p95 among answers. Rates distinguish all from answered. No population weighting is implicit.

## Local diagnostics on 2026-12-29 UTC

Code 4c0c66a, national SDB revision 24d68ea10337bbbc926e0f2df4ae9c25f83fcc772ef99021d8a7600226b95959. The input snapshot contains 15,133,268 principal rows. 14,680,769 produced numbered labels and 14,322,107 produced reverse keys. The remainder includes missing numbers and separate floor information. These are counts of records, not households.

| Panel | Inputs | Answered | Within 100 m, all inputs | Over 1 km | Median among answers |
|---|---:|---:|---:|---:|---:|
| National spelling | 8,945 | 8,800 | 8,799 | 0 | 0 m |
| Same without postcode | 8,945 | 8,800 | 8,799 | 0 | 0 m |
| Brisbane official property locations | 10,000 | 9,613 | 9,582 | 3 | 1.57 m |
| Melbourne dwelling development | 6,077 | 6,047 | 6,046 | 0 | 3.82 m |
| Melbourne dwelling confirmation | 1,487 | 1,477 | 1,477 | 0 | 3.58 m |

No row in this table qualifies as independent national accuracy. The spelling sample shares reference points with the index. It selects up to 500 numbered and 500 subunit rows per jurisdiction, including records that may fail eligibility. Top-one PID recovery was 8,792 with and without postcode. Brisbane is a separate municipal export with possible upstream overlap. Its official location may describe a different part of the property. © Brisbane City Council 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Address fields were combined and only located records sampled.

The Melbourne diagnostic joins 2025 CLUE residential dwellings to City of Melbourne property boundaries by property ID. Dissolve May 2023 footprint polygons by structure. Keep a single structure with over half its area on the property and a centroid inside both, in WGS84 UTM zone 55S. Remove repeated structures. The city sources are [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and linked in RESEARCH.md. Use the derived centroid, never the supplied CLUE location. Split connected structures, base properties and normalized addresses with seed au-1. This excludes many complex properties. Administrative address lineage is unresolved. Apartment results measure a building address, not an individual dwelling or entrance. LGA, rural representativeness and performance with all local points withheld are unknown.

## Reproduction

From countries/au, generate private panels using `python bench/sample.py "$AU_STAGE/part-*.parquet" "$COUNCIL/brisbane.parquet"`. Run `npm run bundle`, then `node bench/offline.mjs spelling`, `node bench/offline.mjs spelling omit` and `node bench/offline.mjs practical`. This uses the bundled handler and SDB files in Node. For the separate residential diagnostic supply the split development file as .cache/residential.json. Confirmation requires .cache/confirmation.json and CONFIRMATION_SHA256 from the sealed split manifest. Do not tune on confirmation.

## Runtime

Local workerd 1.20260730.1, Miniflare 4.20260730.0, SDB 0.19.0. A cached-source rebuild with validation and bundling took 322.7 s. Index size 861,192,126 bytes. `npm run bench:bundle` then `node bench/run.mjs` and `DELAY=100 node bench/run.mjs`. The benchmark uses a filesystem binding, one fresh process per run and a deterministic stride through the spelling panel.

| Delay per read | Requests | First / second ms | p50 / p95 / p99 ms | Mean reads / bytes | Mean process CPU ms | Peak process KiB | Batch 25 wall / CPU ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| 0 ms | 200 | 203 / 45 | 18 / 42 / 195 | 1.01 / 37,065 | 16.5 | 110,884 | 331 / 310 |
| 100 ms | 30 | 466 / 126 | 126 / 466 / 550 | 1.07 / 44,386 | 26.7 | 94,848 | 849 / 330 |

All measured requests completed without HTTP errors. Linux process ticks and peak RSS include runtime overhead. They cannot establish isolate limits or production cost. The first lookup consumed 308,435 bytes over three reads. A warm range took 34,717 bytes on the next input. No production or matched Japanese control measurement was performed.

## Follow-up on 2026-12-29 UTC

Code 9d7be07 uses the same principal index plus 823,888 eligible alternate addresses from 844,351 aliases. The second SDB took 13.2 seconds to build from local parts and adds 32,008,582 bytes. Combined size is 893,200,708 bytes. Earlier results above refer to the principal-only build.

| Development panel | Inputs | Responses before → after | Within 100 m before → after | Over 1 km after |
|---|---:|---:|---:|---:|
| National spelling | 8,945 | 8,800 → 8,897 | 8,799 → 8,896 | 0 |
| Brisbane official locations | 10,000 | 9,613 → 9,749 | 9,582 → 9,718 | 3 |
| Melbourne residential | 6,077 | 6,047 → 6,062 | 6,046 → 6,061 | 0 |

Both versions were run on the same development IDs. No prior first PID changed. The extra spelling hits are alias records. Exact principal PID recovery remains 8,792. Melbourne includes two newly returned range endpoints. A separate comparison using the Data61 Lucene component on the same eligible principal and alias rows restricted to the input postcodes returned 6,076 answers, 6,053 within 100 m and four over 1 km. The national Worker gained eight hits within 100 m over that comparator but missed fourteen more requests. Median distance among answers was 3.82 m versus 3.88 m. The comparator uses a custom input adapter with missing-field scoring and no fuzzy expansion. This measures a component and a particular configuration. It cannot establish national superiority over complete services. The prior Melbourne confirmation panel was not reused.

Set PAIR_LOG to a fresh private path when running bench/offline.mjs on development data. To compare two logs run node bench/paired.mjs with the input file followed by the old and new logs. Keep logs out of version control. Endpoint matches are excluded from the numbered rate.

The local 200-request workerd rerun measured p50/p95/p99 of 17.62/39.77/53.41 ms, mean CPU 14.7 ms, peak process RSS 114,864 KiB, and 1.035 reads averaging 37,593 bytes per input. With 100 ms delay per read, 30 requests measured 124.62/177.70/497.05 ms. These samples mainly exercise principal hits. An alias miss can add a second manifest, directory and block lookup.

Two geometry-based diagnostics used no postcode. For 1,377 South Australian heritage building centroids, responses rose from 1,049 to 1,185 and hits within 100 m from 1,007 to 1,140. The same Data61 adapter indexed all eligible SA rows and returned 1,377 answers, 1,126 within 100 m and 27 over 1 km, versus zero over 1 km for the Worker. The disjoint 351-site SA confirmation split yielded 299 answers, 290 within 100 m and one over 1 km. Among 687 NSW heritage boundaries restricted to compact polygons, 512 were answered, 492 within 100 m and two over 1 km. These centroids represent properties, not entrances. Heritage selection, polygon size and potential shared upstream geometry limit independence. No confirmation input was used for tuning.

For Melbourne, 6,043 addresses fell within 100 m in both systems, 18 only in the Worker, 10 only in Lucene and six in neither. For SA development, the corresponding counts were 1,064, 76, 62 and 175. Two-sided exact McNemar p-values were 0.185 and 0.268. Neither difference establishes superiority. Repeated development use and nearby properties further limit inference. Of the Worker answers, 6,060 Melbourne and 1,083 SA development cases reached a number or unit match.

## Brisbane and linked identity, 2026-12-29 UTC

The national build at 9d7be07 was scored on the 10,000 Brisbane development queries against the Data61 adapter above. Its postcode partitions used 824,694 eligible Queensland rows including aliases. Distances use the first candidate. Unanswered requests count against both distance thresholds.

| System | Responses | Within 25 m | Within 100 m | Over 1 km | Median among responses |
|---|---:|---:|---:|---:|---:|
| Worker | 9,749 | 9,472 | 9,718 | 3 | 1.59 m |
| Data61 component | 10,000 | 9,525 | 9,824 | 20 | 1.63 m |

All 9,718 Worker hits within 100 m were also hits for the comparator. The additional 106 comparator hits included 47 of 3,523 unit inputs and 59 of 6,477 other inputs. All three Worker errors over 1 km were shared, with another 17 for the comparator. City property coordinates may share inputs with G-NAF. These are local diagnostics. Candidate coordinates alone cannot establish a unit match.

For a separate identity audit, run the spelling panel with PAIR_LOG=.cache/spelling.after on a fresh file. Verify the same November 2026 Minus34 address_alias_lookup release, then run:

```sh
python bench/test_linked.py
python bench/linked.py .cache/spelling.json .cache/spelling.after "$AU_STAGE/address_alias_lookup"
```

Of 8,945 spelling queries, 8,792 matched the exact PID. Of 97 first-ranked aliases, 96 mapped back to the intended principal and one mapped elsewhere. Eight other principal IDs and 48 misses account for the rest. Keep the combined 8,888 linked or exact identities separate from exact PID accuracy and from independent coordinates. Lookup rows are used only for scoring.

## Parent sites and two search components, 2026-12-29 UTC

Worker e256407 uses 569,928 unique primary IDs from 4,992,655 relationships. Adding existence markers to the alias SDB increases its size from 32,008,582 to 35,031,767 bytes. An exact unit or alias still wins. A partial parent result requires state, postcode, one matching principal with a point and a verified marker. It proves no particular unit exists.

On 3,523 Brisbane unit inputs, responses rose from 3,381 to 3,435 (95.97% to 97.50%) and first hits within 100 m from 3,375 to 3,426. All 54 additional responses were partial property points, three beyond 100 m and none beyond 1 km. The number of unit matches stayed at 3,381. There were no lost answers or changed first IDs on the previous four development panels. Spelling gained 20 parent sites, with exact PID matches unchanged. Omitting postcodes disables this fallback.

| Development sample and engine | Responses | Within 100 m | Over 1 km |
|---|---:|---:|---:|
| Brisbane 10,000 • Worker | 9,803 | 9,769 | 3 |
| Brisbane • Addressr adapter | 9,803 | 9,766 | 5 |
| Brisbane • Data61 adapter | 10,000 | 9,824 | 20 |
| Melbourne structures 1,314 • Worker | 1,259 | 1,254 | 0 |
| Melbourne • Addressr adapter | 1,245 | 1,240 | 0 |
| Melbourne • Data61 adapter | 1,313 | 1,286 | 5 |

[Addressr 9eec5fb](https://github.com/mountain-pass/addressr/tree/9eec5fb) ran locally on OpenSearch 2.19.5 using its index configuration, indexed document builder and single-line query builder. An adapter derived the long and slash forms from eligible labels and used the Worker street-type dictionary instead of complete authority tables. It did not reproduce the full loader, range expansion or HTTP service. Addressr searched one index per region. The Data61 adapter searched separate postcode partitions. The regional candidate labels and coordinates matched as multisets (824,694 QLD and 251,863 VIC). The Worker used national indexes. This compares configurations, not full services.

On Brisbane units alone the 100 m totals were 3,426, 3,410 and 3,422 respectively. Across Brisbane, 34 Worker-only and 31 Addressr-only 100 m hits give a two-sided exact McNemar p-value of 0.804. No overall lead is established. Melbourne uses 2014 municipal address labels and centroids of overlapping 2023 structures, excluding earlier residential sites. The selected structures favour stable buildings and municipal address sources may overlap G-NAF. No national or independent accuracy inference is warranted.

Replay the partial responses with `node bench/run.mjs check-parent .cache/practical.parent` after logging the practical panel with PAIR_LOG to that fresh path. Local workerd verified all 54 in three batches, reading 6,549,500 bytes in 220 requests. The replay took 925 ms, rising to 8,656 ms with DELAY=100. These batch totals include test harness overhead.

## Street initials and parent evidence, 2026-12-29 UTC

On the Brisbane development panel, 7af7ffe returned 9,845 of 10,000 queries. Of the 42 new answers, 24 used SAINT and 18 used MOUNT. All 42 were within 100 m. None displaced a previous first ID. The rule was motivated by these development misses. Do not extrapolate from this improvement to unseen regions.

| First hit within 100 m | Worker | Addressr adapter | Data61 adapter |
|---|---:|---:|---:|
| All 10,000 | 9,811 | 9,766 | 9,824 |
| Unit inputs, 3,523 | 3,436 | 3,410 | 3,422 |
| Other inputs, 6,477 | 6,375 | 6,356 | 6,402 |

The Worker still had three errors beyond 1 km. Of 3,445 unit inputs answered, 54 were explicitly unverified site results. For the full panel, the 100 m threshold yielded 67 Worker-only versus 22 Addressr-only hits, and 36 Worker-only versus 49 Data61-only hits. Two-sided exact McNemar p-values were 0.0000019 and 0.193 respectively. These exploratory tests reuse a development panel and ignore nearby-site correlation. Comparator configurations and the limits of their adapters are described above.

The new primary and alias SDBs contain 868,303,036 and 32,127,613 bytes. The 54-site check in workerd used 166 reads and 5,478,798 bytes, down from 220 and 6,549,500. With a simulated 100 ms per read, three batches took 7,654 ms total. The 200-request mixed panel returned p50/p95/p99 of 16.76/39.06/89.28 ms, mean process CPU 13.9 ms and peak process RSS 115,416 KiB. These are local measurements.

For a same-source stress test run `python bench/initials.py`, then `node bench/offline.mjs initials`. The generator samples at most 100 numeric addresses per region and initial, orders them by a hash of the PID and abbreviates the first street word. On the same 935 queries in eight regions, exact PID recovery went from 0 to 935 (326 SAINT and 609 MOUNT). This synthetic panel cannot measure real-world prevalence or independent accuracy.

On 2026-12-30 UTC, alternating local workerd runs on the same 54 parent hits (old/new/new/old/old/new) gave median batch-set elapsed times of 1,367 ms before and 1,178 ms after. Individual runs varied from 1,103 to 2,073 ms before and 731 to 1,532 ms after. Read counts were constant in all three repetitions per version. Total index size increased by 4,206,756 bytes. Storage and timing tradeoffs should be checked on the target runtime.

## Bounded estimates, 2026-12-30 UTC

Compare 59e357e to eea8c67 using the same first-hit scoring and the Data61 Lucene adapter described above. Each row uses 10,000 Brisbane official locations. The second panel was used to compare search radii. The third was scored after freezing the implementation. Each additional panel excludes previously sampled street names and property IDs, so it changes the mix of addresses. The last panel contains just 386 unit queries compared with 3,523 on the original. All three use the same council source with unresolved independence.

| Panel | Worker answers | Within 100 m before → after | Data61 within 100 m | Worker over 1 km before → after | Data61 over 1 km |
|---|---:|---:|---:|---:|---:|
| Original development | 9,889 | 9,811 → 9,852 | 9,824 | 3 → 3 | 20 |
| Additional development | 9,911 | 9,825 → 9,874 | 9,875 | 4 → 4 | 10 |
| Held-out streets | 9,864 | 9,777 → 9,819 | 9,882 | 1 → 1 | 12 |

Each additional response is a street estimate. The 143 estimates produced 132 hits within 100 m, without any new error over 1 km. No previous first candidates were lost or replaced. These figures do not establish that future estimates are safe from large errors. The Worker led on the original panel and trailed on both additional panels. Its direct number and unit counts did not increase.

All 49 original Data61-only hits within 100 m had been unanswered. Of these, 16 are now within 100 m, one is between 100 and 250 m and 32 remain unanswered. Another 25 improvements came from inputs that neither system previously located within 100 m. For 38 of the 49, no indexed label at the comparator's returned point had the same civic number token as the input. A nearby coordinate need not identify the right property.

On each private development panel, log a fresh run with PAIR_LOG and compare against the prior run using bench/paired.mjs. The newFar count measures individual transitions to over 1 km, including previously unanswered queries. The Melbourne residential, Melbourne structure, SA heritage and national spelling development panels had no new answers, lost answers, changed first PIDs or new distant errors. To replay estimated responses locally, run `npm run bench:bundle` followed by `node bench/run.mjs check-estimates PATH_TO_LOG`. Use DELAY=100 to model remote read latency.

The interpolation-heavy path is expensive. Local workerd verified all 143 added estimates, using 435, 512 and 444 reads for the three groups. In the original 44-estimate replay, two batches took 2.79 s without delay and 5.53 s with 100 ms per read. Peak process RSS reached 153,756 KiB across the groups. This includes runtime overhead and cannot verify compliance with a production isolate memory limit. The mixed 200-query benchmark measured p50/p95 of 19.06/52.17 ms, 14.65 ms mean process CPU and peak RSS of 113,756 KiB. Production resource limits remain unverified.

### Partial site follow-up

On the same Brisbane panels the site rules added 28 civic sites and nine short range sites. All 37 new first candidates were within 100 m, including 35 inputs with a unit. No unit or number was newly verified. The previous first candidates and full responses on answered inputs were unchanged across these and four regression panels. Local workerd replay (`node bench/run.mjs check-sites PATH_TO_LOG`) reproduced all 37 partial responses using 216 reads across two batches.

| Panel | Within 100 m before → after | Data61 component | Over 1 km after / Data61 |
|---|---:|---:|---:|
| Original development | 9,852 → 9,866 | 9,824 | 3 / 20 |
| Additional development | 9,874 → 9,889 | 9,875 | 4 / 10 |
| Previously held-out streets | 9,819 → 9,827 | 9,882 | 1 / 12 |

The pooled difference was one hit in 30,000 (140 Worker-only and 139 comparator-only). The third panel was reused for evaluation after freezing these rules. It still favors the comparator by 55 hits. This does not establish general superiority or independence from the source data.

### Street vicinity follow-up

Across the three Brisbane panels, the Data61 component alone answered 298 inputs and both systems missed one. Of the 298, 132 comparator answers were within 100 m and 25 exceeded 1 km. The vicinity rule added 9, 11 and 23 responses respectively, all within 100 m. The combined response count rose from 29,701 to 29,744. Hits within 100 m rose from 29,582 to 29,625 against 29,581 for the comparator. Errors over 1 km remained at eight against 42. The previously held-out panel still trailed by 32 hits within 100 m. The aggregate includes development data.

After freezing the rule, 407 unique inputs remained after excluding previously sampled street names and property IDs. All lacked units. Responses rose from 395 to 396, with 391 within 100 m and one over 1 km. The comparator returned 407, 397 and three respectively. One additional hit gives little evidence about generalisation. No new number or unit verification was obtained. Existing answers were preserved. Local workerd replay of the 43 new answers took 499 reads and 17,893,169 bytes in two batches. The vicinity calculation reused reads from the previous fallback path. Production resource limits remain unverified.

### Missing postcodes and unverified suffixes

The same 30,000 Brisbane queries were replayed with and without the final four-digit postcode. Count these as paired scenarios on one sample. No prior answer changed.

| Scenario | Answers before → after | Within 100 m before → after | Over 1 km before → after |
|---|---:|---:|---:|
| Supplied postcode | 29,744 → 29,759 | 29,625 → 29,638 | 8 → 8 |
| Removed postcode | 29,317 → 29,664 | 29,214 → 29,545 | 8 → 8 |

All 15 new supplied-code answers are partial base sites. The largest new error was 361 m rounded. The response gap to the Data61 component fell to 240. For removed codes, 138 expansions, 66 linked parents and 143 interpolations were added. All 347 recovered codes agreed with the original input. The largest new error was 425 m rounded. The comparison component uses postcode partitions for Brisbane and was excluded from the removed-code scenario.

On 407 further inputs there were two additional base sites within 100 m and no change without codes. On naturally missing-code panels the SA heritage diagnostic gained 16 responses including 13 within 100 m. Inner Sydney remained unchanged. A local replay of the 380 new answers via `node bench/run.mjs check-changed PATH_TO_LOG` used 2,208 reads and peak process RSS of 170,596 KiB. Deployment memory compliance remains unverified.

### Compact group follow-up

On the same Brisbane development panels, 240 addresses previously received only a comparator answer. Of those, 110 comparator first results were within 100 m and 25 were over 1 km away. Changing the vicinity criteria recovered 62 responses (5, 22 and 35 by panel). All were within 100 m. These represent 58 distinct site labels after removing unit prefixes. No new premise or unit was confirmed.

| Brisbane, 30,000 inputs | Previous | Updated | Data61 component |
|---|---:|---:|---:|
| Any response | 29,759 | 29,821 | 29,999 |
| Within 100 m | 29,638 | 29,700 | 29,581 |
| Over 1 km | 8 | 8 | 42 |

All prior responses on these panels were unchanged. No gain was observed on the additional 407 street-disjoint inputs. Local workerd reproduced all 62 added responses in three batches using 622 reads with 22,196,767 bytes. No index rebuild or extra neighbour requests were needed. These are reused panels and the comparison is specific to the postcode-partitioned adapter. Larger groups can still be far from the requested property.

### Bracketing vicinity follow-up

After the compact group changes, 178 inputs had only a comparator answer. Requiring an immediate neighbour for a two-site bracket and checking the radius for wider groups recovered eight unverified vicinities. All eight were within 100 m. The three panels gained five, three and zero responses. The 407 additional queries also showed no gain. Previous responses were unchanged. Across 30,000 inputs, answers rose from 29,821 to 29,829, hits within 100 m rose from 29,700 to 29,708, and errors over 1 km stayed at eight. The postcode-partitioned Data61 component had 29,999, 29,581 and 42 respectively. The gain is confined to development inputs.

A separate Glenorchy diagnostic used 1,796 properties with an identifiable residential footprint among multiple buildings. The previous and updated workers returned identical responses. Among these, 1,746 first points fell within 100 m of the residential centroid. One property centroid was over 1 km away on the same large parcel. Shared upstream address data may affect this diagnostic. Do not pool it with independent evaluation.

### Sparse sequences and large parcels

Four of 170 comparator-only answers were recovered by the postcode-constrained sequence rule. All four were unverified street vicinities within 100 m. Gains by panel were three, one and zero. The additional 407 inputs had no gains. Across the 30,000 development inputs the Worker answered 29,833, with 29,712 within 100 m and eight beyond 1 km. The postcode-partitioned Data61 Lucene component answered 29,999, with 29,581 within 100 m and 42 beyond 1 km. Repeated use for tuning limits generalisation.

The optional Glenorchy build replayed 385 candidates in workerd. Two city geometry panels covered 98 changed points, all closer after adjustment. Within 100 m, the multiple-building panel improved from 1,746 to 1,787 of 1,796 and the other parcel panel from 3,644 to 3,648 of 3,657. The single error over 1 km disappeared. These diagnostic panels share upstream evidence and footprint-based selection. The remaining 287 candidates lack this accuracy check.

### Street separator follow-up

Of 166 remaining comparator-only queries, 72 lacked a matching street, locality, state and postcode combination. Hyphen handling recovered 27 and PARK WAY handling recovered two. The gains by panel were 6, 12 and 11, including two units. All 29 were within 100 m and replayed in workerd. Previous answers were unchanged. Across 30,000 Brisbane development queries, responses rose from 29,833 to 29,862 and hits within 100 m from 29,712 to 29,741. Errors beyond 1 km held at eight. The postcode-partitioned Data61 Lucene component returned 29,999 answers, 29,581 within 100 m and 42 beyond 1 km. The additional 407 inputs showed no gains. The panels informed rule design and cannot establish performance in new cities.

### Brisbane road type follow-up

Across 30,000 development inputs, responses rose from 29,862 to 29,879 and first results within 100 m from 29,741 to 29,758. All previous responses were unchanged. There were still eight errors over 1 km. The three panels gained 3, 5 and 9 responses. The postcode-partitioned Data61 Lucene component had 29,999 responses, 29,581 within 100 m and 42 errors over 1 km. Of the 20 road type discrepancies, 17 were recovered. Replaying these 17 in workerd increased reads from 218 to 235 and bytes from 7,871,567 to 8,453,380. The extra 407 inputs had no gains. The council street register and evaluation properties share a publisher. These development measurements do not establish independent accuracy.

### Corroborated street estimates

Of 120 comparator-only responses in the Brisbane panels, two unit queries gained unverified street positions within 100 m, one through a wider bracket and one through gap corroboration. Replaying the two queries in workerd increased reads from 21 to 33 and bytes from 889,276 to 1,305,027. Responses across 30,000 queries rose from 29,879 to 29,881 and first results within 100 m from 29,758 to 29,760. Errors beyond 1 km remained at eight. The postcode-partitioned Data61 Lucene component had 29,999 responses, 29,581 within 100 m and 42 beyond 1 km. Both gains came from the first development panel. The other two panels and the extra 407 inputs showed no gains. Existing answers were unchanged.

### Compact odd and even groups

Of 118 comparator-only answers, 34 had numeric labels within four numbers in just one direction. Requiring support from both parities recovered three unverified vicinities, two in the first panel and one in the third. All three were within 100 m. Across 30,000 development queries, responses rose from 29,881 to 29,884 and hits within 100 m from 29,760 to 29,763. Existing responses were unchanged and errors beyond 1 km remained at eight. The postcode-partitioned Data61 Lucene component answered 29,999 with 29,581 hits within 100 m and 42 errors beyond 1 km. The extra 407 queries gained no answers.

In workerd the three changed queries required the same 53 reads and 2,052,722 bytes in each build. Across three 200-query runs, the median of mean CPU times changed from 19.55 to 17.85 ms and the median p95 latency from 57.95 to 63.77 ms. Run-to-run variability limits conclusions about speed.

### Sparse bracket follow-up

Among 115 comparator-only Brisbane inputs, 31 had nearby numbers in just one direction and five of those had numbers in both directions within eight. Two unit queries in the second development panel gained a street vicinity within 100 m. They shared the same three anchors, so this is evidence from a single group. The first and third panels and the additional 407 inputs gained no answers. Responses across 30,000 queries increased from 29,884 to 29,886, hits within 100 m from 29,763 to 29,765, and errors beyond 1 km remained at eight. The postcode-partitioned Data61 Lucene component had 29,999 answers, 29,581 hits within 100 m and 42 errors beyond 1 km. Both recovered inputs were also within 100 m for the comparator.

### Primary block comparison

With the same search code and national entries, alternate the original and 12 KiB builds in three pairs (old first, new first, old first). Each local workerd process runs `node bench/run.mjs` on the same 200 forward queries including the first load. Median mean CPU fell from 15.05 to 8.60 ms per query (ranges 12.55–15.15 and 6.20–10.15 ms). Median p95 wall time fell from 39.99 to 31.02 ms. Mean reads held at 1.035 and mean bytes fell from 36,381 to 13,320. The first query grew from 316,169 to 767,553 bytes. Maximum observed process RSS grew from 114,576 to 120,056 KiB. These measurements do not establish deployed latency or isolate memory usage.

Primary data grew from 868,303,036 to 872,218,857 bytes. The decompressed ordered rows matched across all blocks. Replaying the two additional queries on the original layout took 42 reads before and 46 after the search change. With smaller blocks the latter 46 reads transferred 1,195,906 bytes including startup.

### Synonyms of parent sites

Of seven unanswered Brisbane unit queries with the same civic number in the source, five matched three linked alternate addresses. All five new parent estimates were within 25 m. One was over 1 km away in the postcode-partitioned Data61 Lucene comparison. A gap geocode and a street locality lacked sufficient evidence. Across 30,000 development inputs, responses rose from 29,886 to 29,891 and hits within 100 m from 29,765 to 29,770. Eight errors exceeded 1 km in each run. Existing answers were identical. Treat these as development results from three sites.

The national build preserved all 823,888 alias rows, with 13,110 linked rows referencing 10,571 principal parents. The alias index grew from 32,127,613 to 32,350,140 bytes. Replaying the five changes in one local workerd batch took 105 reads and 1,908,098 bytes including startup and prior unsuccessful searches.

### Locality-checked street register

The supplementary table contains 12 spelling and two type correspondences. On 30,000 Brisbane development queries, 26 comparator-only inputs had no matching street, locality, state and postcode combination. Four gained direct answers on three roads, two within 25 m and all four within 100 m. The postcode-partitioned Data61 Lucene component was within 100 m for three of these four.

Answers increased from 29,891 to 29,895, hits within 100 m from 29,770 to 29,774 and errors beyond 1 km remained at eight. Existing answers were unchanged. Eight additional panels totalling 23,879 inputs had identical responses. A local workerd replay of the four changes required 42 reads and 1,198,227 bytes including initialization. No independent accuracy claim follows from these development panels.

### Road frontage check

Four locality extracts contained 5,174 base parcels. Three of four candidate roads qualified. Across 30,000 Brisbane development inputs, three additional direct answers on two roads were within 25 m. All three returned points fell in lots sharing at least 5 m of boundary with a corresponding named road parcel. The postcode-partitioned Data61 Lucene component was within 100 m on two of these queries and over 1 km away on one.

Answers rose from 29,895 to 29,898 and hits within 100 m from 29,774 to 29,777. Errors beyond 1 km remained at eight. Existing responses and eight additional panels totalling 23,879 queries were unchanged. Local workerd replayed all three changes with 47 reads and 1,237,644 bytes including startup. This small development sample does not establish accuracy elsewhere.

### Ordered groups

Of 20 Brisbane development misses with lower and higher labels, six lacked a bare principal on one side, five included an indirect observation, three had isolated pairs and six failed group geometry checks. Two gained ambiguous vicinity estimates, one within 25 m and both within 100 m. Across 30,000 inputs the answer count rose from 29,898 to 29,900 and hits within 100 m from 29,777 to 29,779. Eight errors exceeded 1 km before and after. Existing responses and eight other panels totalling 23,879 inputs were unchanged.

Offline checks on Queensland road segments and base parcels found both new groups on unbranched matching road lines. All nine anchor points fell in lots sharing at least 5 m of boundary with a corresponding named road parcel. This check was separate from the Worker. Local workerd replayed both results with 39 reads and 1,130,132 bytes including startup.

A separate national diagnostic hid one property at a time in 383,572 cases near a gap or street-locality observation. The simulation used literal numeric principal neighbours within six numbers, excluding aliases, ranges and variant spellings. The new rule returned 740 estimates, with 475 within 25 m, 727 within 100 m and none over 1 km. The hidden points came from the same source as the neighbours. This measures local consistency on a selected subset and cannot establish independent accuracy.
