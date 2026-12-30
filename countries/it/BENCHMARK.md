# Italy | 2026-12-30 UTC

Frozen service a98472e. SDB 0.22.0 revision d395e1b7c40e0cb55ad103538f875a26eded919c1c6b6909dcde77706eeaa02c. Inputs are pinned in sources.json and reference.json. See [protocol and commands](bench/README.md). No individual inputs or returned private addresses are included.

## Independent access locations

**Historical results only.** The original orthophoto criterion also admitted 84 approximate or interpolated features in development and three in confirmation. The original confirmation run was not repeated. Current panel generation retains 15,588 development and 3,847 confirmation observations. Use the point-only follow-up below for the revised protocol.

Regione Piemonte BDTRE, CC BY 4.0. Of 50,000 WFS features, 22,667 identified an orthophoto survey. Retain only unique numbered labels whose original locality agrees with the containing current municipality. All selected development points are mapped at 1:10,000. The service has no civic layer in this region. These are no-CAP inputs with strong municipality evidence. The selection favours explicit, current municipal names. It does not establish national, general residential or urban/rural performance.

Rates are percentages of all queries except that distance percentiles use answers only. An unanswered request does not count as a distant answer. Distance is great-circle distance to the observed access.

|Panel|N|Answer|Municipality|Civic|Median m|P90 m|P95 m|≤100 m|>1 km|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|Development|15672|100.00|100.00|0.00|606.78|2293.80|2990.46|5.98|32.96|
|Check|3850|100.00|100.00|0.00|537.11|1706.67|2206.78|7.79|28.42|

An area response supplies a coarse proxy. A correct municipality does not imply a useful position. Municipality-centred answers can be far from peripheral settlements. A single public street and access source with verified reuse rights is needed in the missing regions. Direct comparisons against leading Italy-wide engines remain unverified.

## Retrieval controls

|Panel|N|Answer|Municipality|Civic|Median m|P90 m|P95 m|≤100 m|>1 km|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|Matching|10000|100.00|99.99|98.61|0.00|0.01|0.01|97.72|0.77|
|Practical|30480|100.00|99.99|98.63|0.00|0.01|0.01|97.76|0.76|
|Omission|10000|100.00|99.84|0.00|1449.68|4833.43|6164.86|2.40|61.32|
|Residential retrieval|2362|100.00|100.00|94.79|0.00|0.00|281.74|92.42|2.03|

All 7,896 official municipality queries returned the expected code.

The municipality control queries every current official name with its province code. Its score is identifier recovery only. The matching panel takes 2,500 rows per point source, including records with incomplete roads. The practical panel uses order, case, unit and abbreviation changes. The omission test physically rebuilds a separate SDB with only cities and localities. The residential subset uses the Sicilian source use label. These controls share source data with the build. A zero median error in self-retrieval is expected.

## Coverage audit

|Region|Source observations|Indexed observations|Municipalities with observations|
|---|---:|---:|---:|
|Friuli Venezia Giulia|372,811|371,389|195|
|Emilia-Romagna (Bologna only)|77,611|77,611|1|
|Toscana|1,522,752|1,406,349|273|
|Sicilia|2,013,596|1,556,460|371|
|Total|3,986,770|3,411,809|840|

The 2026 ISTAT directory contains 7,896 municipalities. Census data include 69,003 locality records from 2021. Index filters require a current code, usable road label and nonzero civic. Observations are not unique addresses. No range interpolation is enabled.

## Local measurements

Run bench/check.sh and bench/profile.sh after preparing the panels. The harness uses workerd, a loopback service simulating R2 range reads, 50 singles in deterministic order, a separate cold request and one 25-address batch. The first measured single repeats the cold input. The comparison worker reads one small Japanese town fixture only. No production speed comparison is possible from that fixture.

|Added delay per read|Cold / second ms|p50 / p95 / p99 ms|Mean reads / bytes / waves|Mean process CPU ms|Batch process CPU ms|
|---|---|---|---|---:|---:|
|0 ms|115 / 52|34 / 87 / 136|3.38 / 84,668 / 2|26.8|290|
|100 ms|548 / 258|240 / 335 / 348|3.38 / 84,668 / 2|26.4|240|

These observations cover the comma-scoped lookup before the extra country and province guard. No HTTP errors occurred in these profiles. Process CPU is sampled at Linux scheduler tick resolution. The highest sampled JS heap was 20,587,832 bytes and process high-water RSS reached 171,328 KiB including the runtime and inspector. This does not verify a production isolate memory ceiling. A 128,788,670-byte index took 167.902 seconds from retained verified downloads through SDB, including transformation with regional caches. No network time is included.

