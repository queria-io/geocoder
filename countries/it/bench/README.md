# Evaluation protocol

After data preparation, run python scripts/sources.py --reference and python bench/panel.py. Never upload the cache. The reference is a contiguous WFS sample (first 50 pages, 1,000 features per page). Hold out all BDTRE data from the index. Select orthophoto access observations only. Require a unique explicit civic within the normalized street and municipality, and agreement between the source locality and the current municipality containing the observation. The polygon filters records and supplies an administrative label. It does not supply the target point. This conditions the sample on correct and explicit locality names. Map scale is not ground accuracy. Housing type is unknown.

Assign entire municipalities with SHA256 of it-42/ followed by the six-digit code, modulo 5, zero to check. Keep check closed until the method is fixed. No CAP in this panel. Municipal and matching inputs are self-retrieval controls. Practical variants come from the latter. Omission uses the same matching file against an index built with no civic points in any imported region.

For an offline municipality control install Addok 1.3.2, DuckDB 2.0.1 and Redis (redislite 6.2.912183 provides redis-server, use setuptools below 81) in a separate environment. Run python bench/offline.py dev. The input is the same city directory, with province context, equal importance and stock processing. No Italian street import or phonetic plug-in. This tests one fallback stage.

Run python bench/score.py .cache/addok-dev.json. Each pair gives percent of all inputs and percent of answers. Error percentiles use nearest rank on answers in metres. Top-k success requires correct municipality and distance within 100 m. All statistics use the first candidate except top-k.

Use node_modules/.bin/tsx bench/run.ts dev matching practical municipal after building. Run python bench/score.py on each corresponding .cache/it-NAME.json. Use bench/omit.sh for the omission control. It writes an isolated SDB only from city and locality rows and omits every imported civic region together, including derived streets, CAP keys and spatial buckets. Compare the identical sampled labels against matching. Run python bench/residential.py to restrict the CTN matching panel to records explicitly marked Residenziale. The residential label conveys neither household type nor independent position verification.

Only after freezing, run the same two readers on check and call the same scorer. For updating changing reference files retain the last verified lock and inputs, regenerate splits in a fresh directory and retire the previous check panel.

Run python bench/sardinia.py after preparing the pinned sources, then node_modules/.bin/tsx bench/run.ts sardinia and python bench/score.py .cache/it-sardinia.json. This compares seat and named locality lookups with the same census coordinates used for indexing. It does not measure positional accuracy against independent observations.

For the separate Verona control, use python bench/verona.py, node_modules/.bin/tsx bench/run.ts verona and python bench/score.py .cache/it-verona.json. The historical matching and practical panels exclude this new provider to keep the comparison population fixed. To compare builds, preserve the older output off-index and run python bench/compare.py OLD NEW on identically ordered inputs.

### Independent extension

From the same pinned boundary vintage, verify both python scripts/sources.py --reference and python scripts/sources.py --extension. Run python bench/panel.py --extension. The second lock covers offsets 50,000 through 107,000. Reject duplicate orthophoto UUIDs across both sets. Ignore previously observed normalized street and civic combinations. Keep all original check municipalities out of the extension. Separate new municipalities (extra-dev and extra-check) from additional development observations in previously observed municipalities (extra-repeat-dev). Apply the original municipality split to the new geography. No original panel is overwritten. Do not pool these follow-ups with the frozen benchmark.

Run node_modules/.bin/tsx bench/run.ts extra-dev extra-repeat-dev and, separately in the Addok environment, python bench/offline.py for each panel name. Score the resulting JSON as above. Keep extra-check sealed until a fixed method is selected.

For the point-selection experiment run python bench/proxies.py .cache/it-extra-repeat-dev.json. This keeps the exact same returned municipality codes and candidate order, substitutes the corresponding ISTAT polygon interior point and scores the differences by province. It rejects street and address inputs to avoid discarding stronger evidence.

### Reference quality correction

Require both orthophoto provenance and acc_pc_geo equal to puntuale. Some features labelled orthophoto also have interpolated or approximate geometry. Apply the geometry filter after checking label uniqueness so duplicate removal cannot introduce new test cases. To audit original eligibility counts without writing any panels, run python bench/panel.py --audit. For an ordered subset of an existing run use python bench/rescore.py extra-repeat-dev it (or addok) after panel regeneration. Score the resulting strict-prefixed file without issuing new searches. A fresh run on the filtered panels needs no rescore step.

