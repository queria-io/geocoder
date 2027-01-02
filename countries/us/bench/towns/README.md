# Wisconsin town boundary trial

When the input names a civil town, a point or complete road line inside a single town can provide locality evidence. The build derives the label from the Census subdivision name and legal type. It preserves the source ZIP and never assigns a ZIP from a polygon. The resolver compares the full label including “Town of”. Existing ZIP checks for site intervals and alternate route names still apply.

## Build

Use the US project environment with dbt-duckdb, Shapely 2, pyshp and the pinned SDB package. Start from the same NAD, ADDRFEAT, grid and state inputs and WI/RWI road partitions used in the regional build. Supply the [2026 Wisconsin county subdivisions archive](https://www2.census.gov/geo/tiger/TIGER2026/COUSUB/tl_2026_55_cousub.zip) from the US Census Bureau. The snapshot tested has SHA-256 `65e52b6f89b0e487bf774859486c5d257a98a8f51c84e3c1356c3422d71a4a15`.

From countries/us, choose a fresh output directory.

```sh
TOWN_OUTPUT="$(mktemp -d)" bash bench/towns/build.sh /path/to/tl_2026_55_cousub.zip 55049 55103 55107 55123
python bench/towns/test_prepare.py
node --import tsx --test bench/towns.test.ts
```

The isolated build writes WI, RWI and GX. Use them together with the existing national catalog, geography and road vocabulary. Only the selected counties receive additional evidence. SDB reads include the label and subdivision GEOID in the existing payload. No polygon lookup is required at request time. The trial uses object payloads and the default deployment does not enable it.

## Limits

An entire line must be within the subdivision. A town name can recur elsewhere in the state. No boundary proves delivery eligibility, and this trial cannot supply house numbers missing from both address points and street ranges. Use the original data vintage with each comparison.

## Optional Wisconsin grid range trials

From countries/us, with the inputs above, run one profile in a fresh directory.

```sh
GRID_SUPPLEMENT=routes TOWN_OUTPUT="$(mktemp -d)" bash bench/towns/build.sh /path/to/tl_2026_55_cousub.zip 55049 55103 55107 55123
python -m unittest discover -s bench/towns
node --import tsx --test bench/grid_supplement.test.ts
```

- The default is `off`. The `routes` profile indexes existing 2026 TIGER/Line county highway and county road sides under a second spelling (`CR` plus a one- or two-letter route). Skip a key already present for that ZIP and grid axis among the selected counties. The second key retains the street, ZIP, range, geometry and TLID with its side. It is a spelling convention, not a new official road name.
- For a separate research run, set `GRID_SUPPLEMENT=history`. This includes routes and downloads the [Census Bureau TIGER/Line](https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html) ADDRFEAT archives pinned in archives.json for 2022–2025. Only the four reviewed counties are supported. An older range must repeat across consecutive releases and overlap a current side with matching county, TLID, side, street, ZIP, grid prefix, parity and direction. Subtract occupied numbers within the selected counties and omit conflicting proposals. Line fractions approximate the old interval on current geometry. Historical coverage can be obsolete.
- Supplemental IDs carry the source years, `route` or `range`, and the original TLID and side. The Worker accepts a supplemental side only for a covered number without a retrieved address point. Results remain interpolations. The trials add entries to GX without adding another SDB read or changing other regions' formats.
