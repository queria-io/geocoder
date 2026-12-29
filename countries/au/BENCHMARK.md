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