For the northern additions run python bench/north.py, node_modules/.bin/tsx bench/run.ts north, python bench/north.py --verify and python bench/score.py .cache/it-north.json. The former-municipality inputs use the current municipality suffix. This checks point retrieval with official inputs. The matching panel retains its previous source cohort.

Run python bench/population.py on the two scored-input JSON files for the same point-only extra-repeat-dev sample (service first, offline comparator second). It checks pairing before assigning each row its municipality's 2021 census population divided by the number of observed rows there. Equal-municipality weights divide one by the same count. Population bands are descriptive and use unweighted queries. No weights are assigned to absent municipalities. Run python bench/test_population.py to verify denominator handling.

For reproducibility testing, copy .cache/entries.parquet to .cache/first.parquet, rerun python scripts/entries.py and run python bench/rebuild.py .cache/first.parquet .cache/entries.parquet. It compares count, hash sum and XOR per key family and runs a full two-way multiset comparison on streets and street suggestions. Hash summaries alone do not establish byte identity.

Run python bench/street_shift.py OLD.parquet NEW.parquet to measure changes to street representatives shared by two index builds. Compare identical input populations when attributing differences to aggregation. This counts displacements, not improvements against ground truth.

For the reverse control, run REVERSE=1 node_modules/.bin/tsx bench/run.ts municipal matching with each index and preserve both rev-*.json outputs off-index. Run python bench/reverse.py OLD NEW on each pair. Municipal inputs are representative interior points of the same generalized geography used by the builder. Matching inputs are indexed civic observations. These check retrieval and administrative consistency, not independently surveyed boundary accuracy.

### Residential context in Piemonte

Reuse only the point-only extra-repeat-dev service and Addok files from the development run. Run python bench/housing.py .cache/strict-it-extra-repeat-dev.json .cache/strict-addok-extra-repeat-dev.json (omit the strict- prefix for fresh point-only runs). The command verifies the two input sequences and the 120 building tiles pinned in housing.json. Run python bench/test_housing.py for controls.

Rank 500 m EPSG:32632 cells by observed query count and break ties by grid coordinates. The first 120 concentrate the audit on high-density samples and bound the WFS download. Request a 5 m halo to avoid clipping the search at cell seams. Require a complete response, a single nearby footprint of any use within 5 m, a valid geometry, built status and either abitativa or residenziale. Five metres is a proximity sensitivity check for entrances offset from a facade, not a positional accuracy specification. Report polygon coverage separately from proximity. Keep building data out of the index. Category counts overlap the reported combined cohort.

### Lombardy municipal controls

After the build run the following from countries/it. Keep both the input
and answers local. The panel drops missing coordinates and zero numbers,
omits CAP and retains duplicate addresses. The identity report requires
the exact pinned view and record, while the standard scorer uses a 100 m
radius and municipality agreement for top-k.

```sh
python bench/lombardy_audit.py
python bench/lombardy.py
node_modules/.bin/tsx bench/run.ts lombardy
python bench/score.py .cache/it-lombardy.json
python bench/lombardy_identity.py
```

For the baseline, use the previous build and its Worker at 414f849 with
the identical input JSON. Save the result as .cache/before-lombardy.json
and compare with python bench/delta.py .cache/{before,it}-lombardy.json.

The same panel generator writes .cache/valley.json for the 19 additional
Valle Sabbia municipalities. Use node_modules/.bin/tsx bench/run.ts valley,
python bench/score.py .cache/it-valley.json and
python bench/lombardy_identity.py valley. Compare with the 5358e49 index.
The original eight municipalities remain in the separate lombardy panel.

Run python bench/valley_overlap.py to compare the six overlapping municipal
sources with the intermunicipal release. Require identical municipality,
street type, name and civic number and a unique valley position within
one centimetre. This diagnoses correspondence between exports only.

### Monza, Lodi and Brescia

