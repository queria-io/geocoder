# US geocoder

This experimental Worker runs separately from the Japanese Worker. It accepts US street addresses and returns coordinates, match depth and row-level evidence. Check the [benchmark](BENCHMARK.md) before relying on it. A successful response can contain only a statistical area or no results.

## Run locally

Use Node 24, pnpm, Python 3.13, Bash and flock. From this directory run the following commands.

```sh
pnpm --dir ../../worker install --frozen-lockfile
npm ci
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
bash scripts/build.sh
node bench/local.mjs us 0
```

The build downloads public data, streams the national ZIP into projected Parquet, processes one county at a time and compiles regional dbt models into SDB indexes. It can run for hours. Use a fresh workspace for a full refresh. A rerun in the same workspace resumes from existing files. The archive, model schema and URLs are version-specific. Review source terms and update pins before changing vintages. Provide the private staging variables only if you intend to write checkpoints. Unset them for a disk-only build. See [DESIGN.md](DESIGN.md) for resource limits.

Use the same server with `100` as the last argument to add 100 ms to each local object read. It runs workerd through Miniflare and uses the local index directory. It neither provisions storage nor deploys a Worker.

## API

```sh
curl -G http://127.0.0.1:8799/v1/forward \
  --data-urlencode 'address=1200 New Jersey Avenue SE, Washington, DC 20590' \
  --data-urlencode 'include=codes'
curl http://127.0.0.1:8799/v1/forward/batch \
  -H 'Content-Type: application/json' \
  -d '{"addresses":["Washington, DC","San Juan, PR"]}'
curl 'http://127.0.0.1:8799/v1/reverse?latitude=38.8759&longitude=-77.0033&include=codes'
curl -G http://127.0.0.1:8799/v1/autocomplete --data-urlencode 'address=New Jersey Ave, DC'
```

- Forward and batch accept `fallback=area` for wider street or area results after a failed physical search. By default, a street approximation requires a compact local extent. Postal-only and locality queries can still return coarse results.
- Forward accepts `address`, `limit` (1–20, default 1) and optional `include=codes`. It returns `address`, `results`, `ambiguous` and `source`. Batch preserves order and accepts 1–25 addresses per request. GET batch accepts repeated `address` parameters. POST accepts `addresses` in JSON.
- Each forward candidate includes `matched_address`, `latitude`, `longitude`, `match_level`, `coordinates_level` and `evidence`. A house number can resolve to an address point or an interpolated street position. Unit text alone cannot identify a particular suite. A street-only result uses a representative road side within the ZIP, preferring the closest number interval when known. It never confirms a house number. Range evidence uses the TIGER TLID plus side. Intersection evidence lists both sides. A place or ZCTA ID refers to a Gazetteer row.
- Reverse resolves county and place boundaries at the input coordinates. An offshore point may have no match. Codes describe the returned position. They can include state, county and place GEOIDs, a recorded ZIP or a statistical ZCTA. Unavailable fields are omitted.
- Autocomplete defaults to 10 items and accepts up to 20. Street suggestions require three characters of street text to bound prefix reads. A street suggestion can echo an unverified house number. Check `match_level` and use forward to confirm the number.
- Treat ambiguity as a request for additional locality information. Search can only expose candidates in the available sources. Rural delivery, military mail and PO boxes do not locate buildings. The service does not validate deliverability.

## Verification

```sh
../../worker/node_modules/.bin/tsc -p tsconfig.json
node_modules/.bin/tsx --test bench/*.test.ts
node bench/smoke.mjs
```

## Data and attribution

Display the response attribution when redistributing results. Respect state statutes restricting use as a mailing list. Do not imply government endorsement.

