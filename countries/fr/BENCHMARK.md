# France evaluation, 2026-12-29 UTC

The reader and ranking were fixed at edcdb83 before scoring the reserved sample. The BAN snapshot is dated 2026-12-29. The 109 territorial exports contain 26,118,893 rows. Three files (984, 986, 989) were empty. The primary way projection excludes 958 rows lacking postal code and way. A row count is not a coverage estimate.

## Residential parcel diagnostic

There is **no verified independent national accuracy estimate**. [DVF](https://www.data.gouv.fr/datasets/demandes-de-valeurs-foncieres-geolocalisees/) uses parcel geometry, not surveyed front doors. Upstream cadastral information may overlap BAN. Transactions in the first half of 2026 exclude Alsace, Moselle and Mayotte. Recent sales, usable coordinates, numbered ways and simple parcel relationships are overrepresented. Parcel geometry and multiple dwellings on a single lot can affect distances. A different municipal code can reflect arrondissement conventions.

Use only local processing under the [DGFiP restrictions](https://www.data.gouv.fr/datasets/demandes-de-valeurs-foncieres/). Do not reidentify people, index transactions in external search engines, upload addresses to public geocoders or publish row-level files. Retain aggregate results only for reporting. The reference is never read by the index builder.

The panel keeps one residential observation per parcel where the formatted address and parcel are mutually unambiguous within the eligible rows. Split by commune, reserving SHA-256 prefixes 0, 1 and 2 of the UTF-8 string fr1/ followed by the commune code. This groups ordinary same-commune variants but cannot verify buildings spanning parcels or changed boundaries. Use deterministic parcel hash order. Of 319,278 eligible rows, 262,073 were allocated to development and 57,205 to confirmation. The confirmation sample caps each of 97 departments at 100.

|Panel|Inputs|Answers|Correct code %|Number %|Median m|Within 100 m %|Over 1 km %|
|---|---:|---:|---:|---:|---:|---:|---:|
|Reserved, capped|9,539|8,243|85.82|79.65|16|81.72|0.76|
|Development, 25 per department|2,425|2,096|86.14|80.45|15|82.43|0.48|
|Development, population weighted where available|2,500|2,215|88.08|83.12|16|84.04|0.86|
|In-index variant, ten per populated export|1,060|1,058|99.81|99.81|0|99.72|0|

Use all inputs for correct codes, house numbers and distances within a threshold. Median and over 1 km use answers. The script emits both denominators as [all, answered]. Distances follow the shared Worker approximation, rounded to meters. Top-k means at least one candidate within 100 m. The reserved result includes 7,092 houses (81.56% within 100 m) and 2,447 apartments (82.18%). Answer-only p90 and p95 are 58 and 108 m. With all queries as denominator, 25.66%, 62.56%, 76.21% and 84.48% fell within 10, 25, 50 and 250 m. Top 1/3/5 were 81.72/81.74/81.74%. The in-index variant lowercases and strips accents. It tests parsing only.

Removing a deterministic subset of communes from the departmental index for Lozère left four answers for 50 affected queries. All four codes were wrong. The same exact lookup with all communes returned 32 answers, 31 within 100 m. No road-range fallback is available. Shared postal codes are risky when coverage is incomplete.

## Reproduction

After the build, use the same Python environment, with a local redis-server executable and bench/requirements.txt for the optional comparator. The disposable server listens on a private Unix socket. Keep the panel and answers inside .cache. Run commands sequentially.

```sh
export PATH="$PWD/node_modules/.bin:$PATH"
python scripts/coverage.py
python bench/panel.py
python bench/sample.py
tsx bench/score.ts .cache/dev.json run 25
tsx bench/score.ts .cache/weighted.json run 2500
tsx bench/score.ts .cache/variant.json run 10
tsx bench/score.ts .cache/dev.json nozip 10
tsx bench/score.ts .cache/dev.json unit 10
python bench/withhold.py
python bench/compare.py 48
tsx bench/score.ts .cache/addok-48.json external 500
tsx bench/score.ts .cache/dev.json run 500 48
tsx bench/score.ts .cache/check.json run 100
```

## Local performance

```sh
PROFILE=.cache/weighted.json SINGLES=25 node bench/local.mjs fr 0
PROFILE=.cache/weighted.json SINGLES=25 node bench/local.mjs fr 100
```

The second argument adds milliseconds to each simulated object read. Measure the first request, repeat it and then use 24 more inputs. Finally request one batch of 25. All 54 requests returned HTTP 200. Linux CPU ticks cover the process. Heap plus backing store is sampled after responses. Neither is a production billing or peak isolate memory measurement.

|Added latency|Cold / repeat ms|Warm p50 / p95 / p99 ms|Mean process CPU ms|Batch elapsed / CPU ms|
|---|---|---|---:|---|
|0 ms|234 / 62|21 / 45 / 62|12.8|238 / 210|
|100 ms|868 / 250|118 / 297 / 338|14.0|1,041 / 180|

Cold reads totaled 429,575 bytes in six waves. Warm queries averaged 1.28 reads and 40,441 bytes. The largest observed heap plus backing store was 15,255,178 bytes. The process high-water mark reached 145,516 KiB. A 128 MiB isolate limit remains unverified. The jp option exercises a single fixture lookup from the same harness. It does not compare end-to-end geocoders.

SDB 0.21.0 produced 524,562,566 bytes in 166.8 seconds for the main index and 448,819,264 bytes in 126.2 seconds for auxiliary search. Timings exclude data preparation and deployment.