Run python bench/lombardy.py and python bench/brescia.py before querying
both panels with node_modules/.bin/tsx bench/run.ts additions brescia.
Save baseline it-*.json outputs under .cache/before-{additions,brescia}.json
using the e819af2 index, then repeat on the current build.
Run python bench/score.py .cache/it-additions.json and
python bench/lombardy_identity.py additions for the civic panel.
Run python bench/brescia.py --verify for street identity and preservation
of the original position and precision. This panel receives no distance
credit. For the optional coordinate check run python scripts/dbgt.py 108033
and python bench/monza_crs.py. No DBGT data enters the search index.

For the Lodi sensitivity test, keep the unfiltered ccab423 response as
.cache/review-additions.json. Run python bench/lodi_quality.py after the
filtered build. It scores the complete frozen panel in two strata,
including all withheld rows. Keep the distinction between source ID
agreement and validation against a different source.
Use the same commands with the final index and run python bench/brescia.py
--verify again. For local performance run PROFILE=.cache/additions.json
SINGLES=50 node bench/local.mjs it 0 and repeat with 100. Redirect the
outputs to separate JSON files and pass both paths to python bench/perf.py.

### Romagna municipal unions

Run python bench/romagna_coverage.py to check municipal coverage, census
ratios and distances outside generalized boundaries. Use python bench/romagna.py
to build the two-source no-CAP control. Run node_modules/.bin/tsx bench/run.ts
romagna against 4a1bfa8 and save the response as .cache/before-romagna.json.
Repeat with the new index and run python bench/romagna.py --verify,
python bench/score.py .cache/it-romagna.json and
python bench/delta.py .cache/{before,it}-romagna.json.
Top-k in the identity check requires the original record. The standard
scorer instead requires the right municipality and distance within 100 m.

To isolate the locality abbreviation, run python bench/abbreviations.py
on the generated panel and node_modules/.bin/tsx bench/run.ts abbr.
Only the initial LOCALITA, including its final apostrophe or accent, is
changed to Loc. No civic number, suffix or municipality is changed.
Use python bench/score.py .cache/it-abbr.json to score each build.

### Municipality coverage and ordered regression checks

Run `python bench/scope.py` after `python scripts/entries.py`. It checks the
coverage fields against the actual street, civic and locality keys, including
every municipality alias and observed CAP. Run the following from this folder's
parent. Generate the same development and matching panels for both runs.
Preserve the old files outside the output paths before switching builds.

```sh
node_modules/.bin/tsx bench/run.ts dev matching abbr romagna
mkdir -p .cache/scope
cp .cache/it-{dev,matching,abbr,romagna}.json .cache/scope/
# Rebuild the new version and rerun the four panels.
node_modules/.bin/tsx bench/run.ts dev matching abbr romagna
python bench/scope_compare.py .cache/scope dev matching abbr romagna
```

The comparison fails on a change to any returned candidate, including order
and source ID. Profile each version separately with the same panel sizes.

```sh
for panel in abbr matching dev; do
  for lag in 0 100; do
    PROFILE=.cache/$panel.json SINGLES=50 node bench/local.mjs it "$lag" >".cache/perf-$panel-$lag.json"
  done
done
python bench/perf.py .cache/perf-{abbr,matching,dev}-{0,100}.json
```

### Additional residential observations

Regenerate the point-only development panels with `python bench/panel.py`
and `python bench/panel.py --extension`. Run the following from the
country directory, using the separate Addok environment for the two
offline runs. An existing strict, point-only Addok repeat file takes
precedence over the unfiltered legacy run. The evaluator checks both
sequences against the development panels before assigning building use.

```sh
node_modules/.bin/tsx bench/run.ts dev extra-repeat-dev
python bench/offline.py dev
python bench/offline.py extra-repeat-dev
python bench/test_housing.py
python bench/housing.py --expanded
```

Keep the initial 120 cells and add 120 new cells ranked by the combined
number of development accesses, with ties broken by grid coordinates.
Regione Piemonte BDTRE EDIFC building footprints are used under CC BY 4.0.
The hashes in housing-more.json pin the additional WFS responses. A cell
with a truncated response uses four complete 250 m quadrants instead.
All bounds include a 5 m buffer. Reject conflicting duplicate UUIDs.

