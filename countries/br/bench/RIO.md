# Rio de Janeiro building reference

This local evaluation uses the municipal mapping program of Instituto Pereira
Passos, Prefeitura da Cidade do Rio de Janeiro. It is independent of the
Brazil index built from GeoNames postal records and Porto Alegre road ranges. The new search layer uses Ipea aggregates of the IBGE 2022 census. Neither the 2013 municipal footprints nor their street lookup is an input to the search build.
**Reserve both Rio sources for evaluation.** Reassess overlap before using
this panel with any other index. Do not publish residential rows.

## Evidence and attribution

* [Edificações (2013)](https://www.arcgis.com/home/item.html?id=124f1607b57d4292af5c0dfc2ff8572c)
  describes footprints reconstructed from 2013 imagery at 1:2,000 scale.
  CLNP combines the municipal street code CL and door number NP. The
  underlying [map service](https://www.arcgis.com/home/item.html?id=f933454165ac41c3be41d54ecd41d7a7)
  also identifies CC BY 4.0. Use original polygon vertices only.
* [Logradouros](https://www.arcgis.com/home/item.html?id=899168c8feab4230a9f795ed07cdde7b)
  defines CL and the full street name. Fetch distinct pairs only, without
  street geometry. This later directory can include renamed streets.
* Both municipal items state [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  Attribute IPP/PCRJ. Changes include sampling, joining by street code,
  filtering, computing centroids and converting coordinates. The service
  hosts public municipal features. No online geocoder supplies the labels.

## Method

The provider count was 2,295,829 features. Select 2,000 consecutive FIDs
around the midpoint of each of 200 equal-width FID intervals. This is a
systematic sample of the file. It is neither population weighted nor spatially
random. Adjacent IDs may be spatially correlated. The first 40 windows were
used to estimate eligible volume before expanding the sample and splitting.

Keep base buildings (cod_unico equals cod_projec) in A101 and A102. These
mean building and building in a favela in the source nomenclature. Neither
establishes dwelling type, occupancy or tenure. Require exactly 11 digits
and interpret the first six as CL, the published CL field width, and the
remaining five as NP. Reject zero codes and numbers. Require one distinct
nonempty street name, a positive lot ID and no duplicate folded street and
number among the sampled named base buildings. This cannot rule out
duplicates elsewhere in the city. CEP is absent.

Compute the area centroid locally in SIRGAS 2000 / UTM 23S (EPSG:31983).
Reject multipart polygons, holes, invalid shapes and centroids outside the
polygon. Require every vertex within 50 m of the centroid so that a point
within the building cannot miss that threshold due to building extent alone.
Transform to WGS84, retaining seven decimals for deterministic serialization.
The label denotes a building center, not a surveyed entrance. Coordinate
precision, name changes and changes since 2013 limit interpretation.

Generate one input per retained feature using full street, number, city and
UF. Group linked sites, buildings, lots and canonical addresses with
reference.py before applying its br1 seed. Keep the check partition sealed.
The source FID in record links each example to its original feature.

## Reproduction

From countries/br with Python 3.12, install the extra dependencies in an
isolated environment. Run sequentially. Keep .cache/rio outside Git.

~~~sh
python -m pip install -r bench/requirements-rio.txt
python bench/rio_test.py
python bench/reference_test.py
python bench/rio_fetch.py
python bench/rio.py
~~~

A receipt records the URL, fetch time, count and SHA256 of each page. A
rerun reuses verified pages. HTTP 403/429 stops the run and leaves a stop
marker. The reviewed hashes and selection counts in rio.lock.json must
match before the split is written. If a live layer changes, use the saved
snapshot or review the new data as a separate release. Avoid comparing
cohorts across versions. The public repository contains neither addresses
nor polygons. To score development inputs with the local index run
../../worker/node_modules/.bin/tsx bench/evaluate.ts rio/dev.

## Local parser controls

These comparisons use only the dev partition and score street and house
number extraction, separately from geographic distance. The expected fields
are derived from the municipal labels before parsing. Case, punctuation and
diacritics are folded for exact comparison. Parsing errors count as misses.

~~~sh
git clone https://github.com/pelias/parser .cache/parser
git -C .cache/parser checkout 1cd1a23e631b6692fe45f8058362ff98ec670e44
npm --prefix .cache/parser install --omit=dev --ignore-scripts --no-save lodash@4.17.23
node bench/pelias.cjs .cache/parser
python -m pip install enderecobr==0.8.0
gh release download modelo-crf-v0.3.0 -R ipea/enderecobr_rs -p tagger.crf -D .cache
python bench/crf.py .cache/tagger.crf
~~~

Pelias uses its top solution. The enderecobr control verifies the model digest
and calls como_endereco without post-normalization. Model training overlap
with public address text cannot be ruled out. No external predictions or
model resources are included in the reference or the Worker.

## Snapshot and splits

Collected 2026-12-30. The reviewed source pages contain 400,000 footprint
features and 44,353 distinct street-code/name pairs. Selection counts are
sequential. Ambiguity checks include other named base buildings with a
valid number even if they fail a later geometric or lot check.

|Disposition|Features|
|---|---:|
|Outside selected base classes or projection rule|134,764|
|Missing, zero or malformed street/number key|163,036|
|Missing or conflicting directory entry|3,030|
|Unavailable street name|31|
|Missing or unusable lot identifier|3,399|
|Geometry rejected|2,709|
|Nonunique normalized street and number in sample|53,738|
|Retained|39,293|

Of the retained buildings, 37,426 are A101 and 1,867 A102. These source
categories do not distinguish residential from commercial use. Requiring
an unambiguous address will underrepresent multi-building lots. Dropping
malformed keys can also bias coverage against informal settlements.

|Partition|Rows|SHA256 of JSONL|
|---|---:|---|
|Development|31,400|6c17d7bea31b7a994166c89b1402a75c0f6c3719ecf0bd2d2c6a244ab47867c5|
|Check|7,893|0bbd9be22c236e52681510df6bff8777aaebd6aa091cad7e53e45c8b63383457|

The split checks for overlap of site, building, lot, canonical address and
formatted address identifiers. Use the holdout only after freezing the search implementation and data.

## Development results, 2026-12-30

Counts of exact field matches across 31,400 inputs. A missing parse counts
as a miss. No parser exceptions were recorded.

|Parser|Street|House number|Both|
|---|---:|---:|---:|
|enderecobr 0.8.0, CRF v0.3.0|30,619|31,242|30,609|
|Pelias parser 1cd1a23|23,686|23,694|23,591|

These inputs all have the same city and UF suffix, and do not contain
postal codes or apartment details. The comparison measures segmentation
on a single address template. It does not compare geocoding accuracy.

The Brazil Worker at 19ebd7f returned no candidates for any of the 31,400
development inputs. Its only numbered street layer covered Porto Alegre.
Distance percentiles are undefined. Do not turn the Rio reference into a
search index to close this gap.

## Second panel

After building the first two splits run `python bench/rio.py --extra`.
The original benchmark and the new one use the same sources and rights.
The additional fetch uses 50 disjoint 2,000-feature windows centered at
(4i + 2) / 200 of the FID span, i from 0 to 49. The collector validates
each interval and verifies disjointness from the 200 original windows.
It hashes the previous splits, reconstructs their site, parcel and building
identifiers from the original features, and excludes overlap on any of
these identifiers, record, folded street and number, or formatted address.

Of 100,000 features, 32,589 failed the base-building test, 38,834 had
invalid numbers, 1,022 had missing or conflicting street names, 682 lacked
lot IDs, 751 failed geometry checks, 14,398 had repeated address keys and
230 overlapped the first panels. The remaining 11,494 buildings comprise
10,965 A101 and 529 A102. All were reserved for evaluation. extra.lock.json
pins inputs and the resulting local panel. As with the first sample,
location correlations and old imagery limit generalization. The new sample
tests new addresses within the same city and mapping program.

## Small low-rise buildings in residential areas

Reserve [Uso do Solo 2013](https://www.arcgis.com/home/item.html?id=7adb4346c6914b56811e1f58e51fee30)
from IPP/PCRJ (CC BY 4.0) for evaluation as well. Select the 1,151
polygons classified as Áreas residenciais. Repair invalid polygons for
containment tests. This is predominant land use. Streets, commercial
premises and multi-family housing can be present.

Use 50 additional disjoint windows of 2,000 buildings centered at
(4i + 1) / 200 of the FID span. Apply the original quality screens and
require the centroid inside a residential polygon. Use a footprint of
30–200 square metres and ALTURA of 2–8 to focus on small low structures
and exclude many sheds and towers. Require just one observed base building
on the lot, counting before filtering on address, area or height.
Unobserved buildings may share the lot. These are sampling choices,
not evidence of occupancy, detached housing or a single household.

Exclude matches against all three prior samples on the same fields
as the second panel. Of 9,593 eligible features with unique addresses,
3,195 failed the screen and 162 more overlapped. Reserve all remaining
6,236 for evaluation only (6,229 A101 and seven A102). Do not tune against
these results. No CEP or district is supplied. The point is the building
centroid, not an entrance. Run after preparing the earlier panels.

```sh
python bench/rio.py --lowrise
export RIO_SPLIT=lowrise
../../worker/node_modules/.bin/tsx bench/audit.ts
python bench/ipea.py
../../worker/node_modules/.bin/tsx bench/audit.ts ipea
unset RIO_SPLIT
```

The inventory in lowrise.lock.json pins every new source page and the panel.
Only aggregate results and hashes are tracked.

After both predictions are available, run
`RIO_SPLIT=lowrise ../../worker/node_modules/.bin/tsx bench/audit.ts paired`.
This recomputes local predictions with the frozen method and aligns the
offline comparator by input index. Report both common subsets separately
from unconditional rates. The subsets depend on the algorithms.
For development-only miss categories run both dev audits, then
`node bench/misses.mjs`.

## Fourth panel

After preparing all the panels above, run `python bench/rio.py --refresh`.
The 50 windows are centered at (4i + 3) / 200 of the FID span and each
contains 2,000 features. They do not intersect earlier sampling windows.
Use the original building screens without the residential land use filter.
Reconstruct identifiers for dev, check, extra and lowrise. Reject overlap on
record, building, site, lot, canonical street and number, or address.
The 100,000 features yielded 10,225 eligible records before the overlap
audit and 9,917 after it. All are reserved for evaluation. See
refresh.lock.json for individual source hashes, attrition and panel digest.
There are 9,061 A101 and 856 A102 features. These are buildings with
addresses, with no restriction on housing type or occupancy.

Use the comparator setup described above. Run the following from this directory.

```sh
export RIO_SPLIT=refresh
../../worker/node_modules/.bin/tsx bench/audit.ts
python bench/ipea.py
../../worker/node_modules/.bin/tsx bench/audit.ts ipea
../../worker/node_modules/.bin/tsx bench/audit.ts paired
unset RIO_SPLIT
```

To reproduce the transition table, preserve the complete public directory
from b97b4eb before rebuilding. Put that tree at
`.cache/evidence-base/countries/br/public` and extract the previous source
from the repository root with
`git archive b97b4eb countries/br | tar -xf - -C countries/br/.cache/evidence-base`.
Link `.cache/evidence-base/worker` to the repository's worker directory
and link the nested countries/br/node_modules to the current BR node_modules.
Then run `RIO_SPLIT=refresh ../../worker/node_modules/.bin/tsx bench/changes.ts`.
The two searches read separate indexes and emit only aggregate transitions.
Do not use this panel to tune the method.

## District evidence from municipal street codes

Reserve the district column of the same IPP/PCRJ
[street service](https://www.arcgis.com/home/item.html?id=899168c8feab4230a9f795ed07cdde7b)
for evaluation only (CC BY 4.0). Use distinct CL and bairro pairs, with
no geometry. Require a single nonempty district across all segments for
each code, rejecting mixed null and known values. This label is reconstructed
from the building's municipal street identifier. No reference coordinates,
postal hints or census localities enter the input. Street boundaries and
names can change. This favors streets contained in a single district.
Results are conditional on this field being supplied accurately.

Run after building all earlier panels. The 49 new 2,000-feature windows
are centered at 4i / 200 of the FID span, i from 1 through 49. Exclude
overlaps with all five previous splits by the same identifiers as before.
Of 98,000 features, 9,079 passed the initial screens. Remove 357 prior
overlaps and 1,131 without an unambiguous district. Reserve all remaining
7,591 for evaluation (7,549 A101 and 42 A102). See bairro.lock.json.
The development subset is drawn separately from the original dev split.

```sh
python bench/bairros.py
python bench/rio.py --bairro
export RIO_SPLIT=bairro
python bench/ipea.py
for layout in plain district; do
  export RIO_LAYOUT=$layout
  ../../worker/node_modules/.bin/tsx bench/audit.ts
  ../../worker/node_modules/.bin/tsx bench/audit.ts ipea
  ../../worker/node_modules/.bin/tsx bench/audit.ts paired
done
RIO_LAYOUT=unit ../../worker/node_modules/.bin/tsx bench/audit.ts
../../worker/node_modules/.bin/tsx bench/changes.ts
unset RIO_LAYOUT RIO_SPLIT
```

Use RIO_SPLIT=bairro-dev for development only. The unit variant inserts
the same synthetic apartment token before each district. It tests parsing,
not apartment location. The changes table compares plain to district
using the same current Worker. For a parser baseline use b96c5b09 with
the current benchmark scripts, the same panel and the same indexes.

## Offset sample for street-level fallback

Build all previous splits first, then run `python bench/rio.py --offset`.
Use 50 further non-overlapping windows of 2,000 features centered at
(16i + 1) / 800 of the FID span. Apply the district protocol above,
excluding identifiers from all six earlier splits. From 100,000 features,
11,829 passed the initial screens. Exclude 765 overlaps and 1,599 without
one district. Reserve the remaining 9,465 for evaluation. The lock file
records every page and the reference digest. The sample contains 9,223
A101 and 242 A102 buildings in one municipality.

```sh
export RIO_SPLIT=offset RIO_LAYOUT=district
python bench/ipea.py
../../worker/node_modules/.bin/tsx bench/audit.ts
../../worker/node_modules/.bin/tsx bench/audit.ts ipea
../../worker/node_modules/.bin/tsx bench/audit.ts paired
RIO_LAYOUT=sn ../../worker/node_modules/.bin/tsx bench/audit.ts
unset RIO_SPLIT RIO_LAYOUT
```

The sn variant replaces the number by S/N. This is a masking experiment,
not a survey of buildings genuinely lacking numbers. For the transitions
use the earlier archive instructions with ddaa87a and
.cache/compact-base in place of b97b4eb and .cache/evidence-base.
The original indexes are unchanged and the additional prefix is ignored
by that checkout. Run `RIO_SPLIT=offset ../../worker/node_modules/.bin/tsx bench/changes.ts`.

## Bridge sample for numbered variants

After the offset sample, run `python bench/rio.py --bridge`. The fifty
2,000-feature windows use (16i + 3) / 800 of the FID span. Check window
disjointness, then remove overlaps against all seven previous splits by
record, building, site, parcel and address. Of 100,000 features, 12,531
passed the initial screens. Exclude 808 overlaps and 1,529 without a
unique district. The lock pins 9,958 A101 and 236 A102 references.

Repeat the offset commands with RIO_SPLIT=bridge and RIO_LAYOUT=district,
omitting the masking experiment. For `tsx bench/changes.ts` use the archive
procedure above with 498ee60 and .cache/variant-base, preserving its
original compact street SDB. Run `tsx bench/conflicts.ts` separately for
a development-only breakdown. The district development audit below writes
a local timing workload of successful variants, with no reference points.

```sh
RIO_SPLIT=bairro-dev RIO_LAYOUT=district ../../worker/node_modules/.bin/tsx bench/audit.ts
node bench/runtime.mjs variant 0 72
node bench/runtime.mjs variant-batch 0 12
node bench/runtime.mjs variant 100 10
```

## Independent sample for postal ranking

Build all earlier samples, then run `python bench/rio.py --lane`. Use
50 windows of 2,000 records centered at (16i + 5) / 800 of the FID span.
Of the 10,721 initially eligible records, exclude 568 overlaps with the
previous eight splits and 1,743 records without a unique district.
The lock pins 8,242 A101 and 168 A102 buildings. Use the bridge commands
with RIO_SPLIT=lane, RIO_LAYOUT=district, parent d792a2f and
.cache/rank-base. The two search methods share identical SDB files.
For development transitions use `RIO_SPLIT=bairro-dev
../../worker/node_modules/.bin/tsx bench/changes.ts`. That comparison also
checks the selected row with codes hidden and the result limit set to one
for responses carrying locality evidence.

## Independent sample for distant intervals

Run `python bench/rio.py --cross` after the lane sample. The 50 windows
use (16i + 7) / 800 of the FID span. The loader checks the complete set of
599 windows for overlap before retrieving the new building pages.
Of 100,000 features, 10,340 passed the initial screens. Exclude 698
overlaps with the nine previous splits and 1,624 without a unique
district. The lock pins 7,779 A101 and 239 A102 records.

Run the lane commands with RIO_SPLIT=cross, RIO_LAYOUT=district,
parent 0cedf17 and .cache/cross-base. Development transitions now
use this same parent. To replay earlier comparisons check out the
respective benchmark revision. The local development audit writes
only development inputs with a promoted interval to the timing file.

```sh
RIO_SPLIT=bairro-dev RIO_LAYOUT=district ../../worker/node_modules/.bin/tsx bench/audit.ts
node bench/runtime.mjs interval 0 33
node bench/runtime.mjs interval-batch 0 12
node bench/runtime.mjs interval 100 10
```
