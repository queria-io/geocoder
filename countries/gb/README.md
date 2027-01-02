# Experimental UK forward geocoder

The Worker searches 38,082 residential and non-residential property points in the former Copeland district of England and 60,248 numbered listed features across the four UK countries. These are source records. Some properties may appear in both registers. Coverage is selective. For other premises in England, Scotland and Wales it can return a postcode representative point. Northern Ireland has no postcode fallback. See [evidence](RESEARCH.md), [design](DESIGN.md) and [evaluation](BENCHMARK.md). See [street and site coverage](STREETS.md) for postcode-free searches. See [council label lookup](REGISTERS.md) for the additional 4,237 keys.
See [planning records](PLANNING.md) for 20,679 additional exact labels in England.
See [housing and estimates](HOUSING.md) for Highland property points, Scottish short-term lets, Copeland house names, unit matching and road interpolation.
See [council assets and completion sites](ESTATES.md) for Bristol, Nottingham and East Suffolk.

Use Node 24, Python 3.12 and GDAL with ogr2ogr plus Poppler pdftotext on Linux. Install the shared Worker dependencies with its frozen pnpm lockfile. From this directory run

```sh
npm ci
python -m pip install duckdb==2.0.1 pyproj==3.8.0 shapely==2.2.0 numpy==2.6.0 pyarrow==27.0.0 beautifulsoup4==4.15.0 openpyxl==3.1.5
bash scripts/snapshot.sh
npm test
../../worker/node_modules/.bin/tsc -p .
python bench/panel.py
node --import tsx bench/panel.mjs
node --import tsx bench/designations.mjs
node --import tsx bench/roundtrip.mjs
node --import tsx bench/register.mjs
node --import tsx bench/register.mjs --names
node --import tsx bench/outlines.mjs
node bench/worker.mjs
```

