# Street names on numbered road sides

This optional US build uses [Census TIGER/Line 2026 FEATNAMES](https://www2.census.gov/geo/tiger/TIGER2026/FEATNAMES/) alongside the matching ADDRFEAT release and USDOT NAD r24. Credit the U.S. Census Bureau, USDOT and the point provider. The Census Bureau does not endorse these results.

The trial requires the existing state point and road inputs. From this directory, with the dbt, Python and SDB environments set up, run one state at a time.

```sh
HOLDOUT=names TIGER_NAMES=34001,34009,34011,34033 bash scripts/index.sh NJ
HOLDOUT=names TIGER_NAMES=30029,30035,30041,30053,30073,30099 bash scripts/index.sh MT
```

Each list selects counties for extra street names. Leave ROAD_CODES unset to retain statewide road competition. For an isolated subset with prefiltered inputs, TIGER_NAMES=1 requests names for every selected road county. Only reviewed county archives in scripts/feature_names.json are accepted. Stage downloads in .cache and reserve space for temporary files. Use the trial in its own working directory since HOLDOUT builds share public/withheld.

A point can acquire an extra search key when its ZIP, numeric house number, parity and street agree with one of the names on the same numbered road side. The link uses county and TLID on the two Census tables. It accepts spaces for hyphens in names and skips targets with hyphenated numbers. The original address remains the display label. An existing point key in the ZIP blocks an alias, as do multiple source point IDs competing for the alias. This adds ordinary point rows to the existing SDB. The default build and Worker are unchanged.

The evidence identifier appends `|TIGER2026:<county>:<TLID and side>:<LINEARID>` to the original point ID. The side and name identify the supporting Census records. A shared range cannot establish that the point is on that segment. ZIPs may cross county lines, and different roads may have overlapping ranges. Evaluate new regions separately, including omitted ZIPs, before rolling this out.