The comparison with a municipality-only directory cannot establish a lead over major geocoders. Reverse and autocomplete have route checks only. Data drift, stale codes, multiple accesses on one street, and the use of generalized boundaries still require validation.

## Sardinia follow-up

With the 2026 crosswalk and the same 2021 census targets, 377 seat queries and 821 other locality queries all returned the correct municipality. The original build (0bc36f3) returned interior points, with a median distance of 3,299.12 m to the census targets and zero within 100 m. The crosswalk alone recovered 1,193 within 100 m. Looking up complete numbered locality names alongside stripped names recovered four more. The remaining duplicate label has two candidates in one municipality. Both appear in the top three. No access points were added by this change. This is a retrieval test. The independent results above remain tied to the frozen service.

## Verona release

Build 9c1d15a adds 53,008 observations including 53,005 numbered accesses to the Sardinia follow-up. The resulting national build has 4,039,778 source points and 3,464,814 indexed observations in 841 municipalities. Veneto remains sparsely covered. The SDB manifest reports 130,885,799 bytes at revision eac9bb0d8f9426260c701bcdddba9eeed58dd275ee58b584e1cd9b7dd7074690. A verified warm-source build took 201.61 s locally. The original performance table predates this build.

Verona retrieval control (python bench/verona.py --verify after the offline run). All 53,005 numbered observations, including 16,141 with a qualifier, returned one address with the original ID_OGGETTO. With the same inputs the previous build returned municipality proxies, median 3,014.31 m from the published points. This test uses official spellings with the province and no CAP. It cannot verify surveyed accuracy or user-entered spelling variants.

## Additional Piemonte observations

The quality audit excluded 92 approximate or interpolated features from the previous-geography development sample. The two new-geography samples were unchanged. The additional scores use only points tagged puntuale and were computed from the original responses with no further queries.

Frozen lookup 9c1d15a, point-only extension protocol. The next 58,000 features included 26,075 additional orthophoto observations. The procedure in bench/README.md retained 17,873 additional development addresses in 743 previously observed municipalities, 52 development addresses in new municipalities and just six new confirmation observations. Do not extrapolate from these six. No original confirmation queries were repeated.

|Panel|N|Municipality %|Civic %|p50 m|Within 100 m %|Over 1 km %|
|---|---:|---:|---:|---:|---:|---:|
|Previous geography, development|17,873|100|0|600.89|6.0035|31.9197|
|New geography, development|52|100|0|356.79|17.3077|19.2308|
|New geography, confirmation|6|100|0|149.04|16.6667|16.6667|

All were answered. The previous-geography sample includes 828 locality matches and 17,045 municipality matches. Replacing every returned point by the interior point of the same predicted municipality increases median error to 1,480.47 m. The served result was closer for 13,540 accesses and farther for 4,333. Both estimates missed by more than a kilometre for 4,684. A street or access layer independent of the evaluation source is needed here.

|Province|N|Served p50 m|Interior p50 m|Served over 1 km|
|---|---:|---:|---:|---:|
|AL|1765|426.95|1310.35|348|
|AT|1892|632.52|1417.66|714|
|BI|663|679.33|1170.77|259|
|CN|3167|593.13|1988.71|961|
|NO|2472|739.51|1091.06|949|
|TO|6306|692.83|1488.80|2239|
|VB|433|464.49|1902.65|68|
|VC|1175|312.97|1378.28|167|

## Five-region index performance

Run bench/profile.sh on the unchanged 10,000-address control population from before Verona. The measurements cover the updated index, without sampling the new city. Each run includes 50 warm singles and a 25-address batch. This is a local workerd measurement. CPU uses process ticks.

|Per-read delay|Cold / second ms|p50 / p95 / p99 ms|Mean reads / bytes / waves|Mean CPU ms|Batch CPU ms|
|---|---|---|---|---:|---:|
|0 ms|227 / 156|39 / 103 / 156|3.34 / 85,977 / 2.02|31.4|250|
|100 ms|523 / 248|229 / 259 / 313|3.34 / 85,977 / 2.00|23.0|280|

No HTTP errors. Peak sampled heap was 20,669,244 bytes and the highest process high-water mark was 169,624 KiB. Neither measures the full isolate footprint. The 128 MiB limit remains unverified. The zero-delay run exceeded the 35 ms and 91 ms latency goals and the CPU target.

## Sensitivity to municipality size

The point-only development set for repeated Piemonte municipalities contains 17,873 observations in 743 municipalities. All joined the 2021 census. Those municipalities accounted for 2,487,790 of the region's 4,256,350 residents. The following calculations reuse the frozen responses. They cannot recover missing geography or correct for within-municipality selection. Only one observed municipality had at least 100,000 residents.

