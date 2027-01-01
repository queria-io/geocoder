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