The snapshot command accepts a local ZIP path. Otherwise it downloads [Open Postcode Geo](https://www.getthedata.com/open-postcode-geo) and checks its SHA-256. A changed download requires reviewing the license, schema, hash, version and counts before updating the pins. Keep the original ZIP. The distributor does not promise a historical URL. The version is the CSV member date. The page mentions an older directory vintage. Confirm the original vintage before release.

Keep .cache private. Each area has a Parquet and digest. UNASSIGNED holds missing area labels. The source table retains terminated records. Verify the live counts in .cache/coverage.csv. Rebuild the generated client and metadata with the index. Use an isolated INDEX binding with public/data mirrored at gb/data. Never point at another snapshot.

Use GET /v1/forward with address, POST /v1/forward/batch with a JSON addresses array (1–25), GET /v1/reverse with latitude and longitude, or GET /v1/autocomplete with a postcode prefix in address and optional limit (1–20). Pass include=codes for the unit. The source has no council code. For forward search, use a primary number and street followed by comma-separated locality fields and a unit postcode. Without a code use a number and street, a comma and one exact locality where the source provides one. Northern Ireland supports only this second form. A BT code alone is unsupported. Reverse and autocomplete currently return postal units only. The 25-row batch bound limits concurrent reads and result growth.

The designation build uses the pinned files in scripts/listings.py. Preserve the original files privately under .cache/designations. For a source that has refused access, stop requests and use a previously reviewed archive. A changed file stops the build. Review the new license, retrieval date, counts, digests and attribution before repinning. Propagate both source and postcode_source when displaying a result. Never publish the local test configuration without an authentication binding.

Derived from the ONS Postcode Directory under the [published terms](https://www.ons.gov.uk/methodology/geography/licences). Include these acknowledgments with results for the 2026 snapshot.

- Contains OS data © Crown copyright and database right 2026
- Contains Royal Mail data © Royal Mail copyright and database right 2026
- Contains National Statistics data © Crown copyright and database right 2026

## Property points

Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Copeland Borough Council. The council register was last edited in April 2023. The property identifier follows LLPG/ in source.record. With include=codes, codes.uprn returns it as a string for register hits. A postcode alone cannot supply a UPRN. See the linked building outlines below for additional council identifiers.

For named properties or units, use the complete comma-separated council label followed by the street town. The Worker also accepts an unambiguous multi-word building name followed by its street town on the selected snapshot. Examples with fictional labels are `Flat 2, Orchard House, Example Road, Sampleton` and `Orchard House, Sampleton`. The match_level value premise denotes a register label. The evidence value register_name_locality identifies the shorter, less specific route. It does not establish nationwide uniqueness. Treat these as candidates and check the source before linking records. The coordinates_level value property means a council property point. No positional accuracy or present occupancy is implied.

## Listed feature acknowledgments

- © Historic England 2026. Contains Ordnance Survey data © Crown copyright and database right 2026. The Historic England GIS Data contained in this material was obtained on 2026-12-29. The most publicly available up to date Historic England GIS Data can be obtained from HistoricEngland.org.uk.
- Contains Historic Environment Scotland and Ordnance Survey data © Historic Environment Scotland - Scottish Charity No. SC045925 © Crown copyright and database right 2026
- Designated Historic Asset GIS Data, The Welsh Historic Environment Service (Cadw), 2026-12-29, licensed under the [Open Government Licence](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
- Contains public sector information licensed under the [Open Government Licence v2.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/2/). Department for Communities, Northern Ireland via OpenDataNI.

## Local release checks

Bundle with `node_modules/.bin/esbuild src/index.ts --bundle --format=esm --platform=browser --outfile=.cache/worker.mjs`. Run `node bench/r2.mjs` after generating the panel. For private address performance runs supply GB_DEV_PANEL as a path to a development JSONL file with at least 3,000 addresses. The performance harness checks request order and response shape for these inputs. Grade coordinates separately.

Rebuild from the same archives and compare every manifest, SST and index digest. Stage under an isolated versioned prefix, verify ranged reads and bind the matching Worker bundle and metadata together. Preserve the previous complete set for rollback. Do not use a remote bucket in the local tests. Before any public release, resolve the source vintage, access terms, production authentication, real storage performance and address coverage gaps described above.

## Register input with additional components

A recorded primary range such as `12-14 Sample Street, Sampleton` is a single premise. Enter the complete range with the hyphen, street and town. Individual numbers within the range cannot resolve to the range.

For a single number and street with two comma-separated locality names and no postcode, the Worker first checks the full register label. If that fails, one of the localities can select a unique council point. The response flags this with `number_street_one_of_two_localities`. Check the unmatched locality before accepting this candidate. Omit these candidates where all components must be verified.

## Settlement names and outline identifiers

The English designation lookup now accepts a number, street and a unique built-up area name. For example, the fictional inputs `12 Sample Road, Sampleton` and `12, Sample Road, Sampleton` are equivalent. A built-up area is a statistical settlement, and may differ from the postal town. The response includes `locality_source` for inferred names. Where the match relies on that name the evidence is `number_street_built_up_area`. Full postcodes retain the existing distance check.

For 295 numbered features, `include=codes` can return a council-linked UPRN alongside `uprn_source`. The coordinate remains the Historic England feature point. The identifier is not proof that a specific flat, household or entrance is at that point. The export of all linked titles is a separate reference index. Do not count it as household coverage.

### Additional credits

- [ONS Built Up Areas December 2024, England and Wales, V2](https://www.arcgis.com/home/item.html?id=8d5b9097972c41a2b3d84e2a10c9c8dc), English records only. Contains OS data © Crown copyright and database right 2026. Contains National Statistics data © Crown copyright and database right 2026. [Terms](https://www.ons.gov.uk/methodology/geography/licences).
- [Dartford](https://www.arcgis.com/home/item.html?id=3d87ee6650bb486281937828950ff9b8). ©Dartford Borough Council 2026. ©Ordnance Survey AC0000809511 ©Geoplace ©Historic England. Open Government Licence v3.0.
- [Cotswold](https://www.arcgis.com/home/item.html?id=03d2b15ed5e94c79bf15f33a9ac5148d). ©Cotswold District Council. Open Government Licence v3.0.
- [Horsham](https://www.arcgis.com/home/item.html?id=b68e0e1fd0b945f2b7eba2c8ef3acdc2). Horsham District Council. Open Government Licence. Contains OS data © Crown copyright and database right, 2026.