|Weighting within observed municipalities|Median m|Within 100 m %|Over 1 km %|
|---|---:|---:|---:|
|Equal municipality|389.05|11.3845|19.5613|
|Equal observation|600.89|6.0035|31.9197|
|2021 population|735.99|3.8187|38.8191|

|Population|Municipalities|Observations|Unweighted median m|
|---|---:|---:|---:|
|Below 5,000|643|9,250|384.20|
|5,000 to 19,999|77|4,109|710.28|
|20,000 to 99,999|22|4,004|1,095.40|
|100,000 and above|1|510|2,155.30|

Municipality size is not a classification of rural housing. All three weightings give 100% municipal agreement and zero civic matches for this source.

## Ferrara and former ASCOT codes

The update adds 57,216 Ferrara observations and recovers 1,320 ASCOT points in a successor municipality. National totals are 4,096,994 source rows and 3,523,350 indexed observations in 843 municipalities across five regions. The 58,540-query control includes the four ASCOT records rejected by the generalized boundary check. Those four matched a street only. The baseline had no civic answers on these inputs and its median distance to the published points was 2,901.23 m. The new index returned one exact source ID for 57,216 of 57,216 Ferrara records and 1,320 of 1,324 legacy records. The address-level rate was 99.9932%. Two compound qualifiers required the letter and Latin suffix rule. This is a same-source retrieval result with current municipality names, not an independent measurement of positional accuracy.

Two builds with floating-point sums disagreed on one street and its suggestion. Two fixed-point builds agreed on row counts and unordered hash summaries across 7,392,560 rows. Full bidirectional comparisons of the 131,771 street and 131,771 suggestion rows also agreed. These checks concern logical entries, not binary reproducibility.

Switching the aggregation changed the representative access for 2,160 streets relative to the first northern build. Of those, 2,143 had just two observations. The endpoints can be equally close to the street center. The change exceeded 100 m for 250 streets and 1 km for 13, with a maximum of 9,429.08 m. This measures displacement of a street fallback, not error against a known location. A street answer is unsuitable for identifying an entrance.

The fixed-point national index (fd5c3b2) is 133,141,562 bytes at SDB revision 41d563e75779ddc08bc9c0dcb52bbf349d8ef8c680797ad9b04ef4189bd3922b. The SDB build alone took 128.854 s. Generating the input from the prepared Parquet files took 33.566 s and 30.317 s on two runs.

The final SDB run reproduced all returned candidates for the 58,540 northern controls and 10,000 historical matching controls from the preceding qualifier fix. Type checks, nine matching tests and the workerd API smoke checks passed. For a local northern profile run PROFILE=.cache/north.json SINGLES=50 node bench/local.mjs it 0 and repeat with 100 as the simulated per-read delay. These queries are concentrated in two municipalities.

|Delay ms|Cold / second ms|p50 / p95 / p99 ms|Mean reads / bytes / waves|Mean CPU ms|Batch CPU ms|
|---|---|---|---|---:|---:|
|0|280 / 55|33 / 58 / 120|3.02 / 73,830 / 2|22.2|170|
|100|761 / 256|238 / 299 / 325|3.02 / 73,830 / 2|27.4|130|

No HTTP errors. Peak process memory was 155,168 KiB and peak sampled heap was 15,704,004 bytes. CPU remains above target and the isolate memory limit remains unverified. Different input populations preclude a speedup claim.

## Reverse boundary control

The municipal interior-point panel uses the same generalized ISTAT polygons as the index. Before containment, 517 of 7,896 queries returned a different municipality and 86 had no answer. After containment, all 7,896 agreed with the expected code, including 125 civic answers. In the historical 10,000-query matching panel, wrong municipalities decreased from three to zero and misses from two to zero. Civic answers in the expected municipality stayed at 9,965. Two first-choice civic IDs changed in each panel. The matching panel's first-choice ID agreement remained 9,758/10,000. Multiple entrances can share a location.

SDB revision 00072d22fc9c6f33acce105359ce342557fd875a4ff6d23d0c6902e4375e51b3 took 109.437 seconds to compile after 45.458 seconds of input generation. Size grew from 133,141,562 to 139,407,843 bytes. The largest boundary value was 3,696 bytes.

Run PROFILE=.cache/municipal.json SINGLES=50 REVERSE=1 node bench/local.mjs it 0 and repeat with 100. Local workerd p50/p95/p99 were 26/59/133 ms and 130/166/182 ms respectively. Mean reads were 3.12 and 81,376 bytes, with 20.2 and 22.8 ms mean process CPU. No HTTP errors. These are reverse lookups, not forward or production latencies.

## Residential context audit

