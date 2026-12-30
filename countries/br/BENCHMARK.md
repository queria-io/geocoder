# Brazil evaluation • 2026-12-30

The later [Rio building reference](bench/RIO.md) is separate from the postal and road diagnostics below.

The initial run at 661847a had no independent addresses meeting the rights,
coordinate-origin and independence requirements. No nationwide result for
houses, rural properties, apartments or commercial premises is available.
The two diagnostics below test retrieval from the same source. They cannot
establish positional accuracy relative to real buildings.

## Postal retrieval

Use python bench/panel.py after the national build. SHA256 of br1: followed
by the municipality code (state code and place name when missing) assigns
a group to check if the first byte is below 51. Each record has five forms.
The development partition has 4,445 records and the check partition 1,080.
The check partition does not represent the Brazilian population.

|Check inputs|Count|First CEP correct|
|---|---:|---:|
|Standard CEP|1,080|1,080|
|Eight digits|1,080|1,080|
|Uppercase place and UF|1,080|1,080|
|Place alone|1,080|1,026|
|Place and CEP|1,080|1,080|

All 5,400 were answered. Top 1/3/5 recovered 5,346/5,396/5,400 expected
codes. The 54 first-result discrepancies exceeded 1 km. All were unqualified
place names. Postal codes are the tie-breaker and carry no probability.
Reported municipality codes agreed on 5,308 of 5,360 known labels. This
tests identifiers, not spatial containment. No house number was resolved.
Development first-result agreement was 21,994/22,225.

As a postal parser control, pgeocode 0.5.0 with the identical GeoNames file
found all 1,080 formatted check codes and zero compact codes using raw
query_postal_code. Reformatting compact codes before that call could remove
the difference. This comparison says nothing about street geocoders.

## Street range diagnostic

python bench/roads.py uses the odd start number and first vertex of named
R and AV segments in Porto Alegre. All 23,138 retrieved an interpolation.
45 first results were more than 100 m from the source vertex, including one
over 1 km. Two were outside 100 m even in the first five. Overlapping ranges
can identify different segments. Withholding the entire road layer left zero
answers. This sample favors endpoints, excludes even numbers and does not
test the accuracy of interpolation inside a range.

## Run

~~~sh
python bench/reference_test.py
python bench/panel.py
python bench/ranges.py
python bench/roads.py
../../worker/node_modules/.bin/tsx bench/score.test.ts
for panel in dev road check; do
  ../../worker/node_modules/.bin/tsx bench/evaluate.ts "$panel"
done
bash bench/without.sh
# Optional postal control in a separate environment with pgeocode==0.5.0
python bench/baseline.py check
~~~

Grouped JSON contains counts and fractions. Distances use the shared Worker
distance in meters. Percentiles use nearest rank among answers. Within and
over thresholds are reported on all inputs and on answers. Top-k distance
uses 100 m. Postal identity metrics apply only to postal inputs.

For a new independent source, first review rights, field method and lineage
manually. Pass private JSONL and its review JSON to python bench/reference.py.
See reference_test.py for fields. Include a stable site and canonical address
key across all sources, building and parcel keys when available. Split the
combined panel once with consistent IDs. The script groups connected records
and checks the file digest and review flags. It cannot verify a declaration.
Run evaluate.ts reference-dev and keep reference-check closed until freeze.
Never store these inputs in the repository or feed them to scripts/index.py.

## Local runtime

Run node bench/runtime.mjs MODE DELAY 30 on Linux with Miniflare 5.20261208.1.
Each request uses local files behind a service binding. Delay applies per read.
The Japanese control performs a repeated town lookup against the repository
fixture. It does not run a full Japanese address list. BR uses postal variants
and repeats the first input once. Times include the first request.

|Mode|Delay ms|p50 / p95 / p99 ms|Reads|Bytes|Process CPU ms/request|Peak process KiB|
|---|---:|---:|---:|---:|---:|---:|
|br|0|35 / 128 / 220|1.07|34,543|17.7|75,540|
|br|100|121 / 159 / 446|1.07|34,543|9.7|75,072|
|batch (25)|0|128 / 434 / 494|5.17|148,510|97|101,860|
|batch (25)|100|359 / 493 / 877|5.17|148,510|55|106,204|
|jp|0|14 / 32 / 160|2.07|418|6.3|64,992|
|jp|100|219 / 244 / 585|2.07|418|9|65,016|

