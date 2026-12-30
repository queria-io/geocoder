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