Of the 17,873 previously scored Piemonte development observations, 3,092 fell in the selected dense cells. The 120 WFS responses contained 39,337 distinct building identifiers. With a 5 m search radius, 1,300 accesses had no nearby building, 975 had multiple buildings and 336 failed the status or use test. The remaining 481 accesses were associated with 366 buildings in 73 municipalities.

|Association|N|Median m|Within 100 m %|Over 1 km %|
|---|---:|---:|---:|---:|
|Inside or on footprint|26|392.02|3.8462|11.5385|
|Outside footprint, within 5 m|455|400.99|9.0110|27.4725|

All 481 matched the municipality and none matched a civic number. Residential use is inferred from the nearby building. Only nine observations were near terraced houses and five near rural buildings. This does not establish apartment or detached-house accuracy. The address targets come from the original orthophoto controls and were never replaced with a building center.

## Lombardy municipal views, 2026-12-30

The eight new municipal views contain 69,080 records. One lacks a coordinate
pair and 7,013 have zero numbers. The national build includes 4,166,073
point observations and 3,585,416 indexed civic rows across 851 municipalities
in six regions. Building from cached inputs took 152.802 s including SDB.
Index size increased from 139,407,843 to 141,922,983 bytes.

Compare the same 62,066 numbered rows with CAP removed before and after
adding these views. This measures same-source retrieval only. Both builds
answered every input in the expected municipality.

|Index|Civic %|Median m|Within 100 m %|Over 1 km %|
|---|---:|---:|---:|---:|
|414f849|0|1304.77|0.7991|61.6843|
|Eight views|99.9162|0.00|99.8421|0.0403|

The first candidate recovered the original door ID 60,260 times, rising
to 61,870 in the top five. Distances improved for 62,005 inputs and
worsened for nine. Multiple entrances can share one lookup key.
All 52 municipality-only results involved multipart civic qualifiers.

### Compound qualifiers

With the same index, retaining the boundaries of slash-separated qualifiers
and numeric qualifiers followed by a spaced letter resolved the remaining
52 controls. All 62,066 now reach a civic number. Exact source ID recovery
is 60,312 at rank one, 61,730 by rank three and 61,922 by rank five.
All 52 improved in distance, with no regressions on this panel.

## Valle Sabbia, 2026-12-30

The next build adds 23,300 numbered rows from 19 additional municipalities.
Total coverage is 4,198,140 point observations and 3,608,716 indexed civic
rows in 870 municipalities. The cached national build took 161.393 s and
produced 142,849,863 bytes. On the new same-source panel both the 5358e49
baseline and the new build returned the expected municipality on all rows.
Civic responses rose from zero to 23,298 and the median fell from 646.53 m
to 0.00 m. Within 100 m rose from 5.4893% to 99.9742%. Over 1 km fell
from 33.3348% to zero. The first candidate recovered 23,283 source IDs.
Two unresolved qualifiers involved whitespace inside a slash sequence
and punctuation indicating uncertainty.

For the six excluded overlapping towns, bench/valley_overlap.py found
12 qualifier conflicts in 7,371 uniquely paired numbered records with
a qualifier column on both sides. Do not silently transfer qualifiers
from the older valley release to a municipal view missing that column.

Allowing whitespace around explicit slash separators then recovered one
additional civic and its source ID. The final valley panel contains 23,299
civic responses and 23,284 first-rank ID matches. The remaining municipal
fallback contains an uncertain suffix in the source. These figures measure
same-source matching and cannot establish independent residential accuracy.

## Monza, Lodi and Brescia (2026-12-30)

The civic panel contains 11,321 named Monza entries and 56,586 named,
numbered Lodi records with a municipal key. All queries omit CAP.
Every candidate is scored against the input snapshot. A point reused
from that snapshot can have near-zero error even if the public record
is stale or ambiguous. These results do not establish residential accuracy.

The cached national run at ccab423 took 173.336 s and produced 145,632,821
bytes before filtering. There were 63,651 first-rank ID matches and 5,790
inputs with multiple answers. On this panel, adding the unfiltered views
improved distances in 67,613 cases and worsened them in 294. The assignment
of 93 in parts of Lodi warrants a separate sensitivity test. Keep the
same denominator even when suspect numbers are withheld.

|Build|Rows|Civic %|Median m|Within 100 m %|Over 1 km %|
|---|---:|---:|---:|---:|---:|
|e819af2|67,907|0|529.29|4.0924|28.8439|
|ccab423|67,907|100|0.00|97.4892|0.1649|
|Source review and numeric streets|67,907|94.3084|0.00|97.7086|0.2135|