No transport or empty-response errors in these runs. Process counters include
runtime overhead. They do not measure billed CPU or isolate memory. Short
samples and unequal fixtures preclude production or cross-country claims.
102,767 entries, 58,177 distinct keys, 3,404,628 bytes. A cached rebuild
took 13.23 s and reproduced the three Parquet hashes and the SDB manifest.

## National index and independent Rio evaluation

On 2026-12-30 the Brazil search code and data were frozen at 8a1e124
after tuning on 31,400 development addresses. The development share within
100 m rose from 67.41% for the exact baseline (0ed2ed3) to 74.50%.
This supersedes the zero-answer historical result for Rio. Both the
municipal reference and the street dictionary remain evaluation-only.
The [Rio sampling notes](bench/RIO.md) describe municipal imagery, joins,
exclusions and the group split. The reference coordinate is the footprint
centroid. Neither use type nor the location of a building entrance is known.

The following is the first evaluation of the frozen method on the 7,893
held-out buildings in Rio city, without CEP. Accuracy percentages use **all**
inputs unless indicated. Percentiles use answered rows. Municipal accuracy
uses the returned municipality code or the control's matched city and UF.

|Metric|Brazil Worker|geocodebr Python 8122074|
|---|---:|---:|
|Answered and correct municipality|6,608 (83.72%)|7,893 (100%)|
|Wrong municipality|0|0|
|Number matched, including interpolation|82.58%|85.96%|
|Address point|74.53%|73.53%|
|Interpolation|8.05%|12.43%|
|Median / p90 / p95 (m)|18 / 150 / 7,573|21 / 21,375 / 31,722|
|Within 10 / 25 / 50 m|11.97 / 58.03 / 70.54%|11.90 / 56.86 / 69.16%|
|Within 100 m|5,855 (74.18%)|5,765 (73.04%)|
|Within 100 m among answers|88.60%|73.04%|
|Within 250 m|76.60%|76.19%|
|Over 1 km|447 (5.66%)|1,672 (21.18%)|
|Over 1 km among answers|6.76%|21.18%|
|Within 100 m at rank 1 / 3 / 5|74.18 / 75.51 / 75.81%|73.04% / unavailable / unavailable|

The Worker abstained 1,285 times. Of 455 inputs with multiple results,
286 had a first result over 1 km away. Ask for CEP before relying on a
single ambiguous result. The control has coarser street and municipality
fallbacks and receives pre-separated fields from the input string. It uses
locality aggregates of the same census, while the Worker uses CEP groups.
The comparison combines these differences and cannot isolate parser effects.
The difference of 90 additional hits within 100 m is descriptive. This is
a single-city, single-template sample of buildings with door numbers,
unsuitable for estimating national or general residential performance.

### Reproduce

Follow bench/RIO.md and the local build instructions. Use the worker's tsx.
Run bench/audit.ts for development. Set RIO_SPLIT=check only for frozen runs.
Install the Python package from ipea/geocodebr commit
8122074618aa94d4aaf94463df8a7cebb9657c30 in a separate environment.
Download the three v0.5.0 Parquets listed in bench/ipea.py from
ipea/padronizacao_cnefe into .cache/control, at least one second apart.
The comparator verifies their hashes and prefilters to the municipality
explicit in every input. It overrides only file access and the DuckDB memory
limit. Use the same split for the comparator and the scorer.

~~~sh
export RIO_SPLIT=check
../../worker/node_modules/.bin/tsx bench/audit.ts
python bench/ipea.py
../../worker/node_modules/.bin/tsx bench/audit.ts ipea
~~~

### Retrieval and performance

python bench/national.py and tsx bench/national.ts test retrieval against the
input table, one deterministic record per municipality. The final code
recovered 5,569/5,570 exact source rows with CEP, 5,553 without, and 5,569
with CEP plus unit and abbreviation changes. These tests share the index
source and say nothing about position accuracy.

Local workerd on the development panel during tuning, using a range file
adapter. node bench/runtime.mjs points 0 100 measured p50/p95 10.46/21.52 ms,
6.5 ms mean process CPU, 1.15 reads and 37,657 bytes per call. With 100 ms
per read over 30 calls, p50/p95 rose to 113.76/224.31 ms. Ten 25-input
point-batch calls averaged 54 ms process CPU. Process high water reached
138,424 KiB for batch. This includes runtime overhead. Isolate memory and
production R2 latency remain unverified. The jp 0 30 fixture measured
12.41/25.25 ms with only 418 bytes per request. The workloads differ.

