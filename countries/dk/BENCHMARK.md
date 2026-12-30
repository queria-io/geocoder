# Denmark evaluation • 2026-12-30 UTC

Worker method frozen at 0deda16. No independent national accuracy estimate.
A correct lookup in the source register cannot establish the physical
accuracy of that register. No address-level predictions are published.
The tests below exercise the local SDB lookup. HTTP behavior is tested
separately in workerd.

## External building geometries (Aarhus only)

[Aarhus Kommune, SAVE](https://www.opendata.dk/city-of-aarhus/bevaringsvaerdige-bygninger-i-aarhus-kommune),
CC0. WFS KP_SAVE_gaeldende_borger, EPSG:25832. The 6,127 municipal records
are evaluated separately from all build inputs. The target is the centroid
of the supplied building polygon, or an interior point for an exterior
centroid. No geocoder supplied these benchmark coordinates. These are
buildings assessed for conservation value. The municipality does not
establish independent provenance of the address strings or rule out
shared upstream mapping. Treat this as a geometry check, outside the
strict independent benchmark. It cannot estimate national residential
accuracy, unit locations, or the quality of a particular entrance.

Exclude 3 malformed labels, 702 rows with non-unique normalized address
keys and 11 multipart shapes. Assign all rows of a BFE property to the
same panel using the first byte of SHA-256 of save1/ followed by BFE,
below 128 for confirmation. Keep 3,808 records without that ID out of
both partitions. Development has 814 rows, confirmation has 789.
No tuning used the municipal layer. Compare with the same addresses
and municipality-restricted lookup inputs on both sides. Running the
national DK index also gave the same aggregate results on this panel.

|Confirmation|Inputs|Answered|House|Municipality|Median m|≤100 m|>1 km|p95 m|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
|DK|789|774|774|774|1|774|0|13|
|Addok, number first|789|789|741|789|1|755|7|60|

DK answered 15 fewer and returned 33 more house matches. Addok can
return the street mean when a number fails. The one-municipality index
makes municipality accuracy largely a response-rate measure. The gap
in response rate is 1.90 percentage points. DK covered 98.10% of all
inputs within 100 m and 100% of its answers. Addok covered 95.69%.
Do not infer that all 15 missing answers reflect missing source coverage.

|DK confirmation group|Inputs|Answered|≤10 m|≤25 m|≤50 m|≤100 m|Median m|
|---|---:|---:|---:|---:|---:|---:|---:|
|Detached|430|424|422|424|424|424|1|
|Multi-family|185|180|160|175|180|180|2|
|Row or linked|93|93|93|93|93|93|0|
|Farmhouse|16|15|14|15|15|15|2|
|Other|65|62|37|54|61|62|5|

## Registry-derived matching

Take every 29th record by source ordinal. Block by MD5 of
dk1/ followed by postal code, slash and street. Reserve first hex digit
0–3 for confirmation. Take one row per block and house, then up to
30 per historical municipal code and panel ordered by a seeded hash.
This is a balanced stress test. Frequencies of input types do not
reflect production traffic. The same road can cross postal boundaries.
There are no verified parcel identifiers in this extract.

|DK panel|Inputs|Answered and house|Municipality|Median m|≤100 m|>1 km|p90 / p95 m|
|---|---:|---:|---:|---:|---:|---:|---:|
|Development|17,640|17,640|16,742|0|16,732|908|0 / 15,322|
|Confirmation|17,592|17,592|16,706|0|16,697|895|0 / 9,575|

Each panel repeats each address in six forms. In confirmation, all
2,932 instances per form were within 100 m for standard, ASCII, postal
town without code, joined tokens with DK prefix and invalid 0000 with
a correct town. This last test does not simulate a valid conflicting code.
The bare street and number group had 2,037 within 100 m, 895 beyond
1 km and 2,563 correct in the first five. Always examine ambiguity.
Overall top 1/3/5 counts were 16,697 / 17,098 / 17,223. All returned
coordinates used registered points, none used road interpolation.

### Paired development comparison

Use the first sampled site per municipality and all six forms against
nationwide indexes. Addok uses the numeric-first adapter described in
[research](RESEARCH.md). Both indexes derive from the same source.
Street-level Addok answers use the mean house position on that street
in the postal and municipal group. This tests input handling only.

|System|Inputs|Answered|House|Municipality|Median m|≤100 m|>1 km|
|---|---:|---:|---:|---:|---:|---:|---:|
|DK|588|588|588|562|0|562|26|
|Addok|588|588|450|550|0|445|84|

On a separate Copenhagen and Læsø pilot of 360 inputs, DK and adapted
Addok achieved 359 and 360 correct municipalities respectively, and
359 and 266 within 100 m. In the omission test, remove all Læsø points
from that pilot. Of 180 island inputs, one bare address resolved to a
mainland namesake 205,853 m away. The other 179 had no answer. There is
no independent fallback coverage. No full DAWA, Nominatim, Pelias or
Photon comparison was run. These results establish no overall ranking.

## Reproduce

Follow the setup and build in [README](README.md). Use a separate
Python 3.12 environment with addok==1.3.2 and redislite==6.2.912183
for the comparator. It starts its own Redis 6.2.14 on a private Unix
socket. Some platforms require development headers and a C++ compiler.
Use a clean shell and set ADDOK_PY to its Python executable.

~~~sh
node_modules/.bin/tsx --test bench/*.test.ts
python -m bench.stage_test
python bench/sample.py
node_modules/.bin/tsx bench/run.ts dev
node_modules/.bin/tsx bench/run.ts check
bash bench/pilot.sh
python bench/streets.py
"$ADDOK_PY" bench/comparator.py
node_modules/.bin/tsx bench/compare.ts
NUMBER_FIRST=1 "$ADDOK_PY" bench/comparator.py
node_modules/.bin/tsx bench/compare.ts
NATIONAL=1 python bench/streets.py
NATIONAL=1 NUMBER_FIRST=1 "$ADDOK_PY" bench/comparator.py
NATIONAL=1 node_modules/.bin/tsx bench/compare.ts
node_modules/.bin/tsx bench/run.ts paired
python bench/aarhus.py
node_modules/.bin/tsx bench/run.ts save-dev
node_modules/.bin/tsx bench/run.ts save-check
bash bench/local-save.sh
SAVE=1 python bench/streets.py
SAVE=1 NUMBER_FIRST=1 "$ADDOK_PY" bench/comparator.py
SAVE=1 node_modules/.bin/tsx bench/compare.ts
~~~

The municipal service is live. Retain the pinned private snapshot for
reproduction if the service changes. The optional strict parser probe
takes the absolute path of DAWA 42efdd8 packages/server/apiSpecification/adresseRegex.js
and .cache/dev.json as arguments to node bench/dawa.cjs.

The scorer uses the shared rounded distance in metres. Percentiles
use nearest rank among answers. Rates are stored over all inputs and
over answers. A top-k hit requires literal street, house and postal code
plus distance at most 100 m. A house-level response describes the match
granularity. Accuracy is scored separately. See .cache/*-metrics.json for splits.

Run `python bench/residuals.py` after the restricted SAVE build. Of the
15 unmatched labels, 11 shared the numeric stem on the same street and
postcode but differed in suffix, and four lacked that number on the
street. A suffix can identify another building. Historical aliases and
a verified entrance-to-building link would help distinguish a rename
from a genuinely different house. No rule was fitted to those cases.

## Local performance

`node bench/local.mjs dk 0` and `node bench/local.mjs dk 100` bundle the
Worker in Miniflare with a local range host, with either zero or 100 ms
of extra delay per read. Replace dk with jp for the Japanese fixture
town-index probe. The latter exercises a fixed key on the same harness,
so it cannot establish performance parity with the full Japanese API.
On 2026-12-30 the DK build covered 2,609,257 lookup sites. The SDB
files totalled 97,309,705 bytes. SQL took 43.57 s and SDB 103.26 s,
excluding download and shared preparation.

|Probe and delay|First / second ms|Warm p50 / p95 / p99 ms|Reads / bytes mean|Process CPU mean ms|Peak RSS MiB|
|---|---|---|---|---:|---:|
|DK 0|328 / 34|25 / 46 / 51|1 / 21,195|14.33|120.92|
|DK 100|597 / 132|116 / 139 / 198|1 / 21,195|9.67|119.75|
|JP fixture 0|156 / 16|18 / 45 / 48|2 / 239|4.00|97.60|
|JP fixture 100|643 / 234|219 / 237 / 331|2 / 239|7.00|97.44|

Each run uses a fresh workerd, a cold request and 30 warm single
requests including an immediate repeat. The DK run then checks one
batch of 25, one reverse and one autocomplete query. All HTTP checks
passed. Cold DK took three storage reads, warm one. Batch CPU was
370 / 200 ms with 25 reads and 529,610 bytes. The samples are small.
An earlier run had 43 ms warm p50 and 23.33 ms process CPU. Linux tick
counters include runtime overhead. Process RSS cannot certify a 128 MiB
isolate, and production R2, billed CPU and concurrency remain untested.

## Rebuild check

A second national build from the two cached source archives plus validation
took 307.633 s. It reproduced the coverage CSV, both shared Parquet
digests, the order-independent row fingerprints of all 5,741,715 SDB
inputs, and SHA-256 of the compressed directory and data file.
The manifest revision and source version changed. Preserve the manifest
and its referenced files together.