All three answered every query in the expected municipality. The final
index has 3,672,758 civic rows in 931 municipalities and uses 145,537,614
bytes. Its first answer recovered 62,995 source IDs on the complete
panel. Of the 3,865 withheld inputs, 3,696 now match a street and 169
fall back to the municipality. The 64,042 other inputs retained their
distances. The change reduced error for 2,021 rows and increased it for
1,844. On withheld rows alone, within 100 m rose from 61.4748% to
65.3299%, while over 1 km rose from 1.7594% to 2.6132%. The reason
to withhold is the risk of asserting a specific entrance for a potentially
ambiguous value. This decision can also suppress real civic numbers.

The separate Brescia control matched 1,385 of 1,387 street codes before
numeric-ending street retrieval and all 1,387 afterwards. All positions
and coordinate levels remained equal to the original ISTAT fallback.

## Romagna union releases (2026-12-30)

From cached inputs the national build took 260.166 seconds. It includes
4,353,782 source points and 3,759,936 indexed civic records in 943
municipalities. The SDB grew from 145,537,614 to 149,225,687 bytes.

The control uses the same 87,178 addresses without postal codes in both
runs. Each build answered every input in the expected municipality.
All distances improved. This is a same-source retrieval check. It cannot
measure the accuracy of the source coordinates or coverage of missing homes.

|Build|Civic %|Median m|Within 100 m %|Over 1 km %|
|---|---:|---:|---:|---:|
|4a1bfa8|0|2232.03|1.2996|72.6789|
|83307b0|100|0.00|100|0|

Four records share a lookup key. The top result recovered the exact
source identifier for 87,175 inputs, the top three for 87,177 and the
top five for all 87,178.

### Locality abbreviations in Romagna

Run `python bench/abbreviations.py` after creating the Romagna controls,
then `node_modules/.bin/tsx bench/run.ts abbr`, `python bench/score.py .cache/it-abbr.json`
and `python bench/romagna.py --verify --abbreviated`. Only the initial
locality type was abbreviated. With the same index, civic matches rose
from 0 to 4,873 of 4,873. Median error fell from 5,681.38 m to 0 m
(rounded), the share within 100 m rose from 0% to 100% and the share
over 1 km fell from 95.69% to 0%. All first results recovered the
source ID and municipality. These are same-source retrieval controls.

Replacing the literal spelling lost eight civic matches on the existing
10,000-input panel. Looking up both forms preserved all previous first
result distances on that panel and on 15,672 Piemonte development inputs.

## SDB read measurements, 2026-12-30

Local workerd, 50 warm single requests per panel, separate cold call and
one batch of 25. Versions use the same source snapshots. Compare 9b6f561
with municipality coverage and an 8 KiB compressed block target in SDB
0.22.0. See bench/README.md for the profile commands.

|Panel|Mean reads before → after|Mean bytes before → after|Mean CPU ms before → after|New p50 / p95 / p99 ms|New batch CPU ms|
|---|---:|---:|---:|---:|---:|
|Matching|3.34 → 3.60|86,869 → 21,578|22 → 11|25 / 55 / 98|160|
|Abbreviated localities|5.70 → 5.36|148,267 → 32,337|29.4 → 20.6|28 / 83 / 115|100|
|Piemonte development|1.94 → 2.34|66,623 → 11,627|21.2 → 7.4|21 / 46 / 59|80|

With 100 ms per simulated range read the new warm p50 / p95 / p99 values
were 223 / 242 / 261 ms for matching, 223 / 265 / 287 ms for abbreviations
and 118 / 219 / 225 ms for Piemonte. Cold requests took 648, 654 and
468 ms respectively. The compressed directory grew from 93,835 to 182,917
bytes when reducing the block target on the updated index. The total fell
from 149,262,529 to 145,390,384 bytes. More reads can increase batch costs.
Abbreviation p95 without added delay rose from 61 to 83 ms.

All profile requests returned HTTP 200. CPU and memory are process
measurements. Peak process high-water mark was 152,520 KiB across the
new runs, with a maximum sampled JS heap of 14,485,396 bytes. These
observations cannot demonstrate production isolate memory compliance.

Ordered regression checks found zero changed result lists in 117,723
requests. These comprised 15,672 Piemonte development inputs, 10,000
matching inputs, 4,873 abbreviated controls and 87,178 original Romagna
controls. The first three snapshots came from 9b6f561 and the original
Romagna snapshot from 83307b0. The abbreviated controls reuse a subset
of the original accesses. This total measures requests, not independent
locations. The comparison checked all fields in up to five ordered results.

## Expanded residential context in Piemonte

