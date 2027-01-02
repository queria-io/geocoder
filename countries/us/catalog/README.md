# Florida catalog build

This optional review build uses Queria DuckLake inputs and the existing US
street, address and SDB models. It leaves the normal staging directory and
deployed indexes alone. Keep all inputs and output private. The upstream
review snapshots are not cleared for redistribution.

Install the dependencies in countries/us/requirements.txt and run npm ci
in countries/us. Use a shell with a read token for the private datasets in
DBT_ENV_SECRET_QUERIA_TOKEN. Provide absolute paths to local, immutable
DuckLake SQLite metadata files from the three Queria releases below.
The profile reads the corresponding table files over HTTPS. Keep the
catalogs outside version control. Never use a mutable database mid-build.

| Environment variable | Queria input | Florida selection |
| --- | --- | ---: |
| UPSTREAM_US_CENSUS | us_census.tiger.address_ranges, TIGER/Line 2026 | 1,950,081 sides in 67 counties |
| UPSTREAM_US_TRANSPORTATION | us_transportation.nad.points 1.1.0 | 42,595 points |
| UPSTREAM_FLORIDAREVENUE | floridarevenue.pto.parcel_points 1.0.0 | 1,575,188 parcel centers in 14 counties |

Run from countries/us with all four variables set.

```sh
python catalog/build.py
```

The command prints a fresh directory under .cache. Its public/withheld/FL/data
is for local evaluation only. A new build does not replace the previous one.
Clean up old review directories when no longer needed.

The source models preserve multiple ranges per side. Road IDs are edge ID
plus side for compatibility with the resolver. To trace a specific input
row, use county_code, source_record and side in the original Census table.
Parcel centers retain their provider and parcel precision. The two point
counts are before the usual address deduplication. By default, no inference of buildings
or postal cities is added here. Verify release identifiers separately, since
the count and null checks cannot detect a same-size revision.

For a release update, compare the three inputs and review catalog/verify.py
before changing expected totals. The default local dbt target disables both
catalog models. This path does not build the separate nationwide area index.

## Compare with the combined Florida snapshot

Run `python catalog/build.py --with-hillsborough` with the same inputs and a
reviewed `.cache/sites-hillsborough.parquet` from `scripts/open_points.py`.
This option checks the pinned file digest, verifies road coverage, and
rejects overlapping parcel coverage before appending 316,501 site points.
It enables the same ZIP majority hint for missing parcel cities as
`scripts/pto.sh pinned hillsborough`. The default build keeps the three
catalogs alone. Both paths use the existing resolver.

The supplemental input is from [Hillsborough County, FL](https://www.arcgis.com/home/item.html?id=7ad3f1a08f634f859d649b59b3304d93),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), filtered and normalized.
Review any new release before updating the pinned digest. Preserve the credit
and the parcel precision level in downstream output. Keep the combined
review snapshot private under the same restrictions as the base build.

Run `python -m unittest catalog.test_verify` from countries/us to test the
merge, overlap, missing road coverage and changed input checks.