The one-access-per-building control chooses the lowest SHA-256 digest of
the development input serialized with sorted keys and prefixed with
`it-housing-42/`. The fixed-order control replaces Addok municipality
coordinates with ISTAT seat points where available. It keeps the returned
codes, misses and ranking, including incorrect municipalities. It is a
diagnostic transformation of saved results, not a separate engine run.

### Palermo and Parma controls

Run from the country directory after downloading the locked sources.
Preserve the old index and its responses before rebuilding.

```sh
python scripts/municipal.py
python bench/municipal.py
node_modules/.bin/tsx bench/run.ts parma parma_order palermo
mkdir -p .cache/municipal-before
cp .cache/it-{parma,parma_order,palermo}.json .cache/municipal-before/
bash scripts/build.sh
python bench/municipal_audit.py
node_modules/.bin/tsx bench/run.ts parma parma_order palermo
python bench/municipal.py parma parma_order palermo
for panel in parma parma_order palermo; do
  python bench/compare.py .cache/{municipal-before/,}it-$panel.json
done
```

Each input uses the source street, civic number and optional slash suffix
followed by city and province. No CAP is supplied. The order panel uses
only the Parma records with a second spelling differing beyond case.
It overlaps the primary panel. The audit compares reverse IDs as multisets
and measures boundary offsets against generalized ISTAT polygons.

After scoring, run `python bench/municipal_failures.py` to group first
candidate misses by result level and repeated labels. Repeated labels
are counted within each input panel. The diagnostics emit only counts.
For storage regression, preserve the first .cache/entries.parquet, run
`python scripts/entries.py` again and pass both files to bench/rebuild.py.

### Explicit locality controls

`python bench/district.py` creates one input per Palermo access with a
nonempty LOCALITA. Use the original source CSV after SHA-256 verification.
The repeated group has more than one access under the unqualified label.
It is selected before filtering out missing locality values. Run
`node_modules/.bin/tsx bench/run.ts district` against both builds and
save the first result file in .cache/before-district. Compare using
`python bench/compare.py .cache/{before-district/,}it-district.json`
and `python bench/municipal.py district`. These rows are a subset of the
Palermo retrieval panel. They do not constitute new independent references.

### Municipal controls

Run `python bench/registers.py` after the build. Run the commands below on the current snapshot. Preserve the same input files when comparing against another build.

```sh
node_modules/.bin/tsx bench/run.ts reggio reggio_name reggio_cap padova rimini genova
python bench/municipal.py reggio reggio_name reggio_cap padova rimini
python bench/street_identity.py .cache/it-genova.json
```

The five point panels are same-source lookups. The three Reggio panels reuse the same records with the statistical name, municipal name and postal code alone. Never sum them for coverage. Genova has no independent coordinates. Score ordered street IDs and verify the coordinate level instead of computing distances.

Run `python bench/province.py` and `node_modules/.bin/tsx bench/run.ts province`
to check province ambiguity. Run `python bench/province.py .cache/it-province.json`
to summarize. This synthetic panel uses a fictitious street, adds one final
letter to each municipality in a province whose abbreviation is also a
municipality name, and keeps two-letter towns as controls. A miss and an
incorrect municipality are separate outcomes.

Run `python bench/municipal_audit.py padova rimini reggio` to compare point
IDs with the reverse-key input and measure distance outside ISTAT polygons.
Use `python bench/municipal_failures.py padova rimini reggio` after forward
evaluation to count mismatches by cause.