The two development panels contain 33,545 distinct address inputs from
orthophoto-derived point accesses. Of these, 9,131 fell in the selected
240 dense cells. The Regione Piemonte EDIFC extracts contained 71,923
distinct buildings. Within 5 m, 4,155 accesses had no building, 2,681
had several and 873 lacked the required use or construction status.
The remaining 1,422 were associated with 929 buildings in 125 municipalities.
The access point remains the reference coordinate. Building use is an
inference and the different rows below overlap.

|Development group|Inputs|Median m|Within 100 m %|Over 1 km %|
|---|---:|---:|---:|---:|
|All associated accesses|1,422|435.91|7.0323|25.9494|
|Inside or on footprint|81|432.57|4.9383|16.0494|
|Outside footprint, within 5 m|1,341|436.85|7.1588|26.5474|
|One access per building|929|431.73|6.3509|25.7266|

Every associated access received a result in the correct municipality.
None reached civic precision. Only 14 were linked to rural buildings
and 41 to terraced houses. This sample overrepresents dense areas and
does not establish national residential or apartment accuracy. The
additional EDIFC files are evaluation-only. See bench/README.md for the
selection procedure and the independent access provenance requirements.

### Municipal civic controls, 2026-12-30

The Palermo and Parma additions raise the national index to 3,960,705
civic observations in 945 municipalities. The cached build took 282.619 s
and increased the SDB size from 145,390,384 to 152,926,849 bytes.
No ordered candidate list changed on the 15,672 Piemonte development,
10,000 existing matching or 4,873 Romagna abbreviation controls.

All 35,742 Parma primary inputs and all 15,637 overlapping municipal
word-order variants recovered the exact first source identifier. Before
adding these records neither panel reached civic precision. Reverse
checks found one grid record per source access in both cities.

Of the new Parma and Palermo points, 52 and 615 respectively were outside
the generalized municipality polygon. Five and 117 respectively were
more than 100 m beyond it. The source municipality is retained. A polygon
discrepancy alone cannot establish a point error.

### Five-digit civic numbers

In the 165,027 Palermo inputs, all 31 previous street-level fallbacks
contained a five-digit civic. Retaining that number before the municipality
separator recovered all 31 IDs. No other first-result error changed there.
All inputs now reach civic level. The correct source access is first
for 164,805 inputs and in the first three for all 165,027. Identical
labels account for the remaining 222 first-choice discrepancies, including
203 over 1 km. The share within 100 m is 99.8661%. These are retrieval
results on the indexed register.

The strict regression comparison flagged one ordered-list change on the
10,000 existing matching controls. A Tuscany input changed from a street
to its original access. There were no other changes across both Parma
panels, Piemonte development, Romagna abbreviations and matching controls.

### Palermo district names

Of 165,027 accesses, 929 carry a LOCALITA in one of 22 recorded
localities. Test the explicit district between the civic and town, using
commas. In 422 of these inputs the same street and civic would identify
several accesses without the locality. On the 929 district-qualified
inputs, the first source ID match count rose from 0 to 929. Median error
fell from 1,732.82 m to 0 m at report precision. Distances improved in
905 cases and stayed the same in 24. The SDB size increased by 7,496
bytes to 152,934,345 bytes. There is no district-based improvement claim
for inputs without the district or for independent residential data.

Compared with 9719088, all returned candidate lists and their ordering
were unchanged on 246,951 requests across six existing panels. These
include the unqualified Palermo records, both Parma forms, matching
controls, abbreviated locality controls and Piemonte development data.
Local workerd on 50 explicit district inputs gave warm p50 / p95 / p99
of 23 / 44 / 79 ms and 225 / 253 / 331 ms with 100 ms added to each
read. Mean process CPU was 14.8 and 16.8 ms, respectively, with four
reads and 23,323 bytes per request on average.

### Municipal access controls and Genova street identities