## Second Rio evaluation

On 2026-12-30, freeze 41bf161 used 31,400 existing development addresses
and a [new panel](bench/RIO.md#second-panel) of 11,494 buildings without
CEP. The earlier 7,893 held-out records provided only exclusion keys.
The control and prior Worker used the same new inputs as the revised
Worker. All rates below include unanswered inputs. Distance percentiles
use answered inputs. The last row simulates setting aside all cases with
an alternative more than 1 km from the first candidate for manual review.

|Method|Answered|Number|Within 100 m|Over 1 km|Median / p95 (m)|
|---|---:|---:|---:|---:|---:|
|Prior 0bbbca1|84.64%|83.74%|8,592 (74.75%)|675 (5.87%)|18 / 8,780|
|Revised 41bf161|86.16%|85.25%|8,742 (76.06%)|697 (6.06%)|18 / 8,804|
|geocodebr 8122074|100%|86.14%|8,404 (73.12%)|2,449 (21.31%)|22 / 31,175|
|Revised with review|80.14%|79.23%|8,580 (74.65%)|182 (1.58%)|18 / 164|

The new lookup added 174 answers, including 150 within 100 m and 22
over 1 km. The review rule flagged 692 addresses. It set aside 515 large
errors and 162 correct results within 100 m. It did not correct their
coordinates. Among the 9,211 retained answers, 93.15% were within 100 m.
A gap of 102 number matches remains against the structured-input control.
These are descriptive comparisons on this panel only.

Use the pinned control environment above, the current local build, and a
checkout with 0bbbca1 in its history. The prior script extracts the four
old search modules into the ignored cache. The comparator takes separated
fields. The Worker receives one string.

~~~sh
python bench/rio.py --extra
export RIO_SPLIT=extra
bash bench/prior.sh
../../worker/node_modules/.bin/tsx bench/audit.ts
python bench/ipea.py
../../worker/node_modules/.bin/tsx bench/audit.ts ipea
~~~

National retrieval results were unchanged on the 5,570-row diagnostic.
Local workerd on development inputs gave p50/p95 8.64/21.73 ms for 100
requests and 114.93/349.03 ms for 30 requests with 100 ms per read.
The former averaged 1.31 reads, 41,582 bytes and 5.9 ms process CPU.
Ten batches of 25 averaged 52 ms process CPU, high water 138,872 KiB
for the entire process. Production isolate memory remains unverified.

## São Paulo municipal references

On 2026-12-30, method 0375855 was frozen after development on 1,250 SEHAB
residential sites and 129 SVMA land sites. The [panel and commands](bench/SP.md)
are separate from the Rio evaluation. No CEP was supplied. Both methods
received the same address components. The geocodebr Python comparator at
8122074 received structured fields. Rates use all inputs. Distances use
answered inputs. Every returned municipality was São Paulo.

|Held-out inputs|Method|Answers|Number|Within 100 m|Over 1 km|Median / p95 (m)|
|---|---|---:|---:|---:|---:|---:|
|Housing, 207|Worker|194|194|181 (87.44%)|6|22 / 119|
|Housing, 207|geocodebr|207|195|174 (84.06%)|15|24 / 4,115|
|Same housing with district|Worker|194|194|183 (88.41%)|4|22 / 103|
|Same housing with district|geocodebr|207|195|184 (88.89%)|2|24 / 200|
|Land, 27|Worker|23|23|20 (74.07%)|0|35 / 195|
|Land, 27|geocodebr|27|23|18 (66.67%)|6|42 / 10,081|

With the district field, three held-out housing results used the locality
table. Among answers, 94.33% were within 100 m. The Worker abstained 13
times and fell one hit short of the control on all inputs. This small
panel represents selected multi-household properties, with damaged text
and large sites excluded. Do not extrapolate to all dwellings or cities.

### In-index locality challenge

Run python bench/districts.py and tsx bench/districts.ts after the full
build. Each UF contributes 100 deterministically sampled repeated-number
keys with a unique locality row, without supplying CEP. The expected rows
come from the same Ipea groups as the index. The Worker retrieved 2,698
of 2,700 source rows by ID. Without district, 1,270 first results fell
within 100 m of the source coordinate. With district, 2,698 did.
This deliberately enriched sample measures retrieval only.

Local workerd on SEHAB development inputs, using node bench/runtime.mjs
district 100 30, gave p50/p95 219.52/539.55 ms for serial reads and
113.91/426.89 ms with parallel reads. Both used 2.27 reads per input.
At zero added delay (district 0 100), p50/p95 were 7.47/16.69 ms,
with 2.17 reads, 61,211 bytes and 6.3 ms mean process CPU. Ten 25-address
batches (district-batch 0 10) averaged 152 ms CPU and reached 217,428 KiB
process high water. This includes workerd overhead and does not establish
compliance with the isolate memory limit.

## Local block layout comparison

The same workerd harness read two complete SDB snapshots. The previous
layout used maxReadBytes 262144 and the next used 8192. Both kept the
same five-prefix cache for this comparison. The national build has
49,706,450 point records across 3,155,170 keys. Total manifest bytes fell
from 764,007,283 to 711,457,248 across 30 indexes. State processing time
summed over separate runs rose from 279 to 424 seconds, including DuckDB.
The largest compressed directory grew from 79,481 to 310,654 bytes.

Local p50 and p95 in milliseconds, workerd process CPU in ms per request,
mean reads and mean bytes, no added delay. Each batch contains 25 addresses.
Run `node bench/runtime.mjs MODE 0 N` with BR_PREVIOUS set to 1 then 0.
These are short local diagnostics. Tail estimates include startup.

| Mode | N | Layout | p50 | p95 | CPU | Reads | Bytes |
|---|---:|---|---:|---:|---:|---:|---:|
| district-batch | 12 | prior | 172.73 | 334.37 | 168.33 | 43.33 | 1253003 |
| district-batch | 12 | small | 96.42 | 257.61 | 93.33 | 47.33 | 323089 |
| point-batch | 12 | prior | 52.19 | 234.69 | 60.00 | 13.42 | 431589 |
| point-batch | 12 | small | 38.65 | 240.60 | 33.33 | 13.83 | 98669 |
| mixed-batch | 12 | prior | 169.02 | 330.94 | 130.83 | 58.33 | 1064688 |
| mixed-batch | 12 | small | 191.21 | 404.34 | 182.50 | 58.33 | 1316951 |
| point | 40 | prior | 9.12 | 30.72 | 7.50 | 1.23 | 37258 |
| point | 40 | small | 7.28 | 15.26 | 5.50 | 1.23 | 10241 |

With 100 ms per read, five district batches had p50 834 to 780 ms and
p95 1480 to 1405 ms. Mean intervals of overlapping reads went from 5
to 4.4. At zero delay the harness cannot infer serial dependencies.
Response hashes matched in all pairs. HTTP errors were zero. Empty results
count separately. In separate inspector runs the peak sampled used MiB
changed from 80.11 to 33.13 for district batches, 25.28 to 11.64 for
Rio point batches and 57.71 to 63.76 for mixed batches.

The five-entry cache repeatedly evicted directories in the mixed workload.
Retaining all 30 SDB metadata caches with the small blocks reduced mixed
reads to 29.17 and bytes to 263,298 per batch. Process CPU was 57.5 ms
with p50 61.49 and p95 223.62 ms. The three 12-batch inspector runs
matched the prior result hashes. Peak sampled used MiB were 32.23 mixed,
32.21 district and 11.70 Rio. Empty answers out of 300 were 0, 23 and
56 respectively. A 60-batch mixed run observed 38.40 MiB used and 52.95
MiB allocated at peak, with process HWM 181,620 KiB. Production memory
and concurrent requests remain unverified.

## Missing-state retrieval

Run `python bench/national.py` and `../../worker/node_modules/.bin/tsx bench/national.ts`.
On one deterministic in-index row per municipality (5,570), removing
the UF and CEP previously produced no answers. The nationwide directory
returned 5,040 answers with 5,024 first-place source-row matches. Adding
the original CEP gave 5,567 answers and 5,567 source matches. Neither
variant returned a wrong municipality code in this sample. With a state,
source matches remained 5,553 plain and 5,569 each with CEP and unit
variants. This measures retrieval of indexed inputs, not independent
location accuracy. The 2,700 locality challenge aggregates were unchanged.

## Rio residential-area holdout

Method fixed at 64e6835. See [Rio sampling and provenance](bench/RIO.md)
for the independent 6,236 small low-rise buildings in predominantly
residential areas. These are 2013 municipal building centroids in one
city. Occupancy and household type are unknown. Do not generalize this
to detached homes or national residential performance. Neither engine
received district or CEP. The Worker parsed address strings locally.
Offline geocodebr Python 8122074 received structured fields and the Rio
municipality slice of the verified release.

| Measure | Worker | geocodebr |
|---|---:|---:|
| Answers and correct municipalities | 4985 | 6236 |
| Number matches including estimates | 4919 | 4925 |
| Address point / interpolation, % all | 72.10 / 6.78 | 69.00 / 9.97 |
| Median / p90 / p95 metres, answered | 17 / 110 / 8379 | 21 / 25992 / 31461 |
| Within 10 / 25 / 50 m, % all | 12.64 / 59.20 / 68.75 | 11.71 / 55.68 / 64.79 |
| Within 100 m, count and % all | 4467 (71.63%) | 4240 (67.99%) |
| Within 250 m, % all | 73.83 | 71.01 |
| Over 1 km, count and % all | 299 (4.79%) | 1691 (27.12%) |
| Within 100 m / over 1 km, % answered | 89.61 / 6.00 | 67.99 / 27.12 |
| Top 1 / 3 / 5 within 100 m, % all | 71.63 / 72.50 / 72.74 | 67.99 / unavailable / unavailable |

The Worker abstained 1,251 times. The control includes coarse fallbacks.
Among 363 multi-candidate Worker responses, 228 first choices exceeded
1 km. The existing diagnostic that removes responses with alternatives
over 1 km from the first retained 4,673 answers, with 70.17% within
100 m and 1.27% over 1 km across all inputs. This diagnostic does not
change the API response.

On the same 4,985 cases answered by both, the 100 m rates were 89.61%
and 84.03%, median distances were both 17 m, and the rates over 1 km
were 6.00% and 11.19% respectively. On 4,716 cases with number matches
from both, 100 m rates were 90.06% and 87.98%, medians 16 and 17 m,
and rates over 1 km 5.92% and 7.46%. These are selected subsets.

Across all cases, 307 were within 100 m only for the Worker and 80 only
for geocodebr, including 51 Worker abstentions. Run the paired audit in
[the reference guide](bench/RIO.md) for the cross-tabs. No ranking
changes were made from these results.

## Additional Rio holdout and street evidence

Search frozen at bd28644. See [fourth panel](bench/RIO.md) for the IPP
sample and replay instructions. This is a new set of 9,917 buildings
from the same city and program. It cannot establish national accuracy.
Both local Workers received address strings without district or CEP.
Offline geocodebr Python 8122074 received the same components as structured
fields, using the verified municipality extract.

| Measure | b97b4eb | bd28644 | geocodebr |
|---|---:|---:|---:|
| Answers and correct municipalities | 8238 | 8352 | 9917 |
| Number matches including estimates | 8112 | 8226 | 8400 |
| Point / interpolation, % all | 72.82 / 8.97 | 73.97 / 8.97 | 69.69 / 15.01 |
| Median / p90 / p95 metres, answered | 18 / 6798 / 19575 | 18 / 6957 / 19648 | 23 / 26886 / 35491 |
| Within 10 / 25 / 50 m, % all | 10.45 / 56.70 / 66.66 | 10.70 / 57.71 / 67.68 | 9.79 / 53.65 / 63.64 |
| Within 100 m, % all | 69.07 | 70.12 | 66.42 |
| Within 250 m, % all | 70.76 | 71.79 | 68.64 |
| Over 1 km, % all | 10.50 | 10.65 | 27.87 |
| Within 100 m / over 1 km, % answered | 83.15 / 12.64 | 83.26 / 12.64 | 66.42 / 27.87 |
| Top 3 / 5 within 100 m, % all | 71.16 / 71.76 | 72.14 / 72.88 | unavailable |

The 114 additional answers included 102 within 100 m and 11 over 1 km.
Across all inputs 122 entered the 100 m band and 18 left. All 18 moved
beyond 1 km. The total over 1 km increased from 1,041 to 1,056.
This regression contrasts with development results. Among cases where
both current engines returned a number (7,816), the Worker had 83.80%
within 100 m against 82.60%, and 12.09% over 1 km against 11.96%.
Both medians were 18 m. The overall advantage in large errors depends
on the control's coarse fallbacks and the Worker's abstentions.

In Rio development (31,400) the change gained 256 answers and 260 net
within 100 m, with 19 fewer over 1 km. São Paulo development gained three
within 100 m among 1,250 SEHAB inputs with or without districts. Nationwide
in-index source matches on 5,570 rows fell by one to 5,552 plain and
5,023 without UF. CEP variants were unchanged. On the 2,700 repeated
numbers, district retrieval remained 2,698. Without districts the count
within 100 m fell from 1,270 to 1,257 and over 1 km rose from 1,019 to
1,029. The choice of reference among repeated numbers is synthetic.

The street index grew from 24,548,926 to 52,680,319 bytes. In local
workerd, 80 Rio point requests without added latency had p50/p95
5.87/14.11 ms before and 5.06/15.26 ms after. Twelve batches of 25 had
mean process CPU 26.67 to 30.00 ms, reads 13.83 to 17.42, bytes 98,669
to 125,708, and separately sampled peak used memory 11.69 to 11.97 MiB.
At 100 ms per read, twelve single queries had p50 110 to 118 ms.
No HTTP errors occurred. Production performance is unverified.

## District input and apartment fields

Frozen search 5a7566c. The [Rio district panel](bench/RIO.md) contains
7,591 independent building centroids. No CEP was supplied. The district
is an unambiguous municipal street label, not a field observed in a
customer list. The Worker parsed strings. Offline geocodebr Python
8122074 received structured fields using the verified Rio extract.

| Metric | Worker plain | Worker district | geocodebr plain | geocodebr district |
|---|---:|---:|---:|---:|
| Answers and correct municipalities | 6431 | 6431 | 7591 | 7591 |
| House numbers including estimates | 6329 | 6329 | 6277 | 6198 |
| Median / p90 / p95 m, answered | 17 / 136 / 4189 | 17 / 123 / 2315 | 21 / 20620 / 28496 | 23 / 2349 / 3986 |
| Within 100 m, % all | 75.15 | 75.44 | 70.93 | 70.11 |
| Over 1 km, % all | 5.01 | 4.58 | 23.26 | 17.17 |
| Within 100 m, % answered | 88.71 | 89.05 | 70.93 | 70.11 |
| Over 1 km, % answered | 5.91 | 5.41 | 23.26 | 17.17 |

On 5,924 records where both returned a number with district, 89.62%
versus 84.00% were within 100 m and 5.22% versus 5.79% exceeded 1 km.
Adding district moved 35 Worker answers into the 100 m band and 13 out.
Forty left the over-1-km group and eight entered. All 1,160 abstentions
remained. This measures the value of district information. The parent
already supported canonical districts with identical aggregate results.
Adding a separate synthetic apartment before the district gave zero
answers on b96c5b09 and reproduced the canonical aggregates on 5a7566c.

Run `../../worker/node_modules/.bin/tsx bench/formats.ts` on the earlier
2,700 repeated-number challenge. Apartment, spaced dash and comma-state
layouts went from zero responses to 2,699 answers and 2,698 source matches
each, equal to canonical. Omitting state gave 2,322 source matches, up
from zero. Among 435 abbreviated districts, within 100 m rose from 198
to 435 and over 1 km fell from 171 to zero. These are synthetic in-index
tests, not national accuracy measurements.

Local workerd, `node bench/runtime.mjs district-unit-batch 0 12`, 25 inputs
each, gave p50/p95 74.60/268.69 ms, process CPU 58.33 ms, 51.33 reads
and 350,848 bytes per batch. A separate inspector run sampled 33.97 MiB
peak used. The old layout missed 300 inputs and the new one missed 23.
Canonical district batch result hashes matched across builds. With 100 ms
added per read, twelve single district-unit requests had p50/p95
110.22/411.60 ms. These short local runs do not establish production limits.

## Compact street groups

Freeze c784205, parent ddaa87a. The [offset panel](bench/RIO.md) is
independent of the index. All 9,465 addresses in Rio have a district
label and no CEP. Offline geocodebr Python 8122074 received structured
fields. The Worker received strings. This sample does not cover ambiguous
district labels and cannot establish national performance.

| Metric | Parent | With street fallback | geocodebr |
|---|---:|---:|---:|
| Answers and correct municipalities | 7794 | 7805 | 9465 |
| Number matches including estimates, % all | 81.30 | 81.30 | 78.28 |
| Median / p90 / p95 m, answered | 16 / 60 / 205 | 16 / 61 / 207 | 20 / 2105 / 3382 |
| Within 100 m, % all | 76.33 | 76.42 | 72.54 |
| Over 1 km, % all | 2.39 | 2.39 | 17.05 |
| Within 100 m, % answered | 92.70 | 92.67 | 72.54 |

Eight of 11 additional street answers were within 100 m. Three were
between 100 m and 1 km. None exceeded 1 km. The method left 1,660
unanswered and all 226 previous errors beyond 1 km. Among 7,118 inputs
with numbers returned by both engines, 93.44% versus 90.99% were within
100 m and 2.46% versus 2.40% exceeded 1 km. For masked numbers the
Worker returned 297 street answers, 262 within 100 m and 12 over 1 km.
Coverage on this masking experiment is only 3.14%.

The in-index test (`python bench/clusters.py` followed by
`../../worker/node_modules/.bin/tsx bench/clusters.ts`) samples 100 eligible
rows per UF. With both district and CEP, 2,692 of 2,700 S/N queries
retrieved the original row. Eight kilometre markers were excluded.
There were no changes to the prior 5,570-row national or 2,700-row
repeated-number retrieval aggregates.

For the development diagnosis run the plain dev audit, then
`../../worker/node_modules/.bin/tsx bench/gaps.ts` and `python bench/gaps.py`.
The exploratory distance check uses local metre-per-degree approximations
and the mean of the street points. Only the standard scorer is used for
benchmark distances.

The new SDB contains 894,624 keys and adds 64,317,618 bytes. A cached
rebuild reproduced 31 manifests totaling 804,108,449 bytes in 137 s.
Local workerd, 12 batches of 25 in-index S/N requests
(`node bench/runtime.mjs cluster-batch 0 12`), p50/p95 25.58/158.88 ms,
mean process CPU 20.83 ms, 14.92 reads, 97,882 bytes and two empty
answers. A separate inspector run sampled 11.85 MiB peak used.
With 100 ms per read, 12 single requests had p50/p95 111/424 ms.
For the existing district-batch workload, mean reads rose from 51.33
to 53.25 and bytes from 350,848 to 373,599. All HTTP requests succeeded.
These short runs use local files and do not establish production limits.

## District evidence for spelling variants

Search frozen at dd718ed. See the [bridge protocol](bench/RIO.md).
The comparison covers 10,194 independent Rio building footprints with
a unique municipal district label and no postal code. It excludes
previous panels. geocodebr Python 8122074 used structured fields offline.

| Metric | Worker | geocodebr |
|---|---:|---:|
| Answers and correct municipalities | 8901 | 10194 |
| House number including estimates, % all | 85.98 | 82.08 |
| Within 100 m, % all | 77.78 | 72.85 |
| Over 1 km, % all | 6.99 | 18.00 |
| Median / p90 / p95 m, answered | 16 / 147 / 21547 | 20 / 3536 / 21145 |
| Within 100 m, % answered | 89.08 | 72.85 |

Against 498ee60 only two unanswered inputs gained a result. Both were
within 100 m. Development gains (70 of 71 new answers within 100 m in
26,204 cases) did not generalize at the same rate. All 713 prior errors
over 1 km remained. Among 8,036 cases with a house number from both
engines, 89.22% vs 87.08% fell within 100 m and 8.05% vs 7.78% exceeded
1 km. The Worker still loses on coverage and on this paired tail metric.
This sample cannot establish national accuracy.

The street SDB grew from 64,317,618 to 147,752,745 bytes (2,618,610
keys), bringing the total to 887,543,576. On the 71 selected development
successes, local workerd over 72 requests took 22.04/42.93 ms p50/p95,
17.50 ms mean process CPU and 7.39 reads of 50,487 bytes total on average.
For 12 batches of 25, mean CPU was 67.5 ms with 41.75 reads and 290,567
bytes per batch. A separate inspector run sampled 31 MiB peak used heap.
Adding 100 ms per read yielded a 348 ms median and 1,232 ms first request
over ten singles. Selection and cache reuse limit these timing results.

## Postal ranking with an explicit district

Frozen search 94b5e6b, parent d792a2f, unchanged indexes.
The [lane sample](bench/RIO.md) contains 8,410 independent Rio buildings
with a unique municipal district and no input CEP. The Worker received
strings and offline geocodebr Python 8122074 received structured fields.

| Metric | Worker | geocodebr |
|---|---:|---:|
| Answers and correct municipalities | 7438 | 8410 |
| House number including estimates, % all | 87.15 | 83.95 |
| Within 100 m, % all | 82.77 | 79.94 |
| Over 1 km, % all | 2.50 | 10.71 |
| Median / p90 / p95 m, answered | 17 / 48 / 161 | 19 / 1085 / 1868 |
| Within 100 m, % answered | 93.59 | 79.94 |

Relative to the parent on these same inputs, the number of errors over
1 km fell from 217 to 210. Two moved within 100 m and five into the
intermediate band. No inputs worsened across these bands. The number of
unanswered requests stayed at 972. On the 6,835 inputs for which both
engines returned a number, 94.13% vs 93.20% fell within 100 m and
2.60% vs 1.74% exceeded 1 km. The latter gap is 59 cases (178 vs 119).
Differences between this and earlier samples also reflect geography.
Do not infer a national accuracy gain from these results.

The São Paulo SEHAB development set with districts gained one result
within 100 m (1,135 to 1,136 of 1,250) with 16 errors over 1 km in both
versions. The 2,700 nationwide repeated-number retrieval aggregates
were unchanged. On local workerd, `node bench/runtime.mjs district-batch
0 12` averaged 54.58 reads and 396,095 bytes for 25 inputs, up from
53.25 reads and 388,073 bytes. Mean process CPU was 64.17 ms. On ten
single requests with 100 ms added to each read, median latency was
116 ms and the first request took 468 ms. These short samples include
cache reuse and do not measure production latency.

## Distant number and district conflicts

Search frozen at f4c9831, parent 0cedf17. The [cross sample](bench/RIO.md)
contains 8,018 Rio buildings with district labels and no input CEP.
Offline geocodebr Python 8122074 received structured fields, the Worker
received address strings. Both used the same reference centroids.

| Metric | Worker | geocodebr |
|---|---:|---:|
| Answers and correct municipalities | 6842 | 8018 |
| House number including estimates, % all | 83.97 | 81.70 |
| Within 100 m, % all | 78.20 | 75.89 |
| Over 1 km, % all | 3.47 | 15.76 |
| Median / p90 / p95 m, answered | 18 / 76 / 302 | 22 / 2309 / 4046 |
| Within 100 m, % answered | 91.64 | 75.89 |

On the identical inputs the parent had 283 errors over 1 km. Five
moved out of that band, three to within 100 m. No inputs crossed to a
worse band. All 1,176 unanswered cases remained unanswered. On the 6,308
inputs where both engines returned a number, 92.58% vs 90.87% fell
within 100 m and 3.38% vs 3.00% exceeded 1 km (213 vs 189). Coverage
and this paired tail metric still favor geocodebr. These results do
not establish national accuracy.

On 26,204 Rio development inputs, 32 errors over 1 km moved to a closer
band, 25 to within 100 m. Each replaced an address point with an estimate
in first place. The São Paulo SEHAB district development set (1,250)
gained one answer within 100 m and had one fewer error over 1 km.
The nationwide repeated-number check (2,700) retained identical
aggregates. Index size was unchanged.

On the 32 selected development cases, 33 local workerd requests including
a repeated first request averaged 3.18 reads and 30,819 bytes, up from
2.73 and 28,260. Median / p95 latency was 8.88 / 18.30 ms with no added
delay. Adding 100 ms per read increased the ten-request median from
116 to 220 ms and the first request from 439 to 880 ms relative to the
parent. Twelve batches of 25 averaged 91.67 ms process CPU. A separate
inspector run sampled 19.88 MiB peak used heap. On the broader São Paulo
district workload, twelve batches averaged 55 reads and 398,371 bytes,
up from 54.58 and 396,095. These local runs do not establish production
performance.
