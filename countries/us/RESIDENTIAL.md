# Single-family residential evaluation

Copyright © 2024 SEMCOG. All Rights Reserved. Reproduction or Use Without Permission is Prohibited.

The notice applies to the Southeast Michigan building data. Only aggregate findings are reported here. No residence lists, individual predictions or building identifiers are included. Run the comparisons locally and keep all inputs and individual scores in the ignored cache.

## What this measures

Do we recover a location close to the actual home when no indexed address point is available? The three independent panels are in counties without NAD point coverage in this snapshot. The service uses TIGER address ranges there. None of these three reference datasets contributes coordinates, address strings or lookup keys to the service. Road agencies and local governments could share upstream information. The reference geometries come from imagery or LiDAR.

Use the building footprint centroid, falling back to a point inside the polygon if necessary. The reference approximates a building location, independently of the street number. It can differ from the correct driveway, entrance or mailbox. Changes after the imagery date and incorrect links between a building and an assessment record can affect the score. The sampling unit is a qualifying one-unit building. Excluding missing attributes, demolished buildings and ambiguous links favors cleaner records. The panels have different input formats and housing stock. Keep them separate.

|Panel|Source and construction|Input|Dev|Check|
|---|---|---|---:|---:|
|lakes|[SEMCOG 2024 building footprints](https://www.arcgis.com/home/item.html?id=c9bd1139cb15497084c328315a2c0c84) in southeast Michigan. Outlines digitized from aerial imagery. Sample 6,000 object IDs without replacement. Keep existing type 81 homes with one unit, a single address and ZIP. Exclude automatic outlines. Reserve the last 18 of 30 request groups.|Street, MI, ZIP|1,989|2,963|
|county|[Miami-Dade building footprints and folios](https://www.arcgis.com/home/item.html?id=7abe7f01391b4113b05030414669fef5). Use LiDAR source L, single family, one unit. Take 1,000 ordered records at offsets 0, 10,000 through 50,000. Keep the first eligible occurrence of each folio and normalized address. Reserve the final four groups. This is systematic sampling with possible ordering bias.|Street, recorded city, FL, ZIP or ZIP+4|1,998|3,975|
|bay|[DataSF footprints](https://data.sfgov.org/d/ynuv-fyni) derived from a 2010 3D model, linked to the [2025 assessor roll](https://data.sfgov.org/d/wv5m-vpq2) by parcel number. One pre-2010 SRES unit, one footprint, one civic number. Ignore the assessor coordinate. Shuffle 83,853 eligible records, take the first 2,000 for development and the next 3,000 for validation.|Street with fixed-width suffix, San Francisco, CA, no ZIP|2,000|3,000|

Sources and terms include the [SEMCOG agreement](https://maps-semcog.opendata.arcgis.com/pages/copyright-license-agreement), Miami-Dade County's as-is disclaimer and the [DataSF public domain dedication](https://opendatacommons.org/licenses/pddl/1.0/). The Miami-Dade panel is for internal measurement only. No right to redistribute county records is assumed.

### Separate diagnostics

- **nozip** removes ZIP from the same Miami-Dade rows. Many records have a generic unincorporated-area description in the city field. This frequently removes the only reliable locality constraint.
- **homes** uses [USA Structures](https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24) from Oak Ridge National Laboratory and the FEMA Geospatial Response Office, via Esri, September 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We selected single-family structures with ORNL imagery metadata, removed outbuildings, deduplicated and derived representative points. The [metadata](https://www.arcgis.com/sharing/rest/content/items/e1ea412dc95747d9a36b7ccb4c0025eb/data) names NAD as a source for address fields. Shared labels mean this panel can only diagnose matching. It contains 734 development and 754 check records.

## Changes evaluated

1. Add alternative keys for the terminal street type, padded numeric names and cardinal versus ordinal spellings. Require ZIP or locality evidence and give the literal key priority at equal evidence. This preserves route numbers and Utah grid axes. [USPS Publication 28 C1](https://pe.usps.com/text/pub28/28apc_002.htm) documents common abbreviations including AV and WY. Other compact field codes are heuristic candidates.
2. For parity-specific road sides, move the estimated location perpendicular to the local line tangent in the direction indicated by the TIGER side. Preserve the direction of the line even if numbers descend. Use 26 m, the rounded median signed distance of 510 matched NAD rooftops (26.43 m). The calibration used a deterministic 1/1,024 sample outside Florida and required one matching range and an interior projection. 97.84% were on the indicated side. This calibration is sensitive to the mix of neighborhoods. A common offset can overshoot narrow streets or undershoot deep lots. Do not treat an interpolated point as an observed rooftop.

## Reproduction

Use the same regional snapshot as the second evaluation in [BENCHMARK.md](BENCHMARK.md), from countries/us. Each query selects only needed columns. Provider revisions can change the sample, especially ordered pages. Use the same local samples for both runs. Stop on access denial. The first three commands below generate the independent samples.

```sh
python bench/lakes.py
python bench/homes.py reserve county
python bench/bay.py
python bench/homes.py reserve homes
python bench/setback.py
```

In separate checkouts start the earlier and frozen Workers with the same indexes and different ports. The earlier checkout needs the same generated SDB clients. Run the scorer from the frozen checkout, and leave the check panels untouched until the method is locked.

```sh
# Earlier checkout, f0b9e2a
PORT=8800 node bench/local.mjs us 0
# Frozen checkout, 52b1b8d
PORT=8801 node bench/local.mjs us 0
# Reporting checkout with bench/housing_report.py
for p in lakes county bay nozip homes; do
  PORT=8800 node_modules/.bin/tsx bench/score.ts ".cache/$p-check.json" ".cache/$p-base-check"
  PORT=8801 node_modules/.bin/tsx bench/score.ts ".cache/$p-check.json" ".cache/$p-new-check" ".cache/$p-base-check"
  python bench/paired.py ".cache/$p-new-check" ".cache/$p-base-check"
done
python bench/housing_report.py lakes county bay nozip homes
```

All checks compare the first result for each input. Place accuracy uses reference points inside one Census place, including CDPs. A missing answer counts against place accuracy and the share within 100 m. The lower median and the fraction over 1 km use answered coordinates. A regression means losing an answer, number or correct place, or increasing rounded distance. The level breakdown groups both versions by the newer result's coordinate level.

## Results on 2026-12-29 JST

|Independent panel|Version|Answered|Number|Correct place|Median m|Within 100 m|Over 1 km|
|---|---|---:|---:|---:|---:|---:|---:|
|Southeast Michigan|Earlier|2900/2963|2890/2963|1877/1906|41|2569/2963|6/2900|
|Southeast Michigan|Current|2900/2963|2890/2963|1886/1906|31|2587/2963|6/2900|
|Miami-Dade|Earlier|3940/3975|3938/3975|3448/3507|35|3821/3975|0/3940|
|Miami-Dade|Current|3942/3975|3938/3975|3475/3507|23|3837/3975|0/3942|
|San Francisco|Earlier|1368/3000|1368/3000|1366/3000|23|1358/3000|0/1368|
|San Francisco|Current|2965/3000|2965/3000|2965/3000|11|2936/3000|12/2965|

No primary result in these panels came from an indexed address point. All number matches were road interpolations. In Michigan, 26 moved inside 100 m and eight moved out. In Miami-Dade, 18 moved in and two moved out. In San Francisco, 1,581 moved in and three moved out. The regression counts under the broader definition were 101, 60 and 106 respectively. No previous answer disappeared in these panels.

The fixed-width format accounts for most of the large San Francisco difference. Among the 1,368 rows answered by both versions, the median improved from 23 m to 14 m, but two fewer were within 100 m. All 12 errors over 1 km occurred on newly answered inputs. For a city-only match, several intervals on distinct streets can share the same normalized name and number. Inspect ambiguity and retain postal codes where possible.

In the separate USA Structures diagnostic, both versions answered 743 of 754. The median remained 6 m. The count within 100 m increased from 702 to 709. Of the current answers, 643 came from address points. Shared address labels prevent drawing conclusions about independent matching accuracy from this sample.

## Error analysis

On the development samples, run `python bench/road_errors.py` with scores named county-side, lakes-compact-dev and bay-compact-dev under .cache. These are the Florida offset run and the Michigan and California compact-suffix runs. For each failure, check actual local road polylines within 126 m of the building. The 126 m limit includes the 26 m offset plus the 100 m tolerance. Even a compatible number interval can belong to another road. This diagnostic does not require street name agreement. It excludes neighboring counties and prefixed ranges.

|Development panel|Outcome|No nearby indexed line|Nearby but incompatible number or parity|At least one compatible interval|
|---|---|---:|---:|---:|
|Southeast Michigan|Over 100 m|33|6|143|
|Southeast Michigan|Missing|8|10|23|
|Miami-Dade|Over 100 m|4|2|47|
|Miami-Dade|Missing|1|0|12|
|San Francisco|Over 100 m|0|0|18|
|San Francisco|Missing|0|2|17|

Where there is no line in range, improving the spelling match cannot put a point on those roads within tolerance. Long access roads, missing streets, incorrect ranges and buildings set far back from a road require further location evidence. Remaining candidates also need checks for name collisions and uneven spacing of house numbers. The evaluation does not establish national residential coverage, apartment matching or performance on incomplete lists.

The ZIP removal diagnostic illustrates the importance of locality information. Without postal codes the earlier version answered 410/3,975 with 389 within 100 m. The current version answered 1,842/3,975 with 1,810 within 100 m. The median among answered rows fell from 42 to 22 m. There were seven regressions. The observed 46.34% coverage without ZIP is a substantial limitation even after this change. Do not silently substitute the center of a large postal area for a house.

Paired row resampling (2,000 draws) puts the improvement in the fraction within 100 m at 0.20 to 1.01 percentage points in Michigan, 0.20 to 0.63 in Miami-Dade and 50.87 to 54.43 in San Francisco (95% percentile intervals). Shared street segments and geographic clustering limit this calculation. No claim of national representativeness follows from these intervals.

[Scores by panel, state, input type and output level](bench/results/2026-12-29-housing.csv) include newly close, newly distant and lost answers. Each breakdown reuses the same rows. Do not add different breakdowns or diagnostics.

### Cross-check on earlier development facilities

The same workerd scoring command on facilities-dev-population (500) returned 327 answers in both versions. Median error improved from 127 to 121 m and correct places increased from 203 to 205. The count within 100 m declined from 139 to 136. On facilities-dev-balanced (498), 236 answers remained, median error fell from 105 to 102 m and the count within 100 m increased from 115 to 116. The kilometer counts remained 31 and 29 respectively. A typical residential offset can move individual facilities farther away.

### Ambiguity audit

On the frozen San Francisco check panel, `node_modules/.bin/tsx bench/ambiguity.ts .cache/bay-check.json .cache/bay-new-check` requested up to 20 candidates per input and verified that every top error was unchanged. Thirteen rows carried the ambiguity flag. All 12 errors over 1 km were flagged, and for all 12 a different candidate was within 100 m. One flagged top result was already close. This post hoc diagnostic does not select a winner. A client routing these 13 rows to review would have 2,952 unflagged answers with 2,935 within 100 m, plus 35 misses. Do not assume the absence of a flag guarantees the correct location elsewhere. The primary table retains all first results.

## Regional follow-up on 2026-12-29 JST

The previous sections describe the earlier fixed 26 m offset. See [the current rules](DESIGN.md#regional-checks-and-ranking). The new rural sample uses the same SEMCOG source and notice as above. We sampled 24,000 distinct IDs with seed 2026122909 and applied the same one-unit building checks. We excluded prior IDs and addresses and required the representative point to be inside exactly one rural block (UR20=R, Census 2025 Michigan TABBLOCK20). The first 20 batches of 500 IDs yielded 780 development cases. The remaining 28 yielded 1,186 reserved cases. These represent southeastern Michigan only.

Local SDB forward scoring compared d6fbd96 with 71568ec. The prior urban and mixed panels are repeated regression checks. The two Florida rows use the same properties. Near counts include unanswered inputs in the denominator. Far counts and median errors use answered inputs. Place counts require a unique reference place. See the paired CSV for gains and losses.

| Panel | Inputs | Responses | Within 100 m before → after | Median m | Over 1 km before → after | Place |
|---|---:|---:|---:|---:|---:|---:|
| Rural Michigan | 1186 | 1128 | 716 → 729 | 63 | 11 → 11 | 73/73 |
| Miami-Dade without ZIP | 3975 | 3573 | 1810 → 3486 | 23 | 0 → 0 | 3169/3507 |
| San Francisco | 3000 | 2965 | 2936 → 2948 | 11 | 12 → 0 | 2965/3000 |
| Miami-Dade with ZIP | 3975 | 3942 | 3837 → 3834 | 23 | 0 → 0 | 3475/3507 |
| Southeast Michigan | 2963 | 2900 | 2587 → 2589 | 30 | 6 → 6 | 1886/1906 |

On rural development inputs 52 had no result and 261 were farther than 100 m. One of those had a near alternative. Among the rest, 103 had a selected road side farther than 137 m, beyond the reach of a 37 m perpendicular correction. The other 157 had a side close enough in principle. This does not establish where the number belongs along that line. In the Florida development panel without ZIP one new response missed by over 1 km. Keep ZIP information when available.

Run with authorized local panels and the appropriate catalog for each revision. Use the same direct scoring harness for both revisions. Keep individual files under .cache. The harness calls the resolver without HTTP and does not measure service latency.

```sh
# Run old on the earlier revision and final on the updated revision.
node_modules/.bin/tsx bench/direct.ts old check rural nozip bay county lakes
node_modules/.bin/tsx bench/direct.ts final check rural nozip bay county lakes
python bench/regional_report.py check rural nozip bay county lakes
node_modules/.bin/tsx bench/direct.ts v1 dev rural
python bench/rural_errors.py
python bench/road_errors.py --rural
```