On 30 December 2026 the cached build took 308.831 seconds. The index
grew from 152,934,345 to 159,046,276 bytes. It contains 4,114,148 civic
observations in 948 of 7,896 municipalities. Two more municipalities
have street names without civic geometry. See the municipal controls
in [the protocol](bench/README.md#municipal-controls).

|Same-register input|Rows|Previous median error among answers|Previous within 100 m, all inputs|New first source ID matches|
|---|---:|---:|---:|---:|
|Padova|56,898|2,466.58 m|0.1722%|56,898|
|Rimini|48,488|2,419.15 m|0.4805%|48,488|
|Reggio nell'Emilia|48,057|2,852.56 m|0.3080%|48,057|
|Reggio Emilia, short form|48,057|227,933.56 m|0%|48,057|
|Reggio Emilia, CAP in place of town|48,057|No answers|0%|48,057|

All five panels previously returned zero civic matches. The last two
reuse the Reggio rows. After ingestion all 153,443 distinct records
return their own point first, including 6,789 numeric subnumbers.
These measurements test retrieval and cannot validate the coordinates
themselves. There is one reverse grid entry per source ID. Two Rimini
records share a position. The generalized ISTAT boundary excludes
415 Padova, 51 Rimini and 216 Reggio points.

The earlier short form resolved to the distant municipality of Re
because its name matches the province abbreviation RE. The publisher's
name now resolves to the correct municipality. A separate typo test
across all 42 municipalities in that province changed 42 wrong answers
to misses. All 42 correctly spelled controls and four short-name
controls still identified the expected municipality.

The Genova register initially recovered 4,000 of 4,002 street codes.
Retaining ordinals and slash-separated dates as possible components of
the name recovered the remaining two. All 4,002 first results have
locality precision. No street distance score is available.

Local workerd on the statistical-name Reggio panel, 50 warm singles
per condition and one batch of 25. The baseline returned municipality
positions. The new index also reads the civic keys. The injected delay
applies to each simulated object read.

|Build and delay|First / second ms|p50 / p95 / p99 ms|Mean CPU ms|Batch CPU ms|Reads / bytes / waves|
|---|---|---|---:|---:|---|
|Previous, 0 ms|181 / 33|17 / 35 / 93|11.2|40|3 / 19,406 / 1.02|
|Current, 0 ms|173 / 36|19 / 41 / 59|13.4|120|5 / 28,639 / 2|
|Previous, 100 ms|418 / 135|120 / 147 / 200|15.2|60|3 / 19,406 / 1|
|Current, 100 ms|542 / 238|231 / 313 / 396|25.8|100|5 / 28,639 / 2|

There were no HTTP errors. The largest sampled heap in the new runs
was 11,478,516 bytes. The process high-water mark reached 147,796 KiB.
The process includes the runtime and the heap omits other allocations.
Neither establishes compliance with the production isolate memory limit.
CPU values are process counters. These small samples do not establish
national latency or production costs.

### Boundary resolution check

Against ISTAT's detailed edition for the same date, the count outside
the assigned municipality changed from 682 to 180 of the 153,443 points.
Of those, 136 were outside both editions and 44 only the detailed one.
The count more than 100 m outside dropped from 126 to zero. The maximum
remaining distances were 54.42 m in Padova, 66.01 m in Reggio and
20.75 m in Rimini. Retain the municipal assignment supplied with the
register. Polygon agreement is a consistency check and cannot establish
entrance accuracy.

The four existing panels retained identical ordered candidates across
the register addition and parser changes. The 15,672 Piemonte development
inputs still had no civic answers, 606.78 m median error, 5.9788% within
100 m and 32.9632% beyond 1 km. The new municipalities do not cover this
panel. The remaining controls comprise 10,000 matching, 4,873 abbreviation
and 929 district inputs. Replaying these four and the five point panels
after the parser changes preserved all 281,031 ordered candidate lists.

### Trento and Messina entrance controls

On 30 December 2026, adding 26,387 Trento main entrances and 8,358
Messina survey points brought the searchable total to 4,148,893
observations in 950 municipalities across seven regions. All 7,896
municipalities have representative positions. A municipality with
one observed number counts as covered here.

The SDB grew from 159,046,276 to 160,555,982 bytes for the point
addition, then to 160,838,059 bytes with the district keys and square
aliases. The two cached builds took 415.590 and 255.967 seconds under
different local load. The difference does not measure an optimization.

* The 13,902 secondary entrances in Trento are a median 14.08 m and
  p95 69.65 m from the corresponding main door. For 341 the separation
  exceeds 100 m. The maximum is 455.74 m.
* In Messina, 20 repeated labels account for 45 survey records. There
  are 18 pairs, one triple and one group of six. The largest separation
  between records with the same label is 127.89 m.
* The reverse grid contains each selected source ID exactly once. Five
  Trento points lie outside generalized ISTAT boundaries. All selected
  points in both cities lie inside the detailed polygons. This does
  not establish entrance accuracy.

These are same-source controls. They cannot establish residential
accuracy or rank systems on independent Italian addresses. The test
inputs and control settings are described in the
[evaluation protocol](bench/README.md#entrance-panels).

#### Number and street retrieval

In the Trento no-CAP and CAP-only panels, the initial build matched
26,364 of 26,387 IDs first. All 23 misses used abbreviated square names.
Expanding the same prefix at build time recovered all 23 in both panels.
On all 856 P.ZZA observations in the national index, the literal and
expanded panels each went from zero first-place ID matches to 843.
All 856 were within the top three. The remaining first-place discrepancies
were in Sicilia CTN. The share within 100 m rose from 0.2336% to 99.2991%.
The existing 10,000 matching inputs had one closer result. The other
9,999 candidate lists and the Piemonte, abbreviation and Palermo district
controls were unchanged.

Messina returned 8,333 of 8,358 source IDs first, 8,355 in the top
three and 8,357 in the top five. The one result outside the top five
belongs to the six-record group. Within the limit, no expected candidate
was missing. The first answer was within 100 m for 99.988% of inputs.

For the 14,356 Trento main doors outside the central district, adding
the published district to the input initially gave zero correct first
IDs. District keys recovered 13,645. The remaining 711 contained numeric
qualifiers before a single-word district. Checking the complete district
key before rejecting an apparent number conflict recovered all 711.
The final change preserved the ordered candidates of 97,318 other
inputs across ten panels, including reused controls.

#### Addok 1.3.2 with municipal points

The [two-city experiment](bench/README.md#two-city-addok-control) used
1,000 rows per panel. Both Trento panels reuse the same IDs.
All runs returned an answer in the correct municipality for every query
in the final comparison. The unmodified Addok parser returned no civic
matches on these street-first inputs. Both adapted configurations and
the Italian SDB returned civic matches on every sampled input.

|Percentage within 100 m|Messina|Trento|Trento CAP only|
|---|---:|---:|---:|
|Addok defaults|42.0|57.9|58.3|
|Addok with number first and compact qualifiers|100|99.7|99.7|
|Addok with number first and preserved qualifier boundaries|99.9|100|100|
|Italian SDB|100|100|100|

For the compact adapter, four Trento subnumbers mapped to a different
integer civic sharing the concatenated digits. Three were more than
100 m away. All four discrepancies disappeared when the adapter preserved
the slash boundary in both index and query. The one Messina difference
at 100 m involved two points with identical address text. An alternative
ordering of these records could change the result. This comparison
cannot establish overall superiority.

#### Local workerd profile

For 50 warm single lookups on the no-CAP Trento panel, plus one batch
of 25, the updated index gave the following results. The local harness
uses simulated object reads. CPU and process high-water marks include
runtime overhead.

|Delay per read|First / second ms|p50 / p95 / p99 ms|Mean CPU ms|Batch CPU ms|Mean reads / bytes / waves|
|---|---|---|---:|---:|---|
|0 ms|254 / 38|22 / 42 / 116|17|80|4.02 / 23,927 / 2|
|100 ms|559 / 242|223 / 251 / 296|16|100|4.02 / 23,927 / 2|

The peak sampled heap was 11,179,116 bytes, process high-water mark
149,420 KiB, and HTTP failures zero. The 13.8 ms CPU target was missed.
The production isolate memory limit remains unverified.

### Piemonte locality fallback, 30 December 2026

The [development comparison](bench/README.md#piemonte-locality-fallback)
used the same nationwide index before and after. No Piemonte access
records or reference coordinates entered the index. The two large
panels informed the choice of rules. The 52 additional development
inputs in previously unseen municipalities had no changes. The
confirmation split remained closed.

|Panel|Inputs|Closer / farther|Median m|Within 100 m|Over 1 km|
|---|---:|---:|---:|---:|---:|
|Initial development|15,672|153 / 3|606.78 → 593.39|5.9788 → 6.2021%|32.9632 → 32.2231%|
|Additional accesses in previously observed municipalities|17,873|166 / 2|600.89 → 589.95|6.0035 → 6.2888%|31.9197 → 31.1699%|

Both panels retained 100% response and municipality agreement and
zero civic matches. The five losses were all on Strada queries. The
largest additional error was 42.33 m. No input newly exceeded 1 km
or lost a result within 100 m. A diagnostic applying the same inference
to Via would have made 218 distances worse, so it was excluded.

For the 1,422 accesses associated with a single residential building
within 5 m, median error fell from 435.91 to 426.16 m and the share
over 1 km from 25.9494% to 25.3165%. The share within 100 m stayed at
7.0323%. Using one access per building (929) gave 431.73 to 418.56 m,
25.7266% to 24.8654% over 1 km and 6.3509% within 100 m both times.
These dense cells do not represent all homes. Ordered candidates
were unchanged on 60,638 inputs across the practical, matching,
abbreviation, Palermo district and Trento district controls.

Local workerd on 50 warm initial-panel queries with no added delay
gave p50/p95/p99 of 25/36/45 ms, previously 18/37/40 ms. Mean CPU
rose from 9.4 to 13.6 ms and mean reads from 2.34 to 2.48. With
100 ms per simulated read the new percentiles were 128/233/237 ms.
The national index stayed at 160,838,059 bytes.