- U.S. Department of Transportation, [National Address Database](https://www.transportation.gov/mission/open/gis/national-address-database/national-address-database-nad-disclaimer), release 24. Evidence includes the source row and contributing provider where available.
- U.S. Census Bureau, [TIGER/Line 2026](https://www2.census.gov/geo/tiger/TIGER2026/) and [2025 Gazetteer](https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2025_Gazetteer/). ZIP Code Tabulation Areas are statistical geography.
- County of Los Angeles. 2026. [Address Points](https://www.arcgis.com/home/item.html?id=ed1937ab15214b5d937ef4fe4cb55f44) [dataset]. Enterprise GIS Repository. Accessed December 29, 2026. [Terms of use](https://egis-lacounty.hub.arcgis.com/pages/terms-of-use). IDs use the LA prefix.
- EPA facility records are evaluation inputs only. Raw records, address lists and generated indexes stay outside version control.

## Recover a staged build

With access to the private work bucket, use `python scripts/resume.py --data` to recover projected address and road inputs. Use `python scripts/resume.py` to restore compiled manifests and blocks into a fresh directory. Supply region names to select a subset. Run `python scripts/inputs.py --places` and `python scripts/prepare.py` to restore reference inputs after recovering projections. To audit a full staged build, restore the county listing using `python scripts/roads.py all` and run `python scripts/audit.py`. It checks the distribution listing against county inputs and index receipts and verifies local manifest revisions and sizes. Use the resulting .cache/regions.txt for REGIONS. A full distribution listing does not imply address ranges exist on every street.

## Partial distributions

The default build expects all listed county archives. If a file is unavailable, stop requests for that file and document the gap. To reproduce the December 29 snapshot in a clean directory, use the following command.

```sh
UNAVAILABLE_COUNTIES=30005 bash scripts/build.sh
```

This excludes one county archive and retains national address points. The same variable must be set for any explicit audit or county recovery. The audit requires the rest of the distribution to be present. A denial from a publisher pauses further access. Investigate it before refreshing. The source server can revise content at the same URL. Preserve the original projected inputs to reproduce an older snapshot.

## Deployment checklist

1. Finish the coverage audit, preserve the input hashes and manifest revisions and run endpoint smoke tests. Use a clean index directory when promoting revisions.
2. Copy only the selected public/sdb tree to an empty, private delivery bucket. Keep its paths relative to public/sdb. Check lengths and content digests before switching bindings. Do not expose the working bucket or evaluation data.
3. Bundle src/index.ts as a separate module Worker with the dependencies above. Bind the delivery bucket as INDEX and the authorization service as KEYS. Set REGIONS to the audited list. Without KEYS the development middleware allows unchecked requests.
4. Check unauthenticated denial, authenticated GET and POST behavior, batch metering and Range support on the isolated deployment. Compare identical workloads from both coasts, including cold requests, 25-address batches and concurrent traffic. Check the actual CPU and memory limits before any release.
5. Keep the previous Worker and complete index version together for rollback. Change traffic only after the deployment and release decisions have been approved.

For lists of residential addresses, preserve the ZIP or ZIP+4 when available. Route `ambiguous: true` results to review before using a single point. You can request additional candidates with `limit`. A parity-specific range estimates a position 23 to 37 m to the indicated side of the road based on segment length. It remains an interpolation. See [residential evaluation and limitations](RESIDENTIAL.md).

### Experimental rural interpolation

A separate build can use dwelling locations as a hint for road interpolation. Prepare the normal state road and point inputs first. The following example fetches building and block data, projects one county at a time, runs dbt and builds a full Michigan SDB in `public/rural/MI`. It leaves the regular SDB and its receipts in place. Use a fresh cache to refresh the source vintage. The pilot uses the same optional staging credentials as the other projections.

```sh
bash scripts/rural.sh MI 26093 26099 26115 26125 26147 26161 26163
RURAL_REGION=MI node bench/local.mjs us 100
PYTHONPATH=scripts python bench/rural_test.py
```

Use only with `RURAL_REGION` set to a state with a complete pilot index. A dwelling is not proof of a particular street number. The response retains the road ID and the `interpolated` coordinate level. For adjusted estimates, preserve `evidence.support` with the result when redistributing it.

Building data adapted from [USA Structures](https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24), September 13, 2026, Oak Ridge National Laboratory and FEMA Geospatial Response Office, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The pilot filters residential locations, associates them with road sides and averages coordinates. The support record identifies the building, image, license and modification. Rural classification uses [Census TIGER/Line 2025 tabulation blocks](https://www2.census.gov/geo/tiger/TIGER2025/TABBLOCK20/).

### Oakland County parcel pilot

With the Michigan inputs prepared as above, run this in a fresh working cache for a new vintage.

```sh
OAKLAND_PARCELS=1 bash scripts/rural.sh MI 26093 26099 26115 26125 26147 26161 26163
PYTHONPATH=scripts python bench/oakland_test.py
RURAL_REGION=MI node bench/local.mjs us 100
```

This replaces the **pilot** output. To compare two builds, move the first `public/rural/MI` to `public/preparcel/MI` before building the second. Set `RURAL_ROOT=public/preparcel` with `RURAL_REGION=MI` for the first build in the local or direct benchmark.

[Oakland County, Michigan, OC Site Address](https://www.arcgis.com/home/item.html?id=32a0c4826b8f44bd9a33712320626ef3) supplies approximate parcel centers under its Open Data Terms of Use Agreement. Check the terms on refresh. A numbered address can have `match_level: "house_number"` with `coordinates_level: "parcel"`. The point may be far from the dwelling, especially on a large lot. Preserve the source and the snapshot-specific `OC:` record ID.

### Road-only evaluation and Puerto Rico section measures

Use a working copy with the usual regional builds and Census inputs. Both commands below write separate SDB releases under `public/withheld`. The PR projection also needs GDAL's `ogr2ogr` with OpenFileGDB, pyshp and Shapely 2. The archive ranges and SHA-256 values pin the 2024 release. Review the offsets, units and source terms when changing vintages.

```sh
ROADS_ONLY=1 bash scripts/lexicon.sh
HPMS_TRIAL=1 bash scripts/index.sh PR
HOLDOUT=PR node bench/local.mjs us 0
```

For direct evaluation, `ROADS_ONLY=1` removes address point lookups and the mixed ZIP vocabulary. Add `ROAD_LEXICON=1` to load the road-only vocabulary. These switches apply to the benchmark reader.

The Puerto Rico experiment requires the trial index and `fallback=area`. It accepts a numbered PR route, a kilometer measure in whole kilometers or tenths and a matching municipio. The route number may also follow a Spanish or English road label such as Carr., Carretera, PR Rd., Road or Route. A single hectometer digit after HM specifies tenths of a kilometer. An empty HM field leaves the whole kilometer value intact. Results expose a street match, interpolated coordinates and `evidence.strategy = "route_measure"`. [FHWA HPMS 2024](https://www.arcgis.com/home/item.html?id=5e6a977c2d7c4ec1bdc82e684d3384f2) measures are distances on a road inventory. Physical markers can have a different origin. Do not use them to identify a building or entrance.

For a separate build with bridge references, run
`HPMS_TRIAL=1 NBI_PR_TRIAL=1 bash scripts/index.sh PR`. This replaces the
trial snapshot under `public/withheld/PR`. The build uses the [FHWA National
Bridge Inventory, 2025 Puerto Rico file](https://www.fhwa.dot.gov/bridge/nbi/2025/delimited/PR25.txt)
([public domain](https://data.transportation.gov/Roadways-and-Bridges/National-Bridge-Inventory-NBI-/uack-gist)).
It compares kilometer labels on bridges with their nearest HPMS positions
on the same route. Between two unique, ordered references, it moves the
estimate up to two 100 m grid steps. Both offsets must support each
step in the same direction. Stop at the first missing sample or change of
municipio. The second step limits additional movement relative to the
one-step trial to one sample, even for large offsets. Adjusted results retain
both HPMS section identifiers and both NBI structure numbers in
`evidence.id`. A bridge label may differ from a roadside sign. This
experimental interpolation cannot establish a physical marker location.
See the [FHWA data disclaimer](https://www.fhwa.dot.gov/bridge/nbi/disclaim.cfm?nbiYear=2025/delimited).

With the standard Gazetteer inputs prepared, add `PR_ZONE_TRIAL=1` to the
HPMS trial build to enable a coarser road fallback. For example, run
`HPMS_TRIAL=1 NBI_PR_TRIAL=1 PR_ZONE_TRIAL=1 bash scripts/index.sh PR`.
The build uses [2026 TIGER/Line ZCTA boundaries](https://www2.census.gov/geo/tiger/TIGER2026/ZCTA520/)
and [2025 Gazetteer internal points](https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2025_Gazetteer/)
from the U.S. Census Bureau. It groups unadjusted HPMS samples by route,
municipio and statistical ZIP area, retaining only a single consecutive run.
The representative sample is the one nearest the Gazetteer point.

For a numbered route with a kilometer value, municipio and ZIP, this
candidate can replace a general area result when `fallback=area` is set.
An existing route measure or explicit barrio takes priority. Both levels
are `street`, with `evidence.strategy = "route_zcta"`. The requested
kilometer value is unresolved. The sample's position on the HPMS grid is
recorded in tenths of a kilometer before the ZCTA suffix in `evidence.id`.
The statistical area is reported as `codes.zcta` with `include=codes`.
It does not establish a postal delivery ZIP.



With the same trial and explicit area fallback, a unique `Bo.` or `Barrio`
name within the supplied municipio can resolve before a ZCTA or place
when no more specific match exists. Both levels are `subdivision`.
The point is the internal point of the U.S. Census Bureau 2025 Gazetteer
county subdivision. The evidence ID is its GEOID and the strategy is
`barrio`. Municipio names come from TIGER/Line 2026 counties.

### Puerto Rico facility centroids

Run `USGS_PR_TRIAL=1 bash scripts/index.sh PR` for an isolated build in
`public/withheld/PR`. Add `HPMS_TRIAL=1` to include the road measure and
barrio trials in the same build. Both commands replace that trial snapshot.
GDAL with OpenFileGDB is required. The pinned USGS National Structures
Dataset [Puerto Rico release](https://prd-tnm.s3.amazonaws.com/StagedProducts/Struct/GDB/STRUCT_Puerto_Rico_State_GDB.xml)
is dated 2026-02-27. Review the metadata and hash before changing releases.

The projection keeps numbered civic addresses with a city and Puerto Rico
ZIP. It excludes repeated number, street and ZIP combinations. For a
matching facility, `match_level` is `house_number` and `coordinates_level`
is `facility`. Coordinates represent the USGS centroid. They cannot identify
an entrance or confirm mail delivery. The evidence ID combines the release
and the permanent USGS feature identifier.

Run `PYTHONPATH=scripts python -m unittest bench/pr_structures_test.py`
to check the source filters.

### Reusing source projections

Run from this directory with the same Python environment as the index build.
Use one clean working directory per source vintage. Run producers serially.

- Run `bash scripts/addresses.sh` once per release. Address inputs are the existing NAD r24 partitions under
  `.cache/points/st=XX/` and the archive receipt `.cache/TXT.zip.json`.
- Run `python scripts/features.py streets 48301 15005` before
  `python scripts/roads.py 48301 15005` to share the same TIGER/Line
  ADDRFEAT archives. The first projection retains both ranges, including
  nonnumeric endpoints, and the source line in NAD83. The second consumes
  the cache and may remove the ZIP after checkpointing.
- Run `python scripts/features.py structures 48301 15005` to retain attributed
  ORNL footprints (USA Structures, ORNL and FEMA Geospatial Response Office,
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Records include
  BUILD_ID and IMAGE_NAME. Geometry is converted to WKT in longitude/latitude
  order (WGS84). Filter geometry_valid before spatial operations.
  Set USE_FOOTPRINTS=1 when running scripts/rural.py to reuse these files.
  The default requests just residential attributes.
- County Parquet files and JSON receipts live under `.cache/features/`.
  A new vintage requires a fresh cache. The service is live. A count check
  and ordered IDs cannot guarantee a transactional snapshot across pages.
  Run `python scripts/check_features.py 48301 15005` after building both
  projections to compare dwelling inputs and numeric range attributes.

For a clean county build, set `KEEP_ADDRFEAT=1` when running
`python scripts/roads.py 15005 48301 11001`. The same ZIP feeds the full
feature projection and the range projections. With work storage configured,
the optional files go to `us/tiger-features/2026/` before the county ZIP is
removed. Existing range checkpoints are skipped. To backfill those counties
use scripts/features.py. Run `python scripts/test_shared_roads.py` with
the three ZIPs, receipts and both projections cached to compare all rows
in a temporary directory with a stubbed upload.

### Optional numeric road bands

Run `bash scripts/bands.sh FL` with a complete statewide road snapshot and the
same aliases and vintage as the regular indexes. Add `BFL` to the Worker
`REGIONS` binding only after publishing that companion alongside FL and RFL.
Remove BFL from the binding to revert. The additional SDB contains every
road side in each overlapping group of 500 numbers. Only state-qualified
numeric inputs without a ZIP use it. Road continuity ties read the original
street. Never mix a companion with a withheld, partial or enriched road set.
Rebuild the companion whenever the statewide road inputs or normalization
change. The default national build does not activate this experiment.

With the same Census boundary snapshot used for the geo index, run
`BAND_AREAS=1 bash scripts/bands.sh FL` to include locality hints. Rebuild
both indexes together after changes to boundaries or interpolation offsets.
A hint applies only when the padded road envelope lies strictly inside one
county and either lies inside exactly one place or misses every place.
Other sides still use spatial lookup. Requested output codes always use the
final coordinates. Run `python -m unittest bench/road_areas_test.py` to test
the envelope classification.

### Postal-locality experiment

`bash scripts/postal.sh` builds a separate US catalog in
`public/withheld/postal/US` using the local NAD Parquet source.
For development sampling, set POSTAL_EXCLUSIONS=1 and supply a
`.cache/postal_exclusions.parquet` table with state and num columns to
exclude every sampled house number across its state. The trial stores the
smallest contributing NAD ID for each state, postal name and five-digit
ZIP. These records do not represent administrative areas or ZIP polygons.

Pass `CATALOG=public/withheld/postal` to the direct benchmark to test the
catalog. Only an otherwise unanswered state-qualified query without a ZIP
can use a single road side corroborated by a postal record. The result
retains the road ID and interpolation level. The supplemental NAD evidence
is in postal_source and postal_id. No production catalog is switched by
this command. Do not release the trial without independent validation and
source clearance.

### Michigan parcel-only comparison

Run `bash scripts/parcels.sh` after staging the full Michigan road snapshot.
It uses the Oakland County site-address projection and writes two isolated
SDB indexes under `public/withheld`. Neither uses dwelling footprints.
The standard MI and RMI snapshots are untouched. Use the same road inputs
for both builds. The projection receipt is checked before adding any points.

For a private panel named PANEL, compare both all-county snapshots:

```sh
RURAL_REGION=MI RURAL_ROOT=public/withheld/baseline node_modules/.bin/tsx bench/direct.ts baseline dev PANEL
RURAL_REGION=MI RURAL_ROOT=public/withheld node_modules/.bin/tsx bench/direct.ts parcels dev PANEL
```

The override excludes RMI because each trial already covers all Michigan
roads. A parcel match identifies a civic number with a parcel-center
coordinate. It does not identify a unit, entrance or rooftop.

### Florida parcel comparison

This isolated experiment uses [Florida Department of Revenue, August 2026
cadastral centroids](https://www.arcgis.com/home/item.html?id=0307355f1818412fa97fbde39b30f640).
The county property appraisers own and maintain the underlying data. Review
the source notice and permitted uses before running or distributing results.
The source carries no accuracy guarantee. Never treat a center as a survey
or rooftop. Keep the original map, records and experimental output private.

Stage Florida roads and the regular point inputs first. From this directory,
run the following to compare DeSoto, Franklin, Orange and Palm Beach counties.

```sh
bash scripts/florida.sh 12027,12037,12095,12099
```

The default pair is DeSoto and Franklin. The build checks the pinned layer
revision, county counts and exact object IDs per page. It selects physical
addresses only, dropping conflicting centers for the same parsed street,
number and ZIP within a county. See the
[county code workbook](https://www.arcgis.com/home/item.html?id=55e830fd6c8948baae1601fbfc33a3b2).
The output replaces the Florida comparison under `public/withheld`. Use
`RURAL_REGION=FL` and set `RURAL_ROOT` to `public/withheld/baseline` for
the control or `public/withheld` for the trial. Exclude both from deployment.
The existing address key and parcel response use
`FLDOR:<layer edit time>:<county code>:<OBJECTID>` for attribution.
The county code in this ID is the department's code, distinct from a GEOID.

For a missing city, the trial uses a city only when it occurs on more
than half the retained parcels with a known city in that ZIP across the
selected counties. This is a matching hint, not a postal designation.
The response marks the inference in `evidence.placement`. Set
`FL_CITY_HINTS=0` to disable it. A ZIP spanning several towns can still
lead to an incorrect match.

### Local address and parcel releases

With the normal state inputs staged, run one comparison at a time.

```sh
bash scripts/sites.sh ID
bash scripts/sites.sh GA
bash scripts/sites.sh FL
bash scripts/sites.sh WI
```

Each command checks its pinned publisher notices and revisions, downloads
only the selected fields, projects to Parquet, then builds the standard
regional SDB under `public/withheld/<state>`. Use `RURAL_REGION` set to the
state and `RURAL_ROOT=public/withheld` for a local comparison. Keep this
directory outside the default distribution. An update to the item notice
or layer revision requires review. Clear the corresponding cached pages
if changing the query or column mapping for a pinned revision.

| Key | Coverage and origin | Terms |
| --- | --- | --- |
| ada | [Ada County, Idaho](https://www.arcgis.com/home/item.html?id=00c00a0499e44f2d82d3b320af34e26e), active site addresses | CC0 |
| johns | [City of Johns Creek, Georgia](https://www.arcgis.com/home/item.html?id=75f350634c2e489095a5dec5cb55b75d), active main addresses | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| hillsborough | [Hillsborough County, Florida, SiteAddressPoints](https://www.arcgis.com/home/item.html?id=7ad3f1a08f634f859d649b59b3304d93), current location points without a unit ID | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| wi followed by county GEOID | [Wisconsin Land Information Program V12, Wisconsin DOA and SCO, 2026](https://www.arcgis.com/home/item.html?id=2386813b23ea4e51a009f7d1d6b76e02), ten counties listed in scripts/open_points.py | [Public domain, see Recommended Citation](https://www.sco.wisc.edu/parcels/data/assets/V12/V12_Wisconsin_Statewide_Parcels_Schema_Documentation.pdf) |

Preserve the credits, links and modification notice with any redistribution.
These releases are filtered, normalized and deduplicated. A conflicting
set of centers for the same house, street and ZIP within one source is
excluded. Unit-level details are omitted. The record ID includes
`LOCAL:<key>:<dataLastEditDate>:<OBJECTID>`. Wisconsin provides WGS84 parcel
centers and jurisdictional place names. These can differ from a dwelling's
location and mailing city. Responses use `coordinates_level=parcel` for
these centers and `address` for site points. Both use the existing point key.

The Florida site trial builds its own statewide road index with Hillsborough
County site points. It replaces the local FL trial output, so keep separate
build directories for comparisons with the Florida parcel trial. A location
point does not establish a rooftop or an entrance.

Additional site releases use the same process. Georgia includes both
Johns Creek and DeKalb. Run `bash scripts/sites.sh CA` for California.

| Key | Coverage and origin | Terms |
| --- | --- | --- |
| dekalb | [DeKalb County GIS, Georgia](https://www.arcgis.com/home/item.html?id=4e2dcd52f44945ba8ee47bdd49a25391), current primary addresses | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| forsyth | [Esri Community Maps Contributors, Forsyth County, GA](https://www.arcgis.com/home/item.html?id=0641b86ab0f449d990278a5df8066036), 2021 snapshot | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| chester | [Esri Community Maps Contributors, Chester County, PA](https://www.arcgis.com/home/item.html?id=eafffc5ac75e47a1a29716341ffa5f26), 2021 snapshot | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| visalia | [Esri Community Maps Contributors, Visalia, CA](https://www.arcgis.com/home/item.html?id=6654118947a347ef902fb723bb815709), city only, 2021 snapshot | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| hinesville | [Esri Community Maps Contributors, Hinesville, GA](https://www.arcgis.com/home/item.html?id=e28584a6611d4c759e1427324472d223), city only, 2021 snapshot | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| napa | [Napa County GIS, California](https://www.arcgis.com/home/item.html?id=6b07e11378474ba0b45b38d71677af87), current main addresses | [PDDL 1.0](https://opendatacommons.org/licenses/pddl/1-0/) |

These sources are also filtered, normalized and deduplicated. DeKalb uses
the publisher's FID in the record ID. Include these source links and the
modification notice when redistributing.

#### Optional alternate keys for local layers

Run `SITE_ALIASES=1 bash scripts/sites.sh WI` to enable two build-time
changes in the comparison. Neither changes the Worker.

* Preserve the jurisdictional name. If no postal name is available, also
  accept the unique city listed for that state and ZIP in the U.S. Census
  Bureau's [2023 ZIP Code Business Patterns](https://www2.census.gov/programs-surveys/cbp/datasets/2023/zbp23totals.zip).
  This historical statistical label may differ from the mailing city.
* Keep the literal parcel number and also index a numeric key without its
  final compass letter only when the street and ZIP have one such record
  and no literal numeric match. This can still be ambiguous across ZIPs.

The provider text flags these transformations. The original source ID is
preserved. Use the returned ZIP to trace the statistical label.

To test road spellings as well, use
`PARCEL_ROAD_KEYS=1 SITE_ALIASES=1 bash scripts/sites.sh WI`. For a
parcel number ending in a compass letter, the build also indexes the
numeric part under a TIGER/Line street in the same ZIP if the street
names agree after removing spaces, optionally with that letter at the
front of the road name. Multiple parcels and existing numeric keys block
the alias. This tests a spelling, not the position of the road segment.
The original parcel ID remains in the result. A parcel center can be
farther from the building than a road estimate. The switch defaults to off.

#### Optional parcel locality comparison

Run the isolated Wisconsin build with the original county query pages
in the cache. The refresh command downloads any missing pages and checks
the release. Keep these pages with the per-county SHA-256 receipts.

```sh
PARCEL_LOCALITY=1 PARCEL_ROAD_KEYS=1 SITE_ALIASES=1 bash scripts/sites.sh WI
```

* A parcel without a ZIP can match by town. A unique ZIP on other
  parcels on the same street in the same town and county can supply a
  ZBP city label. The ZIP stays unknown. Conflicting town addresses and
  duplicates of a literal address in the same town are excluded.
* A compass letter at the end of a parcel number can also be read at
  the start of the street. This alternate key retains the source ID
  and requires a unique parcel and no literal match in the ZIP.
  The provider text marks this transformation, including cases without
  a corresponding TIGER spelling.

All changes apply at build time. Responses retain parcel precision.
The default build does not use these experimental keys.

#### Wisconsin road and parcel evidence

To test both additions in an isolated Wisconsin build, run

```sh
TRUNK_KEYS=1 ROAD_CITY_HINTS=1 PARCEL_LOCALITY=1 PARCEL_ROAD_KEYS=1 SITE_ALIASES=1 bash scripts/sites.sh WI
```

* `TRUNK_KEYS` adds keys for county trunk highways with letter designations
  (CTH, CR, County Highway) and numbered state trunk highways (STH, SR).
  Keep the literal parcel spelling for display. Require a ZIP, a single
  parcel for the proposed key and no literal match in that ZIP.
  This option adds no TIGER ranges.
* `ROAD_CITY_HINTS` can supply a missing postal city for a parcel without
  a ZIP. Require a single recorded road ZIP for the normalized street in
  the source county and a unique in-state ZBP label. Preserve existing
  city evidence. The supporting road ZIP appears in the provider note
  only. A statistical city is not proof of postal delivery or municipal
  membership.

Both options default to off. They change the SDB build only. Check the
source parcel ID, the transformation in the provider note and the
coordinate level before relying on a parcel center as a building location.

#### National ZIP city comparison

Run `bash scripts/zbp.sh` after staging the standard US area inputs.
Set `CATALOG=public/withheld/zbp` for `bench/direct.ts`. This comparison
adds the state and ZIP city labels from the same Census 2023 release to
the existing locality keys. A missing-ZIP request still needs a single
eligible road side. Statistical labels never generate place coordinates.
The response identifies supporting rows through `evidence.postal_source`
and `evidence.postal_id`. Retain the Census Bureau credit and release
year. The default area build remains unchanged.

#### Wisconsin parcel interpolation trial

Add `PARCEL_PAIRS=1` to the Wisconsin trunk and city build above to
include adjacent parcel numbers, centers and IDs on eligible road sides.
The build pairs unique numbers of the same parity on a normalized street
within a county. Known parcel ZIPs must agree with the road side.

For a number strictly between the two neighbors, the reader uses linear
interpolation between their centers only when both are farther from the
road estimate than from each other. The chosen road ID remains in
`evidence.id`. Both parcel IDs appear in `evidence.support.ids` and
`coordinates_level` remains `interpolated`. Large parcels and disconnected
street segments can make this estimate worse. The option is off by default.

#### Missing ZIP and a street modifier

If a state and city point to just one ZIP in the postal catalog, a failed
literal lookup can reuse the existing ZIP street vocabulary. The resolver
requires the same normalized street name, allows one missing direction
or street type, and rejects tied first choices. It checks the original
house number against points and parcels in that ZIP. This fallback cannot
create a range interpolation, shorten a number or correct a spelling.

Inspect `evidence.strategy` for `postal_city_street_variant` and
`evidence.postal_id` for the supporting catalog row. Uniqueness in the
catalog does not establish a delivery ZIP. The candidate keeps its own
ZIP, coordinate precision and source ID. No extra SDB files are needed.

#### Point evidence on named routes

For a numbered highway bearing the name of the input state, the resolver
also checks the corresponding state route. A compass before a lettered
county road stays attached to the street when checking alternative
county highway spellings. The fallback requires one point or parcel at
the requested number and a matching ZIP or, if omitted, city. It keeps
the source record and marks `evidence.strategy` as `route_point`.
It cannot create a road interpolation.

A city linked to just one ZIP in the catalog can also corroborate an
otherwise unmatched literal point in that ZIP. This case requires a
unique point and retains both the point and postal evidence IDs under
`postal_city_point`. Postal labels can cross municipal boundaries.

#### Optional parcel city hints from Census boundaries

To test the Wisconsin parcel build with city evidence from Census areas,
run the following after staging the state inputs.

```bash
ZCTA_CITY_HINTS=1 ROAD_CITY_HINTS=1 PARCEL_LOCALITY=1 SITE_ALIASES=1 \
  TRUNK_KEYS=1 PARCEL_ROAD_KEYS=1 PARCEL_PAIRS=1 bash scripts/sites.sh WI
```

For a parcel without a ZIP, the build considers the center's containing
2026 TIGER/Line ZIP Code Tabulation Area (ZCTA) only after the existing
town and road evidence. A center must be inside one valid polygon with
one state-specific city label in 2023 ZIP Code Business Patterns. The
provider note credits the U.S. Census Bureau and identifies the ZCTA.
The parcel keeps a null ZIP and its original municipality, source ID and
coordinate precision. The statistical area can span multiple postal
localities. Rebuild any experimental ZCTA indexes before testing this
version. The label is now stored separately from postal names. Only a
unique parcel matching the literal number, street and area label can fill
an unanswered query, after normal street and range selection. Its evidence
strategy is `area_city_parcel`. The option remains disabled by default
and adds no runtime index.

For unmatched numbered routes, point lookup also accepts the expanded
United States Highway name and state abbreviations followed by a number
and Highway. Leading compass directions and Old remain part of the key.
The route lookup requires one point and never interpolates an alias.

When the ordinary lookup fails, a three-part numeric street or avenue
can represent a mixed number with a missing fraction slash. The fallback
preserves every digit, requires a positive numerator smaller than the
denominator and accepts one matching point with the input ZIP or, when
absent, the input city. It never changes the house number or estimates
a position along a road. Look for `fractional_street_point` in evidence.

For street and avenue names, the same fallback accepts a standalone
fraction, a second mixed number, or a trailing ordinal. It only inserts
fraction separators and preserves the sequence of digits. For an
unanswered city query without a ZIP, the resolver can also look up
compass prefixes and suffixes on a named street with a known type.
A single point across both positions must agree with the city and house
number. The evidence strategy is `unique_city_direction`. This lookup
uses existing point keys and cannot generate a new road interpolation.

The city-only compass fallback also checks whole numbered streets and
avenues, retaining the supplied ordinal and street type. For a lettered
county road, point lookup can exchange CR, County Highway and CTH while
preserving the entire letter code and any leading cardinal direction.
Circle does not qualify as a county road. Both fallbacks still require a
unique matching point and never interpolate a road under an alias.

### Optional place envelopes

Run `PLACE_BOUNDS=1 bash scripts/build.sh` to add a list of bounding
boxes per normalized place name to the existing US catalog. The build
uses the same Census polygons as the geo index. Keep the two indexes
from the same snapshot together, including when switching releases.
The US build receipt includes the boundary file digest when enabled.
For a separate postal catalog, run `PLACE_BOUNDS=1 bash scripts/zbp.sh`
after building geo.

During city verification, a road position outside all boxes for that
label cannot match. Points on or inside a box still require polygon
verification. The resolver also retains polygon verification for missing
boxes and unincorporated queries. The optional catalog does not change
reverse lookup or the source of administrative codes.

### Measuring an isolated regional index

Both `bench/direct.ts` and `bench/local.mjs` accept `CATALOG` for a
directory containing `US/data/manifest.json`. Set `BAND_REGION` to the
two-letter state code to include a road band index. With a regional
override, supply `BAND_ROOT` explicitly. For example, to compare a local
Wisconsin snapshot, run the following from this directory with your own
profile of at least 25 queries.

```bash
export RURAL_REGION=WI RURAL_ROOT=public/withheld/primary
export CATALOG=public/withheld/catalog
export PROFILE=.cache/profile.json PROFILE_REGIONS=1 SINGLES=1 ONCE=1
node bench/local.mjs us 100
BAND_REGION=WI BAND_ROOT=public/withheld/companion node bench/local.mjs us 100
```

The second command expects `companion/BWI/data/manifest.json`. Build
the companion from the same road snapshot and any matching enrichment
used by the primary. The benchmark checks the state and the presence of
the manifest. It cannot establish that two releases have identical inputs.
The `regional` field reports read counts and bytes by SDB directory for
each request. Check both the regional totals and the full response time.

Set `PROFILE_RANGES=1` with `PROFILE` to measure overlapping reads in the
US benchmark. For each request, `uniqueBytes` counts the union of the byte
ranges per object, and `repeatedBytes` counts all additional transfers of
those bytes. Their sum equals `bytes`. A batch is one request. This measures
transfers, including partial overlaps, and cannot count block decodes.
The report omits object paths and offsets.

### Compact regional values

Set `COMPACT_ROWS=1` when running `scripts/index.sh` for a regional build
to try the compact address and road values. The default still writes JSON
objects. This option changes the final dbt projection only. SDB still indexes
the same text keys and stores a text value. No SDB file format changes are
required. The national catalog, route measures and companion indexes keep
their existing representation.

Use a reader that supports both representations before switching a region.
The compact values have a version tag followed by fixed JSON slots. Missing
optional fields use null. Keep the slot order in `models/entries.sql` and
`src/payload.ts` synchronized and use a new tag if the layout changes.
Run `python -m unittest bench/payload_test.py` from this directory to check
the dbt projection against the TypeScript reader.

### Profile reads by lookup family

Use `PROFILE_KEYS=1` with the direct benchmark to report aggregate lookup
counts for each panel. With a local panel in `.cache/sample-check.json`:

```bash
PROFILE_KEYS=1 node_modules/.bin/tsx bench/direct.ts profile check sample
```

The diagnostic splits mixed requests into point, road and other lookups.
It counts distinct keys per call, distinct returned keys per call, rows,
successful range reads and bytes. Shared blocks count against the first
lookup to load them. Full file reads and polygon checks are excluded.
It writes no predictions. Splitting requests changes read coalescing, so
use the normal benchmark for accuracy and workerd for timing.

For an isolated build, set `US_SDB_MAX_READ_BYTES=16384` before running
`scripts/index.sh` to try smaller SDB blocks. The default is 262144.
This setting affects block splitting at build time. Adjacent blocks can
still share one range read and a single large row can exceed the setting.
Compare the directory size and cold reads as well as warm batches.

### Defer road JSON decoding

Set the US Worker variable `DEFER_ROAD_JSON=1` to try decoding fewer road
values. The default is off. For local comparisons the same environment
variable works with `bench/direct.ts` and `bench/local.mjs`. Leave
`PROFILE_KEYS` unset because that diagnostic splits the lookup.

The Worker still fetches points and roads together. For an ordinary
numbered lookup in a known state it can skip decoding the returned road
values when a point strictly beats every possible road score. Otherwise
it decodes all sides, including neighbors outside the requested number
range. Review the score ceiling when changing the ranking rules.
This option changes neither the SDB format nor the bytes required by a
lookup. It needs no index rebuild.

#### Incomplete grid numbers

After all ordinary matches fail, a one- or two-digit house token with a
state, ZIP and literal street can look up a unique suffix in GX. Build the
optional keys from the complete staged NAD point partitions and grid
ranges with `GRID_SUFFIX_TRIAL=1 bash scripts/grid.sh`. Use an isolated
build directory because this replaces the local GX index. Omit the flag
to rebuild without the keys. Do not use partial point partitions or
withheld-area evaluations with these keys.

The build groups active numeric hyphenated addresses by state, ZIP,
normalized street and numeric suffix in ZIPs with numeric grid ranges.
Only singletons enter the index. A hit has `match_level=street`,
`coordinates_level=address` and `evidence.strategy=unique_grid_suffix`.
The displayed full number belongs to the candidate. A missing block
prefix cannot be verified from the input. Incomplete source coverage can
make a suffix appear unique.

#### Florida direct parcel release

Run `bash scripts/florida.sh 12121` in an isolated staging directory
with Florida inputs to compare the ordinary road index and the parcel
trial. The [Florida Department of Revenue](https://floridarevenue.com/property/Pages/DataPortal_RequestAssessmentRollGISData.aspx)
and the Suwannee County Property Appraiser supply the 2026Ppar data.
Review Chapter 119 exemptions when updating the pinned archive.
Keep only physical address fields and single valid polygons. Use the
centroid if inside, otherwise an interior point. This is a parcel
location, not a surveyed entrance. A source ID combines FLDOR, release,
county number and the zero-based record index in the archived DBF.

The same direct release covers Bay, Gadsden, Leon, Levy, Okeechobee and
Santa Rosa in the six-county evaluation. With Florida roads and point
partitions staged, rebuild the paired indexes in a separate workspace:

```sh
bash scripts/florida.sh 12005,12039,12073,12075,12093,12113
PYTHONPATH=scripts python -m unittest scripts/test_florida.py
```

The first index is the road control under `public/withheld/baseline/FL`.
The second is the trial under `public/withheld/FL`. Each county archive
has a pinned digest. Review changed releases before replacing the digest.
The trial uses the existing parcel lookup and does not change Worker
ranking or the default index.

#### Florida PTO catalog

`scripts/pto.json` lists all 67 Florida counties. Each entry records the
state tax code, county name, archive name, byte count and reviewed SHA-256
digest. A null digest excludes a release. The catalog uses the 2026F PAR
directory, excluding the separate condominium supplements.

With Florida roads and point partitions staged as above, use a clean
trial directory with GDAL 3.10 (ogr2ogr with SQLite and spatial functions)
and the Python dependencies installed. Keep the source pause marker in
effect after a publisher denial. Reuse verified projections offline.

```sh
bash scripts/pto.sh pinned
# Alternatively, include the Hillsborough County site release.
bash scripts/pto.sh pinned hillsborough
PYTHONPATH=scripts python -m unittest scripts/test_florida.py scripts/test_pto.py
```

The optional second argument adds the pinned Hillsborough site points to
the same Florida SDB. A cached site projection must match its receipt and
the configured release. Use a clean directory for a fresh download. Site
and parcel counties must be disjoint. Parcel-only and combined builds
share the same local output path. Keep separate directories to retain both.
The trial preserves the source ID and coordinate level of each point.

The build processes one archive at a time. It reads only the site fields,
feature index and geometry. It records the source archive hash and the
projected Parquet hash for each county. Existing files must have matching
receipts. A changed or unreviewed release fails closed. The default
`pinned` selection includes only reviewed counties. Pass comma-separated
county GEOIDs to restrict the selection. The `all` selection requires
67 digests before downloading anything. Output stays in
`public/withheld/FL`. Do not describe the pinned trial as statewide parcel
coverage.

For numeric addresses, group by number, street and ZIP within a county
and exclude groups with multiple locations. A site uses the centroid of
a valid single polygon if inside it, otherwise an interior point. The
point is transformed to WGS84. This is a parcel-level approximation.
Source credits and disclosure considerations are the same as for the
direct Suwannee release above.

#### Experimental built-up proxy for Suwannee parcels

With the same staged inputs as the pinned PTO trial, run
`bash scripts/cover_trial.sh`. The build needs GDAL, NumPy and SciPy.
Set `COVER_PYTHON` to a Python interpreter with NumPy and SciPy if those
packages are installed separately. The two map tiles and their WGS84 crop
are pinned by SHA-256. The output stays in `public/withheld/FL`.

For each retained parcel point, search a disk with radius half the distance
to its nearest neighboring point. These disks do not overlap. Use the
centroid of a four-connected group of built-up pixels only if exactly one
such centroid falls in the disk. Otherwise retain the original location.
IDs remain tied to the parcel. The source includes the one-based component
number in row-major order within the pinned crop. A proxy has parcel-level
precision and an explicit unverified placement label. Class 50 includes
roads and other artificial surfaces. The disk is not a property boundary.
A proxy can fall outside the parcel or select an outbuilding.

© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data
(2021) processed by ESA WorldCover consortium.
Zanaga et al. (2022), [ESA WorldCover 10 m 2021 v200](https://doi.org/10.5281/zenodo.7254221),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Changes include cropping, connected-component extraction, and point assignment.
Preserve these credits when sharing derived data.

#### Wisconsin parcel and footprint experiment

Use a separate trial directory with the Douglas, Florence, Jackson and Monroe
TIGER/Line road partitions, the usual gazetteer inputs and no Wisconsin
NAD points. Run `bash scripts/footprint_trial.sh` with the US build
dependencies, including Shapely 2.1 or later and pyproj. The script
verifies the county releases and footprint pages and builds
`public/withheld/WI`. Reuse verified local inputs after a source pause.
The trial also builds `public/withheld/LX` from the staged parcel entries.
Load both WI and LX alongside US and geo in the isolated trial. Do not
use the national vocabulary here because it can include withheld names.
On a miss with an explicit ZIP, the parcel vocabulary uses the existing
modifier-only comparison, retaining the number and normalized street
body. It can request point keys only. The regular vocabulary keeps its
existing behavior.

The trial builds alternate Wisconsin trunk highway keys only when the
number and ZIP identify a unique, unoccupied spelling. Missing coordinates
can use a valid single parcel polygon interior. A missing ZIP requires
one distinct TIGER/Line 2026 ZIP among matching county, street, number
range and parity records. The provider field records a supporting side.
For an unambiguous alternate key, a single letter after a numeric house
number can also be written separately before the street. After a compass
letter, USH and STH on numbered routes also accept United States Highway
and State Highway respectively. The original keys are retained.
Recovered rows cannot displace an existing normalized address in the same
ZIP. These checks run before SDB creation. A road ZIP is inferred evidence
and does not establish postal deliverability.

The Douglas trial also uses Census TIGER/Line 2026
[EDGES](https://www2.census.gov/geo/tiger/TIGER2026/EDGES/) and
[FEATNAMES](https://www2.census.gov/geo/tiger/TIGER2026/FEATNAMES/).
For each valid single parcel polygon, require a unique nearest named road
segment and a side matching ZIP, number range and parity. Another house
number on the same parcel street in that ZIP must support the spelling.
Skip occupied and ambiguous keys. The provider records the county, TLID,
side and LINEARID. This is evidence for a spelling only. It does not
identify the driveway or change the parcel coordinates.

The four-county trial also checks [ADDRFEAT](https://www2.census.gov/geo/tiger/TIGER2026/ADDRFEAT/)
for parcels with a compass attached to the number. A side in the same
county and ZIP must cover the number and parity. Accept one distinct
alternate road spelling that adds a final compass or drops an S before
the street type. Require support at another number on the same street
in the ZIP, and retain the side ID in the provider when used. The
original parcel supplies the location even if the road lies farther away.

The Douglas trial also checks the WLIP V12 full site address
(`SITEADRESS`) on the same parcel row. A matching numeric house number
allows a direct alternative street spelling without borrowing another
parcel's name. Skip prefixed numbers, unit markers and occupied or
ambiguous keys. Keep the parcel precision and the original row ID.
If the full site line starts with two separate compass letters after
the number and the first repeats the recorded number suffix, also index
each single-compass spelling. Apply the same collision checks. These
are derived lookup keys, not official road renamings.
Use the trial script to fetch the pinned archives. Set WI_EDGES only with
WI_GAPS in an isolated footprint build.

The join is computed in the parcel layer's projected CRS. A parcel is
eligible only if all intersecting footprints are valid individual polygons
strictly inside it. A sole candidate supplies an interior point. With
several candidates, move to the one nearest the original parcel point
only if the move reduces the distance to every candidate's interior
point. Reject buildings selected by multiple parcel records. Retain the
original parcel estimate otherwise. This is an inference at parcel
precision. An unrecorded dwelling or detached garage can make it wrong.

Keep the parcel source ID, building ID, placement and attribution together.
Do not use the same structures as reference labels in this experiment.

- [Wisconsin Land Information Program V12](https://www.sco.wisc.edu/parcels/data-county/),
  Wisconsin Department of Administration and Wisconsin State Cartographer's
  Office, 2026. Public domain. Selected address fields and parcel geometry.
- [USA Structures](https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24),
  Oak Ridge National Laboratory and FEMA Geospatial Response Office,
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes include
  county filtering, reprojection, extraction of interior points and
  assignment to parcels. Preserve attribution on redistribution.

### Experimental structure anchors for street interpolation

Use an isolated build directory with NAD r24 points and Census TIGER/Line
2026 ADDRFEAT for the selected state. Run
`HOLDOUT=nad-pairs NAD_PAIRS=1 bash scripts/index.sh MT` after staging
the inputs. Use the resulting `public/withheld/MT` with the matching reader.
An older reader can misidentify these anchors as Wisconsin parcel centers.

The build groups active NAD structure points by ZIP, normalized street and
parity. It keeps a consecutive pair only when each number identifies one site,
both numbers fit the same unique numbered road side, and the sites are at
most one kilometre apart. The distance cap limits the length of the chord
used for interpolation. The sites must also lie within the road bounding
box expanded by at most its diagonal, capped at one kilometre.
The source records cannot establish the driveway
location or guarantee that numbers are evenly spaced.

The reader retains the road ID and reports both NAD IDs in
`evidence.support` when interpolating strictly between the two numbers.
It uses the same SDB row and lookup as the uncorrected road. Point ranking,
the road geometry, and the default build are unchanged. The result remains
`interpolated`. Keep the NAD source attribution and mailing-list restrictions
with derived data.

#### Selective storage of structure anchors

Set `HOLDOUT=nad-pairs NAD_PAIRS=sparse` for a smaller trial index.
This mode screens brackets during the dbt build. Any known numeric NAD
site of the same parity on the normalized street in the ZIP interrupts
the gap, including a site that cannot serve as a structure anchor.
A skipped number is only evidence of a possible gap in coverage.

For each eligible pair, the build estimates the position of each house
number along the straight line joining the road endpoints. It stores the
pair if at least one estimate differs from its structure by 100 metres
or more, using the benchmark distance target. On curved roads this
approximation can miss a useful correction. The reader still uses the
original polyline for ordinary road interpolation. The sparse setting
changes neither the SDB row format nor the reader. `NAD_PAIRS=1` retains
the full trial for comparison.

### Directional house number trial

For a county independently verified to use increasing north and west
numbers, stage the county road Parquet and run
`HOLDOUT=axis GRID_AXIS_TRIAL=1 GRID_COUNTIES=55113 bash scripts/index.sh WI`.
Use the object row format and enable the LX road vocabulary at lookup.
The default build omits this experiment.

The builder uses road sides whose dominant coordinate increases in the
numbering direction. It fits latitude for N and longitude for W from
range and segment midpoints, trimming extreme residuals during refits.
The fitted coefficients travel with each applicable side in SDB.
No address labels or reference buildings enter the fit.

Only the existing numeric fallback for a trailing N or W consults the
fits. If a candidate agrees within half the 1 km error budget along the
numbering axis, prefer compatible candidates. Otherwise, move along
the same side only when it crosses the predicted coordinate once.
A crossing is an interpolated road position, not a building location.
Validate each new county separately. The fit cannot recover a missing
road, disambiguate parallel roads by itself, or verify a postal city.

### Directional parcel interpolation experiment

In a disposable Wisconsin grid build, stage a separate
`.cache/support.parquet` with text fields `id` (source-qualified parcel ID),
`geoid` (county), `street` (street only), `zip` (five digits), `axis` (N or W
house suffix), integer house number `n` and WGS84 interior parcel centroids
`lng`, `lat`. Use one record per parcel with consistent structured and printed
numbers, exclude units and remove evaluation parcels and their street-number
keys before staging. The pilot uses Wisconsin Statewide Parcel Map V12
(Wisconsin DOA and State Cartographer's Office).

With county roads and points staged as for the grid experiment, build both
object-row shards in isolation.

```sh
DIRECTIONAL_PAIRS=1 HOLDOUT=directional GRID_AXIS_TRIAL=1 GRID_COUNTIES=55113 bash scripts/index.sh WI
(
  export REGION=LX DIRECTIONAL_LEXICON=1 ROADS_ONLY=1 HOLDOUT=directional
  dbt run --profiles-dir . --select lexicon
  node_modules/.bin/sdb build
)
python scripts/test_directional_pairs.py
```

The experimental LX flag adds a literal normalized street key to the existing
numeric fallback batch. The WI shard stores consecutive unique same-parity
bounds within 1 km separately by county, suffix and ZIP. Only an existing
road result can use those bounds through the parcel interpolation check.
The road ID remains unchanged and supporting parcel IDs accompany the estimate.
These are parcel estimates. They do not establish a driveway location or
correct the source road geometry. Both build switches default to off.

For **prefixed** N/W grid numbers, use the same support schema with the
verified house prefix in `axis`. Stage the regular GX inputs and run in a
disposable workspace.

```sh
GRID_PARCEL_TRIAL=1 HOLDOUT=prefix-pairs bash scripts/grid.sh
```

This trial attaches overlapping intervals to existing grid sides at build
time. It requires the same county, street key, ZIP, prefix and parity.
Only numbers strictly between the supporting parcels can use them. A
descending range is valid. The lookup uses the existing grid key and does
not treat a plain numeric range as a prefixed range. The experiment can
change a location without resolving an unanswered query. Compare with
`HOLDOUT=prefix-pairs bash scripts/grid.sh` on identical inputs.

To test lettered county routes, add `GRID_ROUTE_TRIAL=1` to the prefixed
parcel experiment. A unique local parcel must match a Census side by county,
ZIP, N/W prefix, route letters, number range and parity. The build can then
index that county's observed CR or CTY spelling for the corresponding CO RD
or CO HWY route within that ZIP and prefix. Existing literal keys take
precedence. The returned street and side ID retain the Census source.
These additional spellings are inferred from parcels.

For CR and CTY keys containing one or two route letters, this trial also
forms consecutive support intervals across both sides of the road. The
parcel interpolation check can use either parity only after the road side
has matched. The 1 km span and displacement checks still apply. This uses
the existing GX lookup, with a larger index. All trial switches default to off.

### Neighbor midpoint experiment

Add `GRID_NEIGHBOR_TRIAL=1` to the lettered route trial to test a fallback
outside a parcel pair. The build computes the integer intervals for which
the two closest numbers in the same county, direction, ZIP and route are
unique, lie on one side of the requested number, and are at most 1 km apart
in space. It excludes a tie with the third number and limits the gap to
one pair spacing. Ordinary bracketing intervals take precedence.

The Worker keeps the matched road side. If the road estimate is over 1 km
from both parcels, it reports their midpoint with support method
`midpoint_of_neighboring_parcels` and the two source IDs. This is an
approximate location and may fall outside either parcel. No additional
key is read. Keep the option off for normal builds.

### Assemble a national comparison snapshot

From this directory, prepare a fresh overlay directory with complete SDB
regions, each containing its own `data/manifest.json`. For example, a trial
can replace US (postal city hints, place bounds and adjacent ZCTAs), GX
(grid suffixes, parcel support and corroborated route aliases), FL (parcel
and county sites), and MT and NJ (road aliases). Use isolated build trees
for the trials. Never build into a linked snapshot.

```sh
python scripts/profile_us.py public/sdb /path/to/overlay /path/to/new-snapshot > revisions.json
python -m unittest discover -s scripts -p test_profile_us.py
```

The last argument must not exist. The command requires the 50 states, DC,
PR, US, LX, GX, geo and suggest. It preserves available territorial regions
and split road supplements, skipping experimental band directories in the
base. It checks manifest file counts and byte totals, then links entire
regions. Compare the recorded revisions before replay. Pin and verify the
source files separately. Links do not protect against later source changes.
This check does not certify county completeness, provenance or data rights.

Use the snapshot as the local bucket root and the comma-separated revision
map keys as the active region list. The resolver and lookup order are
unchanged. The command does not upload, deploy or change default builds.

### San Francisco base addresses

For a separate California comparison, start with staged statewide roads,
NAD and the Los Angeles snapshot in a clean US build directory. Run

```sh
python scripts/sf_eas.py && HOLDOUT=sites LOCAL_SITES=sf-eas bash scripts/index.sh CA
```

This replaces the local trial in `public/withheld/CA`. Other local trials
such as Napa are opt-in. To include an already staged Napa snapshot, set
`LOCAL_SITES=napa,sf-eas`. The default California build stays unchanged.

[DataSF Enterprise Addressing System](https://data.sf.gov/d/3mea-di5p)
provides active base addresses under the [PDDL](https://opendatacommons.org/licenses/pddl/1-0/).
The importer checks the license and pinned revision before and after paging.
Review changes to the source and update the revision before a refresh.
The local site projection excludes conflicting locations for a single
house, street and ZIP key. Each retained point carries
`LOCAL:sf-eas:<rowsUpdatedAt>:<eas_baseid>`. Address-level coordinates
may be shared by multiple addresses. Unit and entrance locations are unknown.

To evaluate shortened San Francisco street forms on the pinned EAS input,
run the following in a separate review directory after staging the data.

```sh
EAS_ALIASES=1 HOLDOUT=sites LOCAL_SITES=sf-eas bash scripts/index.sh CA
```

This opt-in dbt step adds keys for final PARK written as PK and for a
missing final cardinal direction after a common street type. It keeps a
short key only when a single EAS row produces it and no point already
has that key. It preserves the original street, source ID and coordinates
in the SDB value. Short keys require a matching city or ZIP because a
road in another county may have the same number and abbreviated name.
Rebuild any previous experimental index to add this flag. Use the updated
reader with the new index. Canonical point keys remain unchanged.
Review ambiguous queries before enabling this in a broader build.