After the national build, `python bench/detail.py` fetches the separately
pinned [ISTAT detailed boundaries](https://www.istat.it/storage/cartografia/confini_amministrativi/non_generalizzati/2026/Limiti01012026.zip)
(1 January 2026, CC BY 4.0). It compares the same access points with
both editions in UTM zone 32N and reports counts only. The detailed
file is an audit input and is excluded from the Worker index.

### Entrance panels

Run the following from the country directory after the national build.

```sh
python bench/entrances.py
node_modules/.bin/tsx bench/run.ts messina trento trento_cap trento_district
python bench/municipal.py messina trento trento_cap trento_district
python bench/municipal_failures.py messina trento trento_cap trento_district
python bench/entrance_offsets.py
python bench/municipal_audit.py messina trento
python bench/detail.py --entrances
```

All forward inputs are same-register controls. Trento uses main doors
only. The CAP form omits the town, and the district form places a
noncentral sobborgo before the town. They reuse the same main doors.
The offset report compares side entrances with main entrances and
enumerates unordered pairs of survey records with the same label.
A large offset is not evidence of a positioning error.

### Two-city Addok control

Use the isolated Addok 1.3.2 environment described above for the second
command only. Redirect logs to a private directory. The generated files
under .cache contain record-level data.

```sh
python bench/entrance_control.py
python bench/offline.py entrance_control
node_modules/.bin/tsx bench/run.ts entrance_control
python bench/entrance_control.py --score
```

The Addok run includes all Italian municipalities and street documents
from the two municipal point projections. Group by town, street and CAP.
Repeat documents as needed for identical number strings. Use mean point
coordinates as the street fallback. Let Addok tokenize, rank and match
house numbers with its defaults. The Italian Worker retains its national
SDB and uses a representative observed point for street fallback.
The two indexes differ in distractors and fallback positions.

For each panel take the first 1,000 records by SHA256 of
`it-entrances-1/` plus input ID. Both Trento variants use identical IDs.
The paired comparison checks every input field, uses five candidates and
the same distance scorer. The before column is Addok and after is the
Worker algorithm with local SDB reads. No API is contacted.

Use `python bench/ambiguity.py` after running the Messina panel to
separate a missing candidate from truncation at five. Run
`python bench/piazza.py` once on the pre-expansion entries, then
`node_modules/.bin/tsx bench/run.ts piazza piazza_full` on both versions.
The panels cover all searchable civic rows whose source street begins
with P.ZZA. Hold the inputs constant. Score by source with
`python bench/municipal.py piazza piazza_full` and compare the paired
distances with `bench/compare.py`.

Addok's default house-number flagger requires a leading numeric token.
For a separate comparison on the same input files, run
`python bench/offline.py entrance_control --italian` in the Addok
environment, then `python bench/entrance_control.py --score --italian`
in the benchmark environment. The adapter moves the civic number
immediately before the first comma to the beginning, compacts slash
qualifiers like Addok's indexer and flags a leading alphanumeric number.
The raw input remains in the panel for pairing. This is a local
adaptation, not an upstream Italian preset. The adapter cannot distinguish
all number strings after slash removal.

For a second adapted control use `--keep-slash` in place of
`--italian` in both commands. This preserves each slash as the
literal token sequence "slash" in both the index and query. It tests
whether differences persist when numeric qualifiers no longer collapse
into plain numbers. Rebuild the control index for each mode. Report the
ordinary paired counts and a separate 1 cm tie band because the Worker
stores coordinates rounded to seven decimal degrees. The tie band does
not change any distance threshold or percentile.

### Piemonte locality fallback

Use the point-only development files. Save the original candidate lists before changing the reader. Neither the diagnostic nor the paired comparison accepts a municipality in the confirmation split.

```sh
mkdir -p .cache/pi-before
panels="dev extra-repeat-dev extra-dev practical matching abbr district trento_district"
node_modules/.bin/tsx bench/run.ts $panels
for p in $panels; do cp ".cache/it-$p.json" .cache/pi-before/; done
python bench/piemonte.py .cache/pi-before --diagnostic
python bench/housing.py --expanded
```

After the reader change, keep the SDB manifest and panel inputs fixed.
Use the saved municipality-only Addok controls from the development protocol.
Run the same profile on both versions with
`PROFILE=.cache/dev.json SINGLES=50 node bench/local.mjs it 0` and
repeat with a final argument of 100.

```sh
node_modules/.bin/tsx bench/run.ts $panels
python bench/piemonte.py .cache/pi-before
python bench/piemonte_control.py .cache/pi-before
python bench/scope_compare.py .cache/pi-before practical matching abbr district trento_district
python bench/housing.py --expanded
```

The diagnostic compares a unique census name with the municipality response where the input has a road type and a final civic number. It estimates potential changes before running the reader. The paired comparison measures actual responses. Positive net counts mean more observations in the named band. Report repeated municipalities separately from new municipalities.
