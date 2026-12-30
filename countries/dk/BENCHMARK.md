# Denmark evaluation • 2026-12-30 UTC

See [the latest bare-input comparison](#street-evidence-across-postal-boundaries) for the rebuilt national index. Earlier measurements describe their named revisions.

Initial Worker method frozen at 0deda16. No independent national accuracy estimate.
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

## Local Photon and public client checks

Compare Photon 1.3.0 (523a59b4) with a separate [GraphHopper Denmark
extract](https://download1.graphhopper.com/public/europe/denmark/index.html),
photon-db-denmark-1.0-latest.tar.bz2, imported 2026-12-27T00:00:57Z,
SHA-256 c788e58e0f2b000c5956a4c179c3dd2d727696c6008736f94f9e61a21625c191.
The rolling file will change. Keep a private snapshot to reproduce these
counts. Data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright),
ODbL, used for comparison only. Extract outside this repository.
Run from the directory containing photon_data with Java 21 and the
[release jar](https://github.com/komoot/photon/releases/tag/1.3.0).

```sh
java -Xmx3g -jar photon.jar serve -listen-ip 127.0.0.1 -listen-port 2322
# From countries/dk after generating the Addok and SAVE panels
python bench/photon.py save-dev paired save-check
node_modules/.bin/tsx bench/external.ts save-dev paired save-check
```

Free text, default language, up to five features. Derive municipality
from the same DAGI overlay. A house count denotes presence of a number
on the returned feature. Top-1 also requires the literal street, number,
postal code and a distance within 100 m. Different map vintages,
feature positions and parsers all contribute to differences.

|Photon panel|n|Answered|House|Municipality|Median m|≤100 m|>1 km|Exact top-1|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
|National register variants|588|577|471|537|0|438|100|417|
|Bare subset|98|98|95|58|0|58|40|56|
|Aarhus development|814|814|811|814|1|810|0|760|
|Aarhus regression|789|789|783|789|1|785|1|734|

For an offline check of the official Adressevælger client at ab5bdb0,
run `node bench/adressevaelger.mjs /path/to/adressevaelger/src/api.js save-dev paired dev`.
The client rejected 0/814, 0/588 and 54/17,640 queries for length,
respectively. The test replaces fetch with an empty response. No live
public service accuracy or coverage has been measured.

## Fresh register controls and paired changes

Run `python bench/residential.py` after sample.py. Exclude every
(street, postcode) in the original development and confirmation samples.
Sample every thirteenth source row starting at one. Split by first hex
digit of MD5(dk2/postcode/street), 0–3 reserved, then order by
MD5(dk2/source_row) and cap each municipality at 50 per partition.
This weights entrances with many units more heavily than a sample
of distinct entrances. Building use is unknown. The two variants share
a label. Never use this set for independent accuracy claims.

Run `node_modules/.bin/tsx bench/run.ts dk2-train` first, then dk2-test
after freezing the method. Repeat with MODE=reject and MODE=municipality.
Municipality mode supplies the correct code for the whole batch as an
extra input. Its accuracy is conditional on knowing that code.
For a paired transition table, save the previous 71ec7ab build's
public/sdb as .cache/sdb-v1, src/index.ts as .cache/v1.ts and
src/sdb.generated.ts as .cache/sdb.generated.ts before rebuilding.
Then run `node_modules/.bin/tsx bench/delta.ts dk2-train dk2-test save-dev save-check`.
Near means at most 100 m, far means over 1 km.

### Follow-up results

The register comparison was frozen at 8c5c2bf. The subsequent street
guard at 1157d6e affects only missing numbers with a postcode. All counts
below use all inputs except distance quantiles, which use answers.

|Panel and policy|n|Answers|Municipality|≤100 m|>1 km|
|---|---:|---:|---:|---:|---:|
|Reserved standard|4883|4883|4883|4883|0|
|Reserved bare, registration count|4883|4883|3438|3419|1464|
|Reserved bare, correct municipality supplied|4883|4883|4883|4729|154|
|Reserved bare, reject tied candidates|4883|2739|2739|2739|0|
|Earlier national comparison, updated DK|588|588|559|558|30|
|Aarhus regression, updated DK|789|789|789|786|0|

The previous bare baseline missed by over 1 km on 1,596 of the
4,883 reserved rows. Ranking by registrations moved 201 from over
1 km to within 100 m and 69 the other way. Bare top-3 and top-5
counts reached 3,997 and 4,233. The earlier national comparison
regressed from 562 to 558 within 100 m (four gains and eight losses).
Bare addresses with multiple geographically separated candidates
remain unsafe for unattended use. Prefer the reject policy when false
positives are costly. A zero in this sample is no guarantee elsewhere.

The earlier Aarhus panel is now a regression set. The national and
municipality-only versions of DK gave identical aggregate accuracy.
774 answers matched a house number. The remaining 15 were street
references, 12 within 100 m. Median and p95 distances were 1 m and
15 m. The detached subset reached 428/430 within 100 m and multi-unit
buildings 185/185. The three farther answers were all within 1 km.
For this panel Addok answered 789 with 755 within 100 m and Photon
answered 789 with 785 within 100 m. Comparisons depend on source
coverage, extract date and geographic scope.

In the separate 3,808-row exploratory set without property IDs, the
unbounded nearest-number rule introduced two errors over 1 km.
Restricting references to a difference of at most two removed both
and reduced answers from 3,802 to 3,797, including one lost result
within 100 m. This set informed the guard and cannot validate it
independently. Use `bench/run.ts save-unlinked` to repeat.

### Updated local cost

The national SDB occupies 140,822,883 bytes. Building from Parquet
took 175.425 s. Run `CONTEXT_TEST=1 node bench/local.mjs dk 0` and
repeat with 100. The last probes check a known municipality and a
25-row missing-suffix batch. With no injected delay, warm single
requests (30) had p50/p95 18.05/28.78 ms, mean process CPU 10.33 ms
and one read averaging 21,066 bytes. With 100 ms per read the
p50/p95 were 115.34/130.17 ms. The exact batch used 25 reads,
the reference batch 50 across two rounds. Peak workerd process RSS
reached 137.55 MiB including the latter probe. This exceeds the
128 MiB process target. Isolate memory and production costs remain
unverified. All 72 local HTTP probes passed.

### BBR inventory

After confirming rights and obtaining an approved INSPIRE BBR GeoPackage
with a trusted SHA-256, run `python bench/bbr_audit.py FILE SHA256`
(Python 3.11+). The read-only inventory counts non-empty address, use
and ID fields, reports the declared CRS and tests the geometry header.
It cannot establish how the address or point was created. Check source
lineage, building surveys, point placement codes, positional accuracy,
property grouping and independent address collection before admitting
any label. Only the synthetic inventory test has run.

## Local lists without town or postcode

The Worker at 25c414c was tested on a new register panel. Run
`python bench/lists.py` after sample.py and residential.py.
Exclude all earlier sampled postal streets. Keep source rows congruent
to 2 modulo 5 with non-null municipality. Partition by the first MD5 hex
digit of lists3/postcode/street (0–7 development, 8–f confirmation).
Deduplicate house numbers per postal street and draw up to 25 per
municipality in MD5(lists3/source_row) order. Each of 98 municipalities
contributed 25 rows per partition. The actual query contains only a
street and house number. These are registry matching controls.
The grouping assumption carries additional location information.

Use `node_modules/.bin/tsx bench/run.ts lists-dev` and repeat on
lists-test after freezing. Run with MODE unset, joint, mixed and
municipality. Joint receives only the shared-municipality assumption.
Mixed sorts by street across municipalities to stress that assumption.
Municipality supplies the correct code directly, an oracle control.

|Partition and mode|Inferred rows|Answered|Correct municipality|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|---:|
|Development, separate|0|2450|1697|1689|761|
|Development, joint|2425|2450|2438|2367|83|
|Confirmation, separate|0|2450|1692|1687|763|
|Confirmation, joint|2450|2450|2450|2387|63|
|Confirmation, mixed|0|2450|1692|1687|763|
|Confirmation, supplied code|0|2450|2450|2387|63|

On the confirmation lists, both separate and joint runs used 2,190
reads and 47,410,287 bytes. The 63 remaining outliers were within
the correct municipality. Top three and five strict counts for joint
were 2,448 and 2,450. No assertion about arbitrary mixed lists or
single-address improvement follows. For local HTTP checks use
`COUNT=0 SINGLE=1 LIST_TEST=1 node bench/local.mjs dk 0`.

### Repeating the list comparisons

Run `python bench/save_bare.py` to remove the town, district and
postcode from the old Aarhus building regression set. Group rows in
their existing property-split file order. The resulting requests are
a stress test derived from the labels, not original user queries.
Alongside the standard list sample run:

```sh
NATIONAL=1 python bench/streets.py
NATIONAL=1 NUMBER_FIRST=1 LISTS=1 /path/to/addok-venv/bin/python bench/comparator.py
ADDOK=1 node_modules/.bin/tsx bench/external.ts lists-test save-bare
# With the separate local Photon extract described above
python bench/photon.py lists-test save-bare
node_modules/.bin/tsx bench/external.ts lists-test save-bare
node_modules/.bin/tsx bench/run.ts save-bare
MODE=joint node_modules/.bin/tsx bench/run.ts save-bare
MODE=municipality node_modules/.bin/tsx bench/run.ts save-bare
node_modules/.bin/tsx bench/list_sizes.ts lists-test
node_modules/.bin/tsx bench/list_sizes.ts save-bare
```

Report the untouched comparator ranks separately from the experimental
intersection of their first five results. The latter is a client-side
control, not native list support. Candidate truncation may eliminate
the true municipality before any intersection. The list-size diagnostics
subdivide each existing 25-row list, leaving singleton tails independent.
They count changes in distance bands without exporting individual sites.

### Historical GSearch SQL setup

Use a **disposable local** PostgreSQL 17 cluster with PostGIS 3.5,
fuzzystrmatch, unaccent and dict_xsyn. Use a private Unix socket.
Do not point this test at a shared database. Clone
[Klimadatastyrelsen/gsearch](https://github.com/Klimadatastyrelsen/gsearch)
at 1e917d0ed6a1d88c061138a8f7112cc5dd7dc000. Install its two
db/seed/templates/*.rules files in the disposable installation's
share/tsearch_data directory. Use psycopg[binary] 3.2.13 and the DK
build environment. With PGHOST set to the private socket directory:

```sh
createdb --template=template0 --encoding=UTF8 --locale=C.UTF-8 --locale-provider=icu --icu-locale=da-DK dk_gsearch
export PGDATABASE=dk_gsearch
python bench/gsearch_build.py /path/to/gsearch
python bench/gsearch_query.py lists-test save-bare
GSEARCH=1 node_modules/.bin/tsx bench/external.ts lists-test save-bare
```

Only the isolated comparison process uses PostgreSQL. The script reads
the upstream SQL directly from pinned Git objects. It omits the role
ownership statement, builds the tables before inserting data and replaces
the foreign registry joins with a local DAR projection of all 2,609,257
sites. Names stand in for road IDs and source rows for house IDs.
Display text is reconstructed. Road codes, road points and municipality
names are unavailable. These fields do not drive the normal text rank.
Use the original road and house vector definitions, indexes, count table
and api.husnummer function. Run the raw strings with fixed filter 1=1,
limit five and output SRID 4326. Count timeouts and parsing failures as
unanswered. Retain the aggregate scores only. Stop the local cluster
after comparison. This is a common-input SQL comparison, without the
public Java request layer, production data or service deployment.

## Bare input regression at bdad7e1

Results from 2026-12-30 UTC. Each engine saw the same strings without
towns or postcodes. The first panel uses the register on both sides.
The second uses external SAVE building centroids in Aarhus with possible
shared address lineage. Both panels were reused after inspection.
Neither measures independent residential accuracy across Denmark.

Counts use all inputs. House counts reflect the reported match level,
including wrong houses. Municipality counts require the correct code.
Distances use the first candidate and median and p95 use answered rows
only, in metres. Top k requires matching street, number and postal code
within 100 m. Joint DK uses the declared grouping of up to 25 rows
without a supplied code. Compare the separate rows for ordinary lookup.

|Panel|Engine|Answered|House|Municipality|≤100 m|>1 km|Top 1/3/5|Median|p95|
|---|---|---:|---:|---:|---:|---:|---|---:|---:|
|Register 2450|DK separate|2450|2450|1692|1687|763|1687/2020/2113|0|207208|
|Register 2450|GSearch SQL|2450|2450|1656|1654|796|1653/1969/2096|0|219444|
|Register 2450|Photon|2450|2419|1562|1549|896|1522/1874/2009|0|215937|
|Register 2450|Addok|2450|2054|1410|1315|1068|1249/1601/1729|0|231667|
|Register 2450|DK joint|2450|2450|2450|2387|63|2387/2448/2450|0|0|
|SAVE 789|DK separate|785|783|457|457|328|437/573/618|6|155688|
|SAVE 789|GSearch SQL|779|779|432|432|347|412/578/627|8|156615|
|SAVE 789|Photon|789|772|493|489|297|469/604/644|3|155539|
|SAVE 789|Addok|789|721|480|460|317|436/549/601|4|146285|
|SAVE 789|DK joint|786|776|759|757|27|714/726/727|1|29|

The historical GSearch SQL build took 284.60 s and occupied
1,945,859,763 bytes including staging. Queries took 293.14 s for
the register and 106.27 s for SAVE with no query errors. Applying
client-side intersection to the first five candidates from GSearch,
Photon and Addok gave 1694, 1577 and 1347 within 100 m on the register
and 449, 507 and 470 on SAVE. DK can intersect before truncation.

For SAVE, separate DK missed four answers and three hits within 100 m
relative to Addok. Photon led separate DK by 32 hits. Of 430 detached
houses, 184 were within 100 m separately and 405 jointly. Of 185
multifamily buildings, 173 and 183 were within 100 m. Supplying the
known municipality directly gave 783 hits in 785 answers across SAVE.
A number can resolve elsewhere when the intended local number is
missing. A nearby street reference remains a street estimate.

To reproduce the paired changes, build the previous SDB at ccd7504
using the same Parquet. Preserve public/sdb as .cache/sdb-prefix
and copy src/sdb.generated.ts to .cache/ before rebuilding at bdad7e1.

```sh
git show ccd7504:countries/dk/src/index.ts > .cache/before-lists.ts
git show 28e325f:countries/dk/src/index.ts > .cache/prefix.ts
bash scripts/index.sh
for panel in save-dev-bare save-bare save-unlinked-bare; do
  MODE=joint node_modules/.bin/tsx bench/transitions.ts "$panel"
done
```

The joint SAVE run progressed from 642 to 697 to 757 hits within
100 m. All 642 original hits survived. Relative to the intermediate
prefix method, 67 rows entered the band, six moved beyond 1 km and
one lost its answer. Complete membership can reveal multiple districts
in one municipality. Rejecting an uncertain reference can also invalidate
the proposed area for the rest of a list. On the 814 development rows
the same change gained 28 hits and lost 13. With postal information
intact the SAVE 789 score breakdown was unchanged at 786 within 100 m,
three between 100 m and 1 km, and zero beyond.

Grouping by two gave 611 SAVE hits but moved one from within 100 m
to beyond 1 km. Groups of five gave 752. On the register, groups
of two, five and 25 gave 2184, 2387 and 2387 hits. With a deliberately
mixed street sort, pairs produced 120 incorrect inferred codes and
32 near-to-far errors against 19 far-to-near corrections. Mixed groups
of five produced eight incorrect inferred codes and groups of 25
produced no inferences. Do not infer scope from list length.

### Rebuilt index and local workerd

Building from 2,609,257 sites took 129.36 s and produced 141,527,991
bytes (+705,108). Both register modes used 2,190 reads and 47,412,189
bytes. Separate and joint SAVE used 385 and 403 reads, respectively,
for 8,888,456 and 9,233,199 bytes.

```sh
for lag in 0 100; do
  BARE_TEST=1 CONTEXT_TEST=1 LIST_TEST=1 node bench/local.mjs dk "$lag"
done
PROFILE=1 BARE_TEST=1 CONTEXT_TEST=1 LIST_TEST=1 node bench/local.mjs dk 0
```

All 40 probes passed in each run. Standard forward measurements include
one initial request then 30 warm calls. The second repeats the first.
Times in ms. CPU is mean process CPU from kernel ticks.

|Delay per read|First|Second|p50|p95|p99|CPU|Peak process RSS MiB|
|---|---:|---:|---:|---:|---:|---:|---:|
|0|223.68|17.73|15.13|88.61|113.05|11.67|165.67|
|100|461.66|118.22|115.40|148.62|149.60|9.33|161.16|

Each warm request used one read averaging 21,066 bytes. A 25-address
standard batch used 25 concurrent reads, 526,724 bytes and 230 ms CPU
without delay. At 100 ms delay, the local list POST took 193 ms in one
round of 24 reads. The synthetic bare suffix stress batch needed three
rounds (8, 3, 2 reads) and 393 ms. These are single batch observations.
The separate inspector run sampled the user isolate between probes.
Maxima were 26.86 MiB used V8 heap, 42.62 MiB total heap, 0.37 MiB
embedder heap used and 6.60 MiB backing storage. Sampling misses
in-request peaks. Process RSS exceeded 128 MiB. Compliance with the
production isolate limit remains unverified.

## Street evidence across postal boundaries

The 2026-12-30 UTC regression at 0e52772 used the same DAR snapshot,
panels and external runs as bdad7e1. These are reused controls.
No independent national residential estimate follows. On the national
2,450-row register control, separate DK still returned all addresses
and 1,687 hits within 100 m. Local groups of 25 still gave 2,387 hits.
The new keys only affect missing number evidence.

|Aarhus, no town or postal code|Answered|House level|Correct municipality|Within 100 m|Over 1 km|Strict top 1/3/5|
|---|---:|---:|---:|---:|---:|---|
|Previous separate|785|783|457|457|328|437/573/618|
|Current separate|789|783|461|461|328|437/573/618|
|Previous joint|786|776|759|757|27|714/726/727|
|Current joint|789|774|789|786|0|736/736/736|
|Current supplied municipality|789|774|789|786|0|736/736/736|
|Photon separate|789|772|493|489|297|469/604/644|
|Addok separate|789|721|480|460|317|436/549/601|
|Historical GSearch SQL separate|779|779|432|432|347|412/578/627|

The four new separate answers all fell within 100 m. Three were ambiguous.
Each was a street estimate. Ordinary results still trail Photon by 28 hits
and have 11 more errors beyond 1 km than Addok. The extra 29 joint hits
come from 26 distant errors and three missing rows. The other distant
error moved into the 100 m to 1 km band. With grouping, 428 of 430
detached houses and all 185 multifamily rows fell within 100 m. The
corresponding separate counts were 185 and 175.

On the exploratory 3,808 unlinked rows the 17 additional separate
answers included 12 within 100 m, one in the middle and four beyond
1 km. Sixteen were ambiguous. No previously answered first candidate
changed. Joint search improved from 3,679 to 3,757 hits within 100 m
and reduced distant errors from 104 to 35, including three newly
answered distant errors. An input missing all locality information
can match many different places.

The SAVE panel gave 615 hits in pairs, 761 in groups of five and 786 in
groups of 25. A local pair still moved one good answer beyond 1 km.
Deliberately mixed register pairs still produced 120 wrong inferred codes.
Use the grouping flag only for lists known to be local.

### Reproduction and costs

At 0dbc585 build the previous SDB from the same Parquet and copy
public/sdb to .cache/sdb-postal. Copy src/sdb.generated.ts to .cache/
and src/index.ts to .cache/postal.ts. Return to this revision and run

```sh
bash scripts/index.sh
node_modules/.bin/tsx bench/parse_delta.ts
node_modules/.bin/tsx bench/number_delta.ts save-dev-bare save-bare save-unlinked-bare
for panel in save-dev-bare save-bare save-unlinked-bare lists-test; do
  for mode in default joint municipality reject; do
    MODE=$mode node_modules/.bin/tsx bench/run.ts "$panel"
  done
done
```

The national SDB grew by 7,145,566 bytes to 148,673,557 bytes. Building
from Parquet took 156.96 s. SAVE separate used 389 reads and 9,012,929
bytes, joint 407 reads and 9,546,929 bytes. The national separate and
joint controls both used 2,190 reads and 47,416,328 bytes.
Repeat the workerd commands above without PROFILE at 0e52772. All 40
checks passed per run. The two 30-call warm samples used one read per
request averaging 21,066 bytes. CPU is process time from kernel ticks.

|Delay per read in ms|First ms|Second ms|p50 ms|p95 ms|p99 ms|Mean CPU ms|Peak process RSS MiB|
|---|---:|---:|---:|---:|---:|---:|---:|
|0|542.38|29.31|29.32|58.17|60.44|13.00|164.17|
|100|560.74|133.13|116.01|170.34|173.27|10.67|165.28|

Without delay the ordinary 25-row batch took 350 ms CPU. At 100 ms
delay per read the synthetic suffix batch needed two rounds (8 and 14
reads, 557,408 bytes, 452 ms). The previous run took 393 ms and three
rounds. Fewer rounds came with more data. These single observations
cannot isolate the effect of the change. Production memory remains
unverified.

### Withholding ties

With `ambiguity=reject` on separate inputs the outcomes were

|Panel|Inputs|Answered|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|
|Register|2450|1353|1353|0|
|SAVE|789|363|355|8|
|SAVE unlinked|3808|2037|2008|24|

Withholding trades coverage for fewer distant errors. Even a unique
register match can be in a different town from the intended building.

At e62b7e6 a street ending in a year can be parsed before a bare house
number. Comparing parsed fields with 0dbc585 across nine panel files
changed only one SAVE development row. The 814-row separate run moved
from 813 to 814 answers and from 494 to 495 hits within 100 m compared
with 0e52772. Joint hits improved from 804 to 812 and distant errors
fell from seven to zero as the repaired row allowed a group decision.
These development changes do not constitute fresh confirmation.

A final zero-delay workerd repeat at e62b7e6 passed all 40 probes.
First and second requests took 398.60 and 48.31 ms. Warm p50/p95/p99
were 22.84/58.91/61.48 ms with 11.67 ms mean process CPU. The ordinary
25-row batch used 260 ms CPU. Process RSS peaked at 164.44 MiB.

## Floor and door evidence

At 1ead0ce the national h/ entries included 1,459,759 supported unit
registrations. The index was 150,248,297 bytes (+1,574,740), built in
114.61 seconds from Parquet. `python bench/collisions.py` counts
1,744,264 folded street-number keys among 2,609,257 sites. Of the
sites, 1,103,581 have a key shared across municipal codes. One key
covers 186 sites. A single deterministic choice per folded key could
recover at most 2,977,464 of 3,933,406 registration rows at their exact
site if every row were equally likely and only that key were available.
This ceiling excludes spelling, units and all location hints. It does
not measure distance accuracy.

Use `python bench/units.py` with the same two Parquet inputs to draw
40 entrances per municipality per split. The first MD5 hex digit of
unit4/ plus the folded street assigns 0–7 to development and 8–f to
confirmation nationwide. Take the lowest MD5 of unit4/ plus source row
within a postal street-number group and draw in hash order. Every
entrance has a supported unit label. This comparison uses DAR on both
sides, may overlap older controls and gives each municipality equal
weight. The test split was scored after freezing the change.

```sh
python bench/units.py
python bench/unit_compare.py
for panel in units-dev units-test units-paired; do
  node_modules/.bin/tsx bench/run.ts "$panel"
done
node_modules/.bin/tsx bench/unit_delta.ts
# Same local servers, imports and versions as above
python bench/gsearch_query.py units-paired
GSEARCH=1 node_modules/.bin/tsx bench/external.ts units-paired
python bench/photon.py units-paired
node_modules/.bin/tsx bench/external.ts units-paired
NATIONAL=1 NUMBER_FIRST=1 UNITS=1 "$ADDOK_PY" bench/comparator.py
ADDOK=1 node_modules/.bin/tsx bench/external.ts units-paired
```

|Panel|Variant|Answered|Correct municipality|Within 100 m|Over 1 km|Strict top 1/3/5|
|---|---|---:|---:|---:|---:|---|
|Dev|Bare|3920|3280|3272|648|3272/3649/3763|
|Dev|Registered unit|3920|3502|3499|421|3499/3794/3852|
|Test|Bare|3920|3346|3345|575|3345/3710/3781|
|Test|Registered unit|3920|3548|3548|372|3548/3806/3855|
|Test|Synthetic 99. 9999|3920|3346|3345|575|3345/3710/3781|

Before the change the development unit input gave 3,915 answers and
3,267 hits within 100 m. A four-digit door could be misread as a postal
code. Registration evidence changes ranking without certifying the unit.

### Matched local comparison

Take the first five confirmation entrances per municipality, 490 per
variant. These raw inputs have no postcode or town. GSearch used the
historical house-number SQL function, which does not implement full unit
search. This isolates the behavior of a house-number endpoint when the
caller retains unit text. It cannot characterize the separate adresse
function or the hosted service. Addok uses its number-first adapter.

|Engine|Variant|Answered|House level|Within 100 m|Over 1 km|
|---|---|---:|---:|---:|---:|
|DK|Bare|490|490|417|73|
|DK|Unit|490|490|443|47|
|Photon|Bare|490|483|314|174|
|Photon|Unit|421|384|186|231|
|GSearch SQL|Bare|490|490|334|156|
|GSearch SQL|Unit|78|78|19|59|
|Addok|Bare|490|356|230|236|
|Addok|Unit|343|229|153|173|

GSearch queries took 254.33 s with no logged query errors. Photon
queries took 97.37 s. Addok took 264.34 s including import.

On the test split, 203 distant hits moved within 100 m with registered
units and no near hits moved beyond 1 km. The synthetic label changed no
first result. A more realistic corruption used the next entrance's unit
cyclically, including possible coincidences. It moved 78 near hits beyond
1 km and rescued 49 distant hits. The ambiguous count remained 1,755.
Avoid relying on unverified unit fields.

Set UNIT_TEST=1 alongside the BARE_TEST, CONTEXT_TEST and LIST_TEST
flags in bench/local.mjs. All 41 local workerd probes passed at each
delay. Warm forward calls averaged one read and 20,786 bytes (n=30).
The no-delay 25-row standard batch used 140 ms CPU and the unit batch
used 100 ms CPU, 25 reads and 512,617 bytes. These are individual
process observations. Production isolate memory remains unverified.

|Lag per read ms|First ms|Second ms|p50 ms|p95 ms|p99 ms|Mean CPU ms|Process RSS MiB|
|---|---:|---:|---:|---:|---:|---:|---:|
|0|163.40|19.93|12.27|26.11|55.42|9.00|163.45|
|100|433.01|124.48|115.70|143.56|179.67|9.67|165.72|

## External residential geometry, December 2026

The Worker and national SDB were frozen at 2ad793f before scoring
these inputs. GeoFA preparation at 0e82e17 used the same index. This
check compares entrance coordinates to assessment polygons. Road
codes and address links share DAR provenance. It cannot establish
independent accuracy, accuracy for all Danish homes or building-level
accuracy of the register itself.

From 81 reporting municipalities the public view returned 349,309
assessment objects. No name, contact, free-text note, navigation
coordinate or owner field was requested. The projected geometry was
rounded to two decimals in EPSG 25832. All source rows are retained
in the dataset projection, including buildings outside residential use.
The live API does not guarantee a simultaneous historical snapshot.
For exact replays retain the original responses and their SHA256
manifest. Retrieve at most one request at a time with a delay between
requests. A denied request stops retrieval.

~~~sh
python bench/geofa_fetch.py
python bench/geofa.py
python bench/geofa_audit.py
for p in geofa-dev geofa-test-paired geofa-test; do
  node_modules/.bin/tsx bench/run.ts "$p"
done
# Use the isolated local installations described above
python bench/gsearch_query.py geofa-test-paired
GSEARCH=1 node_modules/.bin/tsx bench/external.ts geofa-test-paired
python bench/photon.py geofa-test-paired
node_modules/.bin/tsx bench/external.ts geofa-test-paired
~~~

Exclude repeated folded postal addresses, BBR building IDs and identical
geometry text. Require a positive BFE property number, the same reporting
and location code, a supported residential use, a parseable number and
a four-digit postcode. Reserve Aarhus for its separate controls. Of
190,972 remaining records, require valid positive area, one polygon
component and a representative point inside the study extent. Use
the polygon centroid or an interior point when necessary (2,634 cases).
Convert with pyproj using XY axis order. No nearest-address pairing,
distance-based trimming or postal-town inference enters the labels.

Group by property, assigning the first hex digit of MD5 of geofa1/
plus the decimal BFE number to development (0–7) or confirmation (8–f).
BFE is a property key. The extract cannot establish historical parcel
continuity after subdivision. The union includes 189,471 labels from
79 municipalities. Each split includes 78. The confirmation sample
omits 20 municipalities, including Aarhus and Frederiksberg, and is
biased toward buildings assessed for conservation. The query combines
street, number and postcode. The paired control uses at most five
confirmation objects per municipality ordered by MD5 of geo-compare1/
and source UUID and also removes the postcode for a second query.

|File|Rows|SHA256|
|---|---:|---|
|geofa-dev.json|94833|2fbb82aa6fae8373b8c2297c856054cf29e4191dddac1911a8f140f96c152543|
|geofa-test.json|94638|1e9b1205b2946116f218626dd6fc4e403859ecbcae1fbd70e5df7904e674d961|
|geofa-test-paired.json|772|97d2fc512c399fd990a31d40b6d3dc1b58231f1d1bd3b425f5ad1ae3da1b2cf4|

### Residential geometry results

All distance bands below are counts over all inputs. Median and p95 are
in metres over answers only. A municipality match requires an exact code.
The full runs used the Worker lookup against local SDB files, without
a municipality hint or grouping.

|Panel|Inputs|Answered|Correct municipality|House level|Within 100 m|Over 1 km|Median|p95|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
|Development|94,833|94,106|94,106|94,096|94,095|1|3|10|
|Confirmation|94,638|93,897|93,897|93,890|93,882|1|3|10|
|Detached|61,395|60,966|60,966|60,961|60,960|1|3|7|
|Multifamily|17,586|17,389|17,389|17,387|17,384|0|4|22|
|Terraced|12,647|12,533|12,533|12,533|12,531|0|2|8|
|Farmhouse|3,010|3,009|3,009|3,009|3,007|0|3|17|

Of the 94,638 confirmation inputs 89,571, 92,975, 93,758 and 93,892
were within 10, 25, 50 and 250 m respectively. The 100 m share was
99.201% of all inputs and 99.984% of answers. The answered p90 was
7 m. Strict top 1, 3 and 5 all counted 93,839. All 93,890 house matches
used address points. The remaining seven answers used street references.
The test took 113.46 s in batches of 25 with 93,669 range reads totaling
1,983,827,483 bytes. A failure to answer is a larger contributor than
distant answers for this postal input format. Copenhagen accounted for
203 of 741 unanswered confirmation rows. Do not treat the full control
as population representative.

### Local comparison on 386 properties

|Engine|Location hint|Answered|House level|Correct municipality|Within 100 m|Over 1 km|Top 1/3/5|
|---|---|---:|---:|---:|---:|---:|---|
|DK|Postal code|385|385|385|385|0|385/385/385|
|Photon|Postal code|386|385|386|384|1|378/378/378|
|GSearch SQL|Postal code|386|386|386|386|0|385/385/385|
|DK|None|385|385|235|233|152|233/301/322|
|Photon|None|386|380|230|226|159|222/270/286|
|GSearch SQL|None|386|386|238|235|151|234/300/318|

GSearch house-number SQL took 75.81 s and Photon 39.33 s.
GSearch led DK by one postal hit and two bare hits. Strict top-three
and top-five counts were slightly higher for DK on bare inputs.
These small differences do not establish superiority. Addok was measured
on the unit panel above and has no result on these properties.

The split audit found zero shared BFE numbers, BBR building IDs,
identical projected geometry strings or normalized postal addresses.
Among 737 development rows without an exact key, 659 lacked the folded
street altogether, 47 had the same number in another postcode, 20 had
the street in a different postcode, seven had a suffix conflict and
four lacked that number. Of the 94,096 exact keys all were unique and
11 were over 100 m from the assessment point. The audit counts closest
exact keys separately from Worker responses.

## Postal abbreviations after the geometry check

The investigation of missing development keys led to a new method
at 0730354. The original confirmation run above remains the frozen
comparison. Subsequent use of those rows is regression testing.

~~~sh
git show aba2edb:countries/dk/src/index.ts > .cache/without-alias.ts
cp src/sdb.generated.ts .cache/sdb.generated.ts
node_modules/.bin/tsx bench/alias_delta.ts geofa-dev geofa-test geofa-test-paired save-check save-bare lists-test units-test dk2-test check
for panel in geofa-test-paired geofa-dev geofa-test; do
  node_modules/.bin/tsx bench/run.ts "$panel"
done
python bench/alias_controls.py
node_modules/.bin/tsx bench/alias_delta.ts expanded-stress
node_modules/.bin/tsx bench/run.ts expanded-stress
~~~

The paired diagnostic selects every row with a nonempty expansion
key list. It fails if any previous candidate set changes or if a new
answer lacks the expansion flag. The 1,448 eligible development inputs
gained 121 answers and the 1,508 eligible confirmation inputs gained
117. All additions were in the correct municipality within 100 m.
None increased the strict top-k count because the source strings
retain the abbreviated spelling. There were no changes on the 386
paired properties, the previous SAVE, register list, unit, dk2-test
or initial check panels. The matched GSearch and Photon gaps above
therefore remain.

|Reused postal panel|Inputs|Answered|House level|Within 100 m|Over 1 km|Reads|Bytes|
|---|---:|---:|---:|---:|---:|---:|---:|
|Development|94,833|94,227|94,217|94,216|1|94,050|1,991,244,650|
|Confirmation|94,638|94,014|94,007|93,999|1|93,813|1,986,649,761|

The two full rescoring runs took 121.70 and 121.94 seconds. The
confirmation regression had 624 unanswered rows and 99.325% within
100 m over all inputs. Median error remained 3 m and p95 remained
10 m over answers. The original SDB is unchanged.

Add ALIAS_TEST=1 to the unit workerd invocation. Both 42-probe runs
passed, including the first 25 eligible GeoFA development inputs.
Without simulated delay the first and second requests took 181.99
and 28.48 ms. Warm p50/p95/p99 were 11.68/22.98/28.48 ms and mean
process CPU was 7.67 ms over 30 requests. At 100 ms delay per read
the corresponding warm percentiles were 113.69/124.83/148.18 ms.
The abbreviation batch used 14 reads, 458,588 bytes and 110 ms
process CPU without delay. RSS peaked at 166.25 and 166.93 MiB.
These local results cannot demonstrate production isolate compliance.

The separate spelling control shortened the initial word of registered
streets with one of six full forms, retained the postal code and house
number, and deduplicated by postal street and house. Of 20,139 inputs
in 94 municipalities, 20,138 returned the correct registered site and
one remained unanswered. The unresolved Gammel case has an existing
postal street under the shortened key. This control deliberately
uses labels from the same index and does not test arbitrary misspellings
or abbreviations with different meanings.

## Residential addresses without town or postcode (2026-12-30 UTC)

This regression uses the GeoFA building controls above. DAR contributes
to address labels. This is neither an independent national test nor a
fresh holdout. Compare the same 386 sites, one bare input per site.
The first four rows use single queries. For the next four, group by
known equality of postcode, withholding the value, and intersect the
returned top five postcodes before taking the first surviving result.
Keep the original ranking if the intersection is empty or nonunique.
The last row uses all eligible matches inside SDB before truncation.
Singletons stay independent. The 386 sites span 163 postal districts.

|Method|Answers|House|Municipality|≤100 m|>1 km|Top 1/3/5|
|---|---:|---:|---:|---:|---:|---:|
|DK|385|385|235|233|152|233/301/322|
|GSearch SQL|386|386|238|235|151|234/300/318|
|Photon|386|380|230|226|159|222/270/286|
|Addok|386|327|219|205|173|191/235/250|
|DK grouped top five|385|385|273|272|113|272/312/322|
|GSearch SQL grouped top five|386|386|280|279|107|278/310/318|
|Photon grouped top five|386|380|253|250|135|246/275/285|
|Addok grouped top five|386|329|241|226|151|211/239/249|
|DK grouped full set|385|385|344|343|42|343/362/365|

With postcode, Addok returned 386 answers, 336 house matches, 358 within
100 m and two beyond 1 km. The DK answer gap is one on each input type.
The missing site parses but has no direct answer. The official short name
field is absent from the index, and a name discrepancy remains a hypothesis.
GSearch SQL leads by two bare hits within 100 m and seven after identical
top-five filtering. The larger DK gain comes from retaining deeper candidates.
The same full-set comparison remains unmeasured for the other engines.
This uses the local GSearch SQL implementation and the earlier Photon run.
Addok 1.3.2 uses the same national street file and number-first adapter as
the unit run. Grouping is external postprocessing for all top-five rows.

```sh
NATIONAL=1 NUMBER_FIRST=1 GEOFA=1 "$ADDOK_PY" bench/comparator.py
ADDOK=1 node_modules/.bin/tsx bench/external.ts geofa-test-paired
GSEARCH=1 node_modules/.bin/tsx bench/external.ts geofa-test-paired
node_modules/.bin/tsx bench/external.ts geofa-test-paired
DK_TOP5=1 node_modules/.bin/tsx bench/external.ts geofa-test-paired
node_modules/.bin/tsx bench/bare.ts geofa-dev geofa-test geofa-test-paired
```

### How much ambiguity is intrinsic?

`python bench/bare_bounds.py geofa-dev geofa-test` groups literal street
and house strings. Given one deterministic answer per string, all labels
within a radius of that answer must lie within twice that radius of one
another. We allow half a metre per label for rounding. The largest such
neighbourhood bounds the possible hits from above. It need not be attainable.

For the 94,638 test labels there are 85,308 distinct strings. At least
9,330 inputs must be unanswered or more than 1 km away and at least
9,008 must miss the municipality, including abstentions. Development
has 85,655 strings among 94,833 inputs and corresponding lower bounds
of 9,178 and 8,859. These are properties of this particular sample.
They do not apply to lists with a valid common-district constraint.

`node_modules/.bin/tsx bench/postal_stress.ts` deliberately violates the
scope contract. Take consecutive bare queries from the 386-site control
and drop batches that have only one postcode. For size two, 22 of 384
rows received an inferred code, wrong on 14. One previous 100 m hit was
lost and one gained. For sizes five and 25 there were no inferences on
385 and 386 mixed rows respectively. Do not infer scope from row order.

### All residential controls with the locality removed

Run at 1449a2c on the national SDB. For each split, strip the locality
and postcode, preserve source order within each postcode and split into
batches of at most 25. Singleton tails stay unscoped. In the single
query mode, rows share I/O only. The paired runs took 458.30 s in Node
with an in-memory file reader. These are regression results across the
available GeoFA municipalities. The population is not nationally representative.

|Panel and mode|Inputs|Answers|Municipality|≤100 m|>1 km|Median / p95 m|
|---|---:|---:|---:|---:|---:|---:|
|Dev single|94833|94223|66691|66312|27904|4 / 210066|
|Dev shared postcode|94833|94223|91909|91875|2339|3 / 16|
|Test single|94638|94027|66471|66015|28001|4 / 208707|
|Test reject ambiguous|94638|52010|51957|51948|53|3 / 11|
|Test shared postcode|94638|94027|91657|91620|2393|3 / 15|

Distances use answered rows. Counts refer to all inputs. Removing only
the new bare abbreviation answers gives 56 fewer development answers
and 61 fewer test answers. Every addition was within 100 m. The test
single-query house count was 94,010. Strict top 1/3/5 counts went from
65,913/78,455/82,450 to 91,518/92,768/93,100 with the batch constraint.

|Test group|Inputs|Single >1 km|Shared >1 km|
|---|---:|---:|---:|
|Detached|61395|20074|1619|
|Terraced|12647|3683|389|
|Multifamily|17586|3550|354|
|Farmhouse|3010|694|31|

Shared scope moved 25,605 test rows from beyond 1 km to within 100 m,
three to the middle band and none in the reverse direction. Of 82,091
rows with an inferred code, two disagreed with the label. Running
`python bench/postal_audit.py` reproduces the two disagreements on
exact keys. Both belong to a two-row batch and neither had the labelled
postcode among its exact candidates. A unique intersection can still be wrong.

With POSTAL_TEST=1 plus the five earlier probe flags, local workerd
passed 44 probes each at zero and 100 ms simulated read delay.
Warm single-query p50/p95/p99 was 17.01/33.92/43.99 ms and
114.00/121.76/131.57 ms respectively. The 15-row scoped GET and POST
each read 233,488 bytes in ten reads. Process peak RSS was 170.64 and
166.87 MiB. This cannot certify a 128 MiB isolate budget.

## Long street recovery (2026-12-30 UTC)

From c89c2bb, save the old national build and client before switching to
the new revision. Both builds must use the same address and municipality
Parquet files. Only aggregate metrics leave the local cache.

```sh
mkdir -p .cache/prevshort
cp -a public/sdb .cache/prevshort/
cp src/{index,sdb.generated}.ts .cache/prevshort/
sed -i 's|../../../worker|../../../../worker|g' .cache/prevshort/index.ts
# Switch to the revision with the l/ keys.
bash scripts/index.sh
python bench/short_controls.py
node_modules/.bin/tsx bench/short_delta.ts short-dev short-test geofa-test-paired
DK_TOP5=1 node_modules/.bin/tsx bench/external.ts geofa-test-paired
node_modules/.bin/tsx bench/bare.ts geofa-test-paired
```

Regression on the existing GeoFA controls. Select rows without a direct
postal key and test each with and without postcode. Compare actual results
from both SDB builds. Fail if an old answer changes. No GeoFA data enters
either index. Each subset contains all previously unanswered inputs
as checked against the earlier full-panel counts.

|Subset|Rows|Old answers|New answers|Added within 100 m|Added over 1 km|
|---|---:|---:|---:|---:|---:|
|Dev postal|737|131|434|301|0|
|Dev bare|737|127|376|247|0|
|Test postal|748|124|432|308|0|
|Test bare|748|137|391|254|0|

The 94,638-row regression totals below are reconstructed by adding
the measured changes to the earlier run. No new end-to-end latency
or percentile is inferred for the full panel.

|Input|Answers|Within 100 m|Over 1 km|
|---|---:|---:|---:|
|Postal|94322|94307|1|
|Bare|94281|66269|28001|

On the complete 386-site paired control the new fallback added one
100 m hit in each mode. DK answered all 386, matching Addok, GSearch
SQL and Photon. With postcode all were within 100 m. Bare hits were
234 versus 205, 235 and 226 respectively. DK still had 152 distant
errors against 151 for GSearch SQL. At equal top-five depth with the
shared postal constraint DK had 273 hits versus 279 for GSearch SQL.
With all eligible DK candidates the count was 344. The other engines
have no corresponding full-depth comparison. Literal street scoring
continues to penalize expansions, so strict bare top one stayed at 233.

Index size rose from 150,248,297 to 150,721,136 bytes. Preparing entries
took 32.035 s and building the index took 115.101 s.

At db7fa8d, repeat the previous six workerd flags with SHORT_TEST=1.
All 46 probes passed at each delay. With 0/100 ms simulated delay the
30 warm probes gave p50 22.67/119.42 ms, p95 96.88/179.06 ms and p99
112.02/197.35 ms. Mean process CPU was 14.33/12.67 ms. Mean reads were
one and 20,785.5 bytes. Peak process RSS was 177.71/177.41 MiB.
These measurements cannot certify isolate memory or production latency.
The two 25-row long-name probes read 1,475,859 bytes in 54 reads bare
and 1,039,419 bytes in 38 reads postal. Skipping impossible contractions
reduced the earlier bare fallback stress probe from 56 to 51 reads and
1,274,122 to 998,333 bytes. No output change was observed on the panels.

## Incomplete lists known to share a postcode

The experiment compares the same postcode scope before and after 24aef0a.
It does not change single queries or infer that arbitrary lists are local.
Use the same long-name SDB as 9fe007c, GeoFA controls and batches as above.

```sh
python bench/postal_gaps.py
python bench/short_controls.py
git show 9fe007c:countries/dk/src/index.ts > .cache/before-gaps.ts
cp src/sdb.generated.ts .cache/sdb.generated.ts
node_modules/.bin/tsx bench/gaps.ts dev test
node_modules/.bin/tsx bench/postal_stress.ts
GAP_TEST=1 node_modules/.bin/tsx bench/postal_stress.ts
```

On development data, 458 batches containing 11,103 rows had one or more
empty exact keys but no contradicting nonempty keys. Of these, 445 had
two different street names independently supporting one postcode. This
motivated retaining unanimous evidence only on rows with matches.

For both splits, group by equality of the withheld postcode in source
order and send up to 25 bare strings. The new Worker processes every
row. The old Worker runs on batches containing a missing postal key
and all batches with partial inference. Reuse identical predictions
outside these cases because the new branch only affects partially
inferred batches. Fail on changes to rows without inference.
Labels and building geometry never enter the SDB. These controls
share DAR address information and have been used for development.

The two runs took 330.02 s together. The prior implementation was
replayed on 12,112 development rows and 12,330 test rows. Counts are
out of all inputs, with distances summarized on answers.

|Split and mode|Inputs|Answers|Municipality|Within 100 m|Over 1 km|Median / p95 m|
|---|---:|---:|---:|---:|---:|---:|
|Dev previous|94833|94472|92158|92122|2339|3 / 16|
|Dev partial|94833|94472|94276|94259|201|3 / 11|
|Test previous|94638|94281|91911|91874|2393|3 / 15|
|Test partial|94638|94281|94009|93993|274|3 / 10|

Test results moved from over 1 km to within 100 m on 2,119 rows.
No row changed in the opposite direction or became unanswered.
Of 92,630 test rows with inferred postcodes, two disagreed with the
label, both already present under the earlier policy. Strict top 1/3/5
counts rose from 91,518/92,768/93,100 to 93,637/93,748/93,777.
House-level answers stayed at 94,264.

|Test type|Inputs|Previous over 1 km|Partial over 1 km|
|---|---:|---:|---:|
|Detached|61395|1619|142|
|Terraced|12647|389|60|
|Multifamily|17586|354|66|
|Farmhouse|3010|31|6|

The mixed-list stress test intentionally violates the postcode constraint.
With GAP_TEST=1 append one nonexistent synthetic street after every
mixed batch of 2, 5 or 24 real inputs. No row in those batches inferred
a postcode. Without that extra row, 22 rows of 384 in pairs received
an inference and 14 had a wrong code, as before. This is not a test
of all possible mixed lists. Check the constraint before using the flag.

With GAP_TEST=1 and all seven preceding workerd probe flags, GET and POST
both preserved an unknown row while inferring a code on the other 15.
Both requests read 302,232 bytes in 13 reads. All 48 probes passed at
each delay. With zero and 100 ms simulated delay the warm single-query
p50/p95/p99 values were 19.31/39.32/44.45 and 117.66/144.35/183.44 ms.
Mean process CPU was 13.00 and 10.33 ms. Process RSS peaked at 179.62
and 182.45 MiB. This does not establish a 128 MiB isolate footprint.
The 150,721,136-byte SDB was unchanged.

A separate literal-key diagnostic, `python bench/postal_residuals.py`,
reconstructs first-choice ranking for 93,949 test rows with exact keys in
DuckDB. Of 260 distant results there, 167 belonged to batches with a
conflicting postcode (57 of the 167 lacked the labelled code themselves),
78 to ambiguous or singleton batches, 12 to groups with insufficient
street evidence and 3 to inferred groups. This approximation uses raw
street equality and is not a row-by-row attribution of all 274 Worker
errors. Resolving the conflicts requires better historical or alternate
name and number evidence. Do not remove contradictory rows by majority vote.

### Replication of the unscoped GSearch comparison

Use the local read-only SQL setup above, not a hosted endpoint.

```sh
python bench/gsearch_query.py geofa-dev-paired
GSEARCH=1 node_modules/.bin/tsx bench/external.ts geofa-dev-paired
DK_TOP5=1 node_modules/.bin/tsx bench/external.ts geofa-dev-paired
node_modules/.bin/tsx bench/ordering.ts geofa-dev-paired geofa-test-paired
```

The additional development panel contains 387 sites. GSearch SQL
processed 774 requests in 124.57 s with no query errors. Both engines
answered all queries at house level. The postal input gave DK 387 hits
within 100 m and zero beyond 1 km against 385 and one for SQL.
With bare inputs DK had 242 within 100 m, 145 beyond 1 km and 243
correct municipalities. SQL had 236, 151 and 236. The median was 5 m
for both on bare inputs. These figures use no shared postcode constraint.

|Bare sites|Both within 100 m|Only DK|Only SQL|Neither|
|---|---:|---:|---:|---:|
|Dev 387|221|21|15|130|
|Test 386|218|16|17|135|

Of SQL-only hits, 14/15 on development and 17/17 on test were within
100 m at DK ranks 2–5. Conversely, SQL had a nearby result at ranks 2–5
for 19/21 and 13/16 DK-only hits. This is a distance diagnostic, not
strict address identity. The lead changes sign across samples. Neither
sample supports a national superiority claim.

## Single-address housing evidence (2026-12-30 UTC)

The postal code, town, municipality and coordinates are withheld.
The optional type is a separate piece of caller knowledge, simulated
from the source building-use category. Map detached, terraced (including
row houses) and farmhouses to single_family and apartment buildings
to multi_family. The broad mapping can be wrong for subdivided houses.
No peer addresses contribute evidence. Grouping by type only allows
the same option to be sent in each request. The results are regressions
on existing controls, not independent national accuracy estimates.

```sh
python bench/housing_prior.py
python bench/housing_select.py
node_modules/.bin/tsx bench/housing.ts housing-save-dev-bare housing-geofa-dev housing-save-bare housing-geofa-test
node_modules/.bin/tsx bench/housing_paired.ts
MODE=housing-full node_modules/.bin/tsx bench/run.ts geofa-test
MODE=housing-base node_modules/.bin/tsx bench/run.ts geofa-test
```

The prior experiment on exact development keys found that always
preferring the absence of unit labels among otherwise equal registration
counts gained 27 detached hits but lost 12 apartment hits and one on
the separate address-list panel. Keep the original default.

The transition audit selects keys with candidates both with and without
supported unit labels. This makes the subset especially difficult.
For each query run without a hint, with its supplied category and with
the category inverted. Assert that eligibility and ambiguity are unchanged
for the supplied type. These counts use a 100 m radius.

|Panel|Selected|No hint|Supplied|Inverted|Over 1 km to hit|Hit to over 1 km|
|---|---:|---:|---:|---:|---:|---:|
|GeoFA dev|21720|4678|7653|608|3192|217|
|GeoFA test|22049|4782|7817|547|3204|169|
|Aarhus SAVE dev|176|54|77|5|23|0|
|Aarhus SAVE test|186|43|67|5|25|1|

One additional result in each GeoFA split moved from over 1 km to
the intermediate band. On the selected GeoFA test rows the net gain
was 2,223 detached hits, 747 terraced hits, 51 farmhouse hits and
14 apartment hits. Reversing the hint caused large losses.

### Paired comparison with the local GSearch SQL

Use the same stored SQL responses as the earlier paired comparison.
For equal depth, match each engine's first five candidates to DAR by
street, house number, postcode and coordinates within 0.000001 degrees
per axis. Stably move preferred candidates first. All lists could be
linked without ambiguous joins. This adjustment is external to GSearch.
The native DK column applies the hint before limiting results.
All engines answered every input.

|Bare panel|DK no hint|SQL no hint|DK adjusted five|SQL adjusted five|DK native|
|---|---:|---:|---:|---:|---:|
|Dev within 100 m / 387|242|236|257|252|261|
|Dev over 1 km / 387|145|151|130|135|126|
|Test within 100 m / 386|234|235|255|248|256|
|Test over 1 km / 386|152|151|131|138|130|

The same top-five adjustment favored DK on both panels. Without the
additional input the test panel still favored SQL by one hit. Neither
small panel establishes an overall lead.

### Sensitivity to incorrect type information

Among the 75 municipalities with selected test keys, the number of
100 m hits increased in 69 and stayed the same in six. Individual
regressions still occurred. The benefits and risks are asymmetric.

|Selected test type|Inputs|No hint|Supplied|Inverted|
|---|---:|---:|---:|---:|
|Detached|11551|272|2495|248|
|Terraced|2772|96|843|83|
|Farmhouse|225|3|54|2|
|Apartment|7501|4411|4425|214|

Incorrectly treating apartment blocks as single-family properties
lost 4,197 hits relative to the default on this subset. Where the
type is uncertain, omit the hint. Never label a row single_family
solely because a door number was omitted.

### All GeoFA test rows

The two full Worker-function passes at 640e383 covered 94,638 bare
inputs over the national index, sampled from the available GeoFA
municipalities. No common-district scope was used.

|Mode|Answers|Municipality|House|Within 100 m|Over 1 km|Top 1/3/5|Median / p95 m|
|---|---:|---:|---:|---:|---:|---:|---:|
|Default|94281|66725|94264|66269|28001|65913/78455/82450|4 / 208611|
|Known housing|94281|69708|94264|69304|24965|68948/80406/84075|4 / 204622|

Within 100 m rose from 70.024% to 73.231% of all inputs, or from
70.289% to 73.508% of answers. Both runs made 94,435 reads totalling
2,006,007,695 bytes in local batches of up to 25. The default run took
216.463 seconds and the hinted run took 198.798 seconds in Node.
The single passes do not establish a latency improvement. The national
index remained 150,721,136 bytes. The many distant errors still warrant
requesting postal information when possible.

With HOUSING_TEST=1 and all eight earlier flags, 51 local workerd probes
passed at each delay. At 0/100 ms simulated read delay the ordinary warm
p50/p95/p99 timings were 26.13/36.79/39.72 and 122.85/140.68/163.62 ms.
Mean process CPU was 12.00/13.67 ms. The extra hinted single probe read
20,710 bytes once. Each hinted batch of 25 read 516,164 bytes in 24
reads. Peak process RSS was 176.71/212.04 MiB and cannot certify the
128 MiB isolate target.

## Retained street separators in bare inputs

Compare the national index with the previous Worker at b2e570e using
the same SDB files. No housing type, postal code, town, municipality,
unit or shared-list scope is supplied. Run from countries/dk with the
existing controls and locally generated SDB client.

```sh
git show b2e570e:countries/dk/src/index.ts > .cache/before-spelling.ts
cp src/sdb.generated.ts .cache/
python bench/spelling.py
node_modules/.bin/tsx bench/spelling.ts spelling-{dk2-train,lists-dev,save-dev-bare,geofa-dev,dk2-test,lists-test,save-bare,geofa-test}
node_modules/.bin/tsx bench/spelling_census.ts
MODE=housing-base node_modules/.bin/tsx bench/run.ts geofa-test
DK_TOP5=1 node_modules/.bin/tsx bench/external.ts geofa-dev-paired geofa-test-paired
node_modules/.bin/tsx bench/ordering.ts geofa-dev-paired geofa-test-paired
```

The selector finds 8,413 national street-number keys containing
multiple names with the same letters and digits. On the selected
1,613 GeoFA development rows, blindly preferring exact punctuation
gained 336 hits on source spelling but lost 95 and gained only 73
after all separators were removed. Retaining only positive character
evidence without requiring a registered spelling still lost two hits
on source names. The final rule requires both conditions.

The table counts transitions between over 1 km and within 100 m
for selected rows. The second variant strips punctuation while
keeping spaces. Removing both punctuation and spaces produced no
band changes in any of these panels.

|Panel|Selected|Source gains|Source losses|Stripped gains|Stripped losses|
|---|---:|---:|---:|---:|---:|
|GeoFA development|1613|197|0|94|0|
|GeoFA test|1619|187|1|84|1|
|Aarhus SAVE development|36|3|0|1|0|
|Aarhus SAVE test|40|1|0|1|0|
|DAR dk2 train|83|6|0|4|0|
|DAR dk2 test|77|7|0|6|0|
|DAR lists development|35|7|0|6|0|
|DAR lists test|40|5|0|5|0|

These are regression and matching controls. They share address sources
with the index. A choice made using the official spelling of a known
address does not measure how often customers preserve that spelling.

The full default run at 6fc476f used the same street and number
strings as the preceding unhinted housing baseline. The harness mode
name specifies batching order only. No type or location hint reaches
the Worker. Counts below use all 94,638 GeoFA test inputs.

|Version|Answers|Municipality|House|Within 100 m|Over 1 km|Top 1/3/5|Median / p95 m|
|---|---:|---:|---:|---:|---:|---:|---:|
|b2e570e|94281|66725|94264|66269|28001|65913/78455/82450|4 / 208611|
|6fc476f|94281|66904|94264|66455|27815|66100/78538/82499|4 / 208173|

The net gain of 186 hits included 152 detached, three farmhouse,
ten apartment and 21 terraced rows. Within 100 m rose from 70.024%
to 70.220% of inputs. Reprocessing took 189.41 seconds locally.
Both runs read 2,006,007,695 bytes in 94,435 range/file accesses.
The national SDB was unchanged at 150,721,136 bytes.

The previous paired controls stayed at 242/387 and 234/386 within
100 m, versus 236/387 and 235/386 for GSearch SQL respectively.

### Local GSearch comparison on spelling collisions

Use the archived GSearch SQL and the same local database as above.
The selector writes the same 1,619 unqualified test inputs for both
engines. These difficult cases were selected using the DK index.

```sh
python bench/gsearch_query.py competing
GSEARCH=1 node_modules/.bin/tsx bench/external.ts competing
DK_TOP5=1 node_modules/.bin/tsx bench/external.ts competing
node_modules/.bin/tsx bench/ordering.ts competing
```

GSearch completed in 292.24 seconds without query errors. All 1,619
queries returned house-level results on both engines.

|Engine|Municipality|Within 100 m|Over 1 km|Strict top 1/3/5|Median / p95 m|
|---|---:|---:|---:|---:|---:|
|DK|753|744|875|744/1228/1371|34215 / 219370|
|GSearch SQL|734|724|893|723/1195/1339|26700 / 221981|

DK gained 20 hits overall but its median was 7,515 m worse.
The net gain came from apartment buildings (217 versus 170).
GSearch led on detached houses (456 versus 446), terraced houses
(84 versus 71) and farmhouses (14 versus 10). More than half of this
selected subset still exceeded 1 km on either engine.

Both engines were within 100 m for 511 inputs and neither for 662.
Of the 213 SQL-only hits, 207 had a nearby DK result at ranks 2–5.
Of the 233 DK-only hits, 194 had a nearby SQL result at ranks 2–5.
These are distance checks, not exact identities. In particular,
absent from the top five does not mean absent from the index.

### National spelling mechanism check

Read all 8,413 selected keys from SDB. Group identical queries per key,
run both rankers on the complete candidate set and score each of the
38,541 indexed entrances once per variant against its own coordinates.
No parse failures or key mismatches were skipped. This is a self-match
control, not an independent position test or an estimate of user demand.

|Input|Distinct queries|Previous within 100 m|New within 100 m|Lost hits|
|---|---:|---:|---:|---:|
|Registered spelling|18304|9199|14106|0|
|Remove punctuation|16950|9199|12433|0|
|Remove punctuation and spaces|16074|9199|9199|0|

With SPELLING_TEST=1 and all nine previous workerd flags, 53 probes
passed at each delay. Warm p50/p95/p99 over 30 requests was
12.87/19.55/20.72 ms without delay and 114.15/129.86/153.99 ms
with 100 ms per read. Mean process CPU was 7.33 and 8.33 ms.
The 25-row spelling probe used 20 reads and 431,310 bytes in both
runs. Peak process RSS was 190.41 and 198.58 MiB, which cannot certify
the isolate memory limit. No production measurements were made.
