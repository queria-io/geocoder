# US evaluation

All scores are first-result scores. An area-only response counts toward coverage. Count a primary address point or a parity-compatible interpolated number as a house number. Count place accuracy only for reference points in one Census place. A miss counts as incorrect in that denominator. Resolve both points with the same polygon vintage. Places include CDPs and are not equivalent to incorporated municipalities. Distances use the shared Worker distance function. Divide the number within 100 m by the full sample size, including misses. Use coordinate answers for the lower median and the fraction over 1 km. Keep the sample size and the number answered alongside conditional distances.

## Independent reference

Use the [EPA Facility Registry Service state files](https://www.epa.gov/frs/epa-state-combined-csv-download-files). Inspect COLLECT_DESC and REF_POINT_DESC for each reference. Keep GPS or classical surveying at a facility center or entrance. Exclude records attributed to geocoding or a commercial vendor. For states with no eligible facility points, join the program coordinates to the site records and accept only unambiguous survey observations. These facilities can be far from road access points. Results describe this sample of facilities. Residential performance is unknown.

On 2026-12-29 JST the facility projection yielded 44,195 records and the program supplement yielded 19. Reserve IDs whose SHA-256 integer is divisible by five. Sample without replacement by state population with exhausted states removed. This approximates population weights where facility supply permits. Separately draw equal counts of numbered, route and other forms. These panels may overlap and must never be pooled.

Run from this directory after preparing the indexes. Use the Python environment in README.md in both shells. Start the server in one shell and use the other for scoring. Keep inputs, row-level answers and intermediate files outside Git.

```sh
node bench/local.mjs us 0
```

```sh
python bench/truth.py
python bench/supplement.py
python bench/sample.py facilities dev
for panel in population balanced; do
  input=.cache/facilities-dev-$panel.json
  node_modules/.bin/tsx bench/score.ts "$input" ".cache/dev-$panel"
  python bench/census.py "$input" ".cache/census-dev-$panel"
done
```

The Census comparison uses Public_AR_Current and a single address batch per panel, below the [10,000 row limit](https://geocoding.geo.census.gov/geocoder/Geocoding_Services_API.html). Count Match records as number matches. Exclude ties. This comparison shares TIGER inputs with the index. Each .summary file contains overall, state and pattern aggregates. Use check in place of dev only after fixing the inputs and method.

## Source variants and regional omission

```sh
python bench/variants.py VT DC
python bench/sample.py variants dev VT
HOLDOUT=VT bash scripts/index.sh VT
PORT=8802 HOLDOUT=VT node bench/local.mjs us 0
```

In the other shell, score each variants-dev panel on the normal and withheld ports as above. Set PORT on the scoring command as well. Omission removes all Vermont address points while retaining available road sides. These diagnostic tests reuse source locations and cannot establish independent accuracy.

2026-12-29 JST, Vermont pilot with only Chittenden County roads. The state draw samples within Vermont. The balanced draw changes suffix abbreviations, adds a unit or omits the ZIP or city.

|Panel|Points available|Answers / total|Numbers|Place|Median m|Within 100 m|Over 1 km|
|---|---|---:|---:|---:|---:|---:|---:|
|Balanced|Yes|500/500|500|153/153|0|500|0|
|Balanced|No|434/500|63|65/153|3689|49|347|
|State|Yes|500/500|499|160/160|0|498|1|
|State|No|425/500|57|69/160|3686|45|339|

## Local performance

```sh
PROFILE=.cache/facilities-dev-population.json node bench/local.mjs us 100
node bench/local.mjs jp 100
```

Each storage request incurs 100 ms in the local binding. Measure an initial lookup, twenty subsequent requests and a 25-row batch. Inspector samples measure used JS heap after responses. They exclude peak allocations and other memory. The Japan probe uses only the repository fixture and checks a town lookup. It cannot establish a comparable national baseline. No production latency, CPU, throughput or memory guarantee follows from these local probes.

## National build coverage

On 2026-12-29 JST, the upstream listing had 3,227 county-equivalent archives. The publisher returned a rejection page for Blaine County, Montana (30005). The build retained the national point layer there. The remaining 3,226 archives yielded 37,186,503 numeric road sides. The region audit covered the fifty states, DC, Puerto Rico, the US Virgin Islands, Guam and the Northern Mariana Islands. Seven numeric sides were available for the Northern Mariana Islands. Presence of a region does not imply complete street coverage.

The incremental run used 49 supplemental regional road indexes. The total size from the 107 index receipts and local manifests was 6,788,939,658 bytes. A clean sequential rebuild combines roads with point rows and can have a different size and read profile. To verify the staged build run the following.

```sh
UNAVAILABLE_COUNTIES=30005 python scripts/audit.py
```

The same Vermont development inputs scored again after processing all 14 counties. The omitted-point run removes the supplemental region too. Its withheld manifest contains the entire road layer and no address points.

|Panel|Points available|Answers / total|Numbers|Place|Median m|Within 100 m|Over 1 km|
|---|---|---:|---:|---:|---:|---:|---:|
|Balanced|Yes|500/500|500|153/153|0|500|0|
|Balanced|No|434/500|307|122/153|110|206|106|
|State|Yes|500/500|499|160/160|0|498|1|
|State|No|425/500|292|131/160|119|202|114|
