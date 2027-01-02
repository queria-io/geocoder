# Evaluation contract

Run from countries/ca. Keep reference rows and predictions outside version control. Use Python 3.12, Shapely 2.2.0, DuckDB 2.0.1 and Node 24.

```sh
python bench/manitoba.py .cache/mb
python bench/prepare.py housing .cache/mb
python bench/prepare.py variants "$STATCAN_GEO"
node_modules/.bin/tsx bench/test.ts
```

[Manitoba assessment boundaries](https://open.canada.ca/data/en/dataset/a9eb51a1-e656-fad7-82bd-c1b33744a985) supply housing counts, civic descriptions and polygon geometry. Contains information from the Government of Manitoba, licensed under the [OpenMB Information and Data Use License](https://manitoba.ca/asset_library/en/legal/OpenMB-Information-Data-Use-Licence.pdf). Select dwellings with civic-like descriptions and valid geometry, exclude the two ODA provider cities and repeated normalized addresses, then use an interior point. Legal descriptions may survive. The point is neither a surveyed entrance nor necessarily on the house. Large rural parcels can dominate the tail. Single and multi refer to dwelling counts on the assessment. A municipality can contain several postal towns.

Split by assessment municipality after removing its type to keep whole localities on the same side. SHA-256 of ca1|town modulo five using the first eight hex digits selects confirmation bucket zero. Do not inspect confirmation inputs until the method is fixed. Reuse cached pages for reproduction as the live service is mutable. No assessment rows enter the index. NRN road coordinates come from line geometry, mostly federal GPS in MB. The provenance of the side number bounds is less clear. Report separately from verified independent building truth.

ODA variants are circular tests of extraction and matching. Two spellings per selected row, 300 per file where available. Compare on exactly the same rows, include unanswered inputs in all-input rates and compute distance percentiles over answered rows. A top-k hit requires a numbered match in the same normalized town and province within 100 m. A city comparison by string cannot resolve historic or postal aliases.

## Regional controls

Use the same stage as the index build. Run `python bench/roads.py "$STATCAN_GEO"` and `python bench/yukon.py "$STATCAN_GEO"` to produce endpoints and yukon inputs, respectively. For example, `node_modules/.bin/tsx bench/local.ts endpoints 300 NL,YT,NU` groups the first 300 rows by region, pattern and source. Endpoint tests check round trips. In YT, evaluate the same civic records with and without the point layer. After inclusion those records are no longer withheld.

## Local Photon control

The MB control isolates source and search effects. It uses the same point data with source locality names. Photon does not model NRN ranges directly. The offline adapter expands parity-compatible numbers along the full line using DuckDB interpolation. It excludes intervals spanning 1,000 or more numbers to limit import expansion. Some ranges have hundreds of thousands of numbers. These synthetic candidates do not establish an address exists. This custom import is different from a stock OSM extract.

Use Java 21 and [Photon 1.3.0](https://github.com/komoot/photon/releases/tag/1.3.0). Run the following in a fresh local directory for comparison artifacts, with P pointing there and the working directory here. The import command replaces any Photon database at its destination.

```sh
python bench/photon.py "$STATCAN_GEO" "$P/mb.jsonl"
java -Xmx3g -jar "$P/photon-1.3.0.jar" import -data-dir "$P/mb" -import-file "$P/mb.jsonl"
java -Xmx3g -jar "$P/photon-1.3.0.jar" serve -data-dir "$P/mb" -listen-ip 127.0.0.1
# In another shell
node_modules/.bin/tsx bench/compare.ts dev 500
node_modules/.bin/tsx bench/local.ts dev 500 MB local
```

## Local workerd measurements

Run `node_modules/.bin/tsx bench/workerd.ts 50 100 MB` with the variants file prepared. Replace 100 with 0 to remove the simulated delay per read. Replace MB with ON to exercise the largest index. The first input repeats once, then distinct list positions follow. The last request is a batch of 25. JP runs a storage control against the Japanese two-row town fixture. It does not execute a national Japanese address lookup.

Use Linux with 100 clock ticks per second. The process counters include runtime and inspector overhead. V8 heap and backing sizes are samples after responses. The stage counter counts transitions from zero to active reads, so only the delayed single requests approximate sequential depth. Neither memory statistic proves compliance with production limits.

## Additional input controls

Run `python bench/practical.py` after preparing variants, then `node_modules/.bin/tsx bench/local.ts practical 18957`. These tests reuse the base rows. The script removes commas, adds unit suffixes, applies the abbreviation dictionary, folds accents, introduces a conflicting postal code, mistypes the town, prepends a building label or omits the region. The last three are negative controls. Abbreviation and accent variants include only changed streets. This produces 18,957 records with SHA-256 52fe528148edf0a95b69eb714c1309abae80ff02a22e79a85b22ece11b0fb3ab for this snapshot.

## Register diagnostic

Use the December 2026 stage. Select up to 300 eligible building-reference records per region by deterministic hash of the representative address ID after grouping units. Generate a civic locality version without a postal code and a mailing locality version with it. Both retain the official street. In particular this does not test a separate mailing street or rural delivery instructions. These records are not independent truth. The old layers may share sources with the register. Including the register turns this into a matching test.

```sh
python bench/register.py "$STATCAN_GEO"
all=AB,BC,MB,NB,NL,NS,NT,NU,ON,PE,QC,SK,YT
REGISTER=0 node_modules/.bin/tsx bench/local.ts register 7800 "$all" oldRegister
node_modules/.bin/tsx bench/local.ts register 7800
python bench/weighted.py population.csv oldRegister register
```

Supply a CSV with columns region (two-letter code) and population (2021 Census count), exactly one row per province or territory. Columns in the report give equal-region and population-weighted rates. Each uses the eligible records within each region. Treat the rates only as diagnostic. The postal and non-postal variants differ in municipality too.

For the augmented regional comparison, append `--register` to the Photon preparation command. Use a fresh directory for this import. The adapter uses one CSD name per location and no postal code for the Manitoba assessment control. The evaluation queries for this comparison have no postal codes.

To verify the two layers, run `bash scripts/register.sh` again and compare the inventory from `python scripts/verify.py`. Never combine a stale manifest with a new data file. For the first release without the register use f61145a and dataset-statcan 4f89a89. Only that pair reproduces the initial release inventory.

## External parcel controls, December 2026

Use a separate directory outside the index stage. The six inputs are pinned in parcels.sha256. The publishers can replace files without changing URLs. A changed digest requires a new snapshot, review and split. Do not put individual rows in version control. Use the Python environment from the build with the same spatial extension directory. Allow 5 GB of temporary storage in addition to the free space reserve.

```sh
P="$PWD/.cache/parcels"
python bench/fetch_parcels.py "$P"
python bench/parcels.py "$P" QC AB BC
python bench/parcel_split.py
python bench/overlap.py "$STATCAN_GEO"
```

* [Québec 2026 property roll](https://www.donneesquebec.ca/recherche/dataset/roles-d-evaluation-fonciere-du-quebec) and [municipal directory](https://donneesouvertes.affmunqc.net/repertoire/MUN.csv), Ministère des Affaires municipales et de l'Habitation, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Adapted for assessment matching. The structure PDF in the GeoPackage archive describes reference points derived from the visual centre encoded in the assessment identifier. Some are adjusted manually. The ministry checks positions against cadastre and orthophotos. Use unflagged single points in NAD83, treating coordinates as approximate WGS84. Join the official street type, article and direction dictionaries. Select positive dwelling counts and a single civic number without a suffix. Exclude the eight ODA provider city names. Do not attempt to reidentify redacted parties.
* [Calgary assessment](https://data.calgary.ca/d/4bsw-nn7w), 2026 residential assessment class and land with improvements. Compute an interior point of the valid parcel polygon. The classification does not establish occupancy. Contains information licensed under the [Open Government Licence – City of Calgary](https://data.calgary.ca/d/Open-Data-Terms/u45n-7awa).
* Vancouver [assessment parcels](https://opendata.vancouver.ca/explore/dataset/property-parcel-polygons/) joined to the [2026 tax report](https://opendata.vancouver.ca/explore/dataset/property-tax-report/) by land coordinate. Keep residential or residential inclusive zoning and take a polygon interior point. Zoning is a proxy, not proof of a dwelling. Contains information licensed under the [Open Government Licence – Vancouver](https://opendata.vancouver.ca/pages/licence/).

Drop duplicate normalized addresses, repeated source identifiers and repeated coordinate pairs. Split by municipality in QC and by 0.02-degree cell in AB and BC. The low 64 bits as returned by DuckDB md5_number_lower of parcel-v1|group modulo five select bucket zero for checks. Order by MD5 of parcel-v1|source ID and retain up to 3,000 development and 10,000 check rows per region. Parcel boundaries can cross cells. The controls provide no postal code. The output files are private. Raw reference coordinates, polygons, street labels and source records are never fed to a search index.

**Do not describe these as independent national accuracy.** The city rolls and parcel maps are external to the build but the original providers may overlap. Compare distinct coordinate pairs rounded to five decimals to flag possible reuse. A collision does not prove copying, and absence of a collision does not certify independence. Report the regions and cohorts separately.

Run `python bench/ontario.py "$P"` before splitting to include the separate Ontario mixed-use control. [Niagara Falls](https://www.arcgis.com/home/item.html?id=6a75d3ef19754dbf8ee23ff53fff04b0) maintains parcel polygons from tax parcels, land registration and plans. Contains information licensed under the [Open Government Licence – Niagara Falls](https://open.niagarafalls.ca/pages/terms-of-use). Use polygon interior points and the same cell split as Vancouver. This is a mixed parcel control with no occupancy flag. Niagara Region contributes address points to ODA. The municipality and region may share inputs. The digest includes the final empty page.

To reproduce the blockface comparison add both `--register --blockface` to the Photon exporter. Reimport into a fresh directory. This compares the available address, blockface and range candidates. Photon does not have the theoretical Manitoba grid decoder or a separate short-street document. Use `bench/compare.ts dev 5000 blocks-full` and the matching first 5,000 development rows in `bench/local.ts`. The requestedNumber field checks the civic token on simple number-first queries. Report that diagnostic separately from distance and candidate granularity.

For the Manitoba extension at revision 5debdb2, select lines 5001 through 7000 inclusive of dev.jsonl, retaining their line endings, in .cache/extension.jsonl. This is a new slice of development municipalities. Earlier municipality separation still applies to test.jsonl. The extension can share a municipality with development cases. It does not constitute a new geographic holdout.

```sh
run=node_modules/.bin/tsx
sed -n '5001,7000p' .cache/dev.jsonl > .cache/extension.jsonl
for version in 0 1 2 4 5 6 7 8 9; do
  RECOVERY=$version $run bench/local.ts dev 5000 MB alt$version
done
python bench/deltas.py alt0 alt1 alt2 alt4 alt5 alt6 alt7 alt8 alt9
$run bench/local.ts extension 2000 MB ruralFresh
$run bench/compare.ts extension 2000 fresh
$run bench/local.ts test 500 MB ruralCheck500
$run bench/compare.ts test 500 blocks-test
$run bench/local.ts test 35918 MB localityRepeat
for region in QC AB BC ON; do
  $run bench/local.ts "$region-dev" 3000 "$region" "$region-finaldev"
  $run bench/local.ts "$region-check" 10000 "$region" "$region-final"
done
```

## Isolated OSM comparator

[GraphHopper Canada distribution](https://download1.graphhopper.com/public/north-america/canada/index.html), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Keep the source, derived extract, imported database and comparison results outside the serving and evaluation-data pipelines. Use only the downloaded release for this comparator. Never infer reference coordinates from it. The filter keeps Place objects explicitly assigned to the state Manitoba. It omits documents with no state, including many administrative features, and removes cross-border competition. Results characterize this regional extract.

```sh
cd "$P"
name=photon-dump-canada-release-261227.jsonl.zst
curl --fail --output "$name" "https://download1.graphhopper.com/public/north-america/canada/$name"
echo "ac062c2c36b1da28ba9a86341bad67d1  $name" | md5sum -c -
cd -
zstd -dc "$P/$name" | python bench/photon_distribution.py > "$P/osmmb.jsonl"
test ! -e "$P/osmmb" && java -Xmx3g -jar "$P/photon-1.3.0.jar" import -j 3 -data-dir "$P/osmmb" -import-file "$P/osmmb.jsonl"
java -Xmx3g -jar "$P/photon-1.3.0.jar" serve -data-dir "$P/osmmb" -listen-ip 127.0.0.1
```

Run compare.ts with test 500 osm-test, extension 2000 osm-fresh and dev 5000 osm-dev on the local service. The adapter only infers coordinate types for the custom import. Do not interpret a zero point count for the OSM control as evidence of a particular coordinate type.

With both local .rows files from the same ordered queries run `python bench/paired.py test localityRepeat photon-blocks-repeat`. The inputs must be the full test split in identical order. The code checks cohort metadata, which cannot detect a permutation inside a cohort. Pairs 10 and 01 count hits by only the first and only the second system respectively. The common-answer summaries restrict both systems to their shared answer population. The percentile interval resamples whole assessment municipalities with replacement 2,000 times (Python Random seed 122) and recomputes the percentage-point difference. It describes sensitivity to municipality mix within the observed sample. It does not account for data lineage or national sampling bias.

### Assessment geometry sensitivity

From the same private assessment download and unmodified 5debdb2 result rows, run

```sh
python bench/extent.py .cache/mb test 35918 localityRepeat photon-blocks-repeat
python bench/proximity.py "$STATCAN_GEO"
```

The first script checks the assessment digest and representative points. The maximum great-circle distance from the reference to any polygon vertex is a size diagnostic. Each numbered band ends at that many metres and excludes smaller bands. Compact means at most 100 m, matching the benchmark threshold. The groups may contain multipart parcels. This is neither the true building position nor a confidence interval.

The second script measures sensitivity to coordinate reuse. Use the four external check splits and the Manitoba test split with their original run tags. Count each reference once if any staged ODA point, NAR building point or fallback blockface is within 0.2, 1 or 5 m. Source counts can overlap. The test deliberately includes possible neighbors, without requiring an address match. The retained subset is biased against close answers. Coincidence does not establish a shared source and exclusion cannot establish independence. No parcel features or flags are available at search time.

### Spelling replay

Use the December register, grid and original local Photon blockface import. The Manitoba method was frozen at dd95060 before scoring lines 7001 through 10000 of the development municipalities. Repeating previously scored controls measures regression. The extra slice is fresh within the same municipalities. Neither is geographically independent national evidence.

```sh
run=node_modules/.bin/tsx
out=.cache
sed -n '7001,10000p' "$out/dev.jsonl" > "$out/validation3k.jsonl"
sha256sum "$out/validation3k.jsonl"
$run bench/local.ts dev 5000 MB evidenceDev
$run bench/local.ts extension 2000 MB evidenceExtra
$run bench/local.ts test 35918 MB evidenceRepeat
$run bench/local.ts validation3k 3000 MB evidence3k
RECOVERY=9 $run bench/local.ts validation3k 3000 MB baseline3k
$run bench/compare.ts validation3k 3000 evidence3k
python bench/deltas.py baseline3k evidence3k
python bench/paired.py validation3k evidence3k photon-evidence3k
python bench/paired.py test evidenceRepeat photon-blocks-repeat
python bench/extent.py .cache/mb test 35918 evidenceRepeat photon-blocks-repeat
python bench/test_evidence.py
```

SHA-256 of validation3k.jsonl is e7c62e5025cdbc544e8767c23e35966c6eee5d488037986f3714c5ae0cf98728. Use RECOVERY=9 for the previous matcher. Earlier replay steps 0 through 9 remain available.

### Kingston address coverage

Contains information licensed under the [Open Data Licence – City of Kingston](https://www.cityofkingston.ca/documents/10180/144997/CityofKingston_OpenDataLicense.pdf). Read the [additional terms and data description](https://www.arcgis.com/home/item.html?id=4c2e77dc07614be39db165eeedcad584). The outlines are conceptual and intended for general analysis. Do not use them for building or legal purposes, surveying or precise measurement. This test uses address labels only. Restrict to existing medium and high density residential buildings digitized from imagery. Exclude site plans, invalid or empty polygons, repeated building identifiers, duplicate normalized labels and non-simple civic formats. No name or contact fields are requested. Only the civic label, density class and source IDs enter the local control file. The index never reads this file.

```sh
python bench/kingston.py .cache/kingston-source
node_modules/.bin/tsx bench/kingston.ts
```

The first command verifies the ordered page digest including the terminal page. If the live service changes, review the edition and licensing before repinning. Compare full search, a run filtering ODA points and shared autocomplete keys, and a run restricted to NRN road keys. Removing the mixed suggestions also suppresses some register aliases, so the resulting difference is not an estimate of the pure ODA effect. Kingston supplies data to ODA. This control cannot certify independent accuracy, building occupancy or unit resolution.

### Ontario municipality labels

Run at 3f7054c. The local test uses 1,000 NRN left-side endpoints, ordered by the hash of on1 and the feature ID, with full and shortened names. Endpoints already appear in the index. They test the ability to recover a label. Several roads can claim a number. For independent reproduction of the older proximity audit use the original regional scores from 5debdb2.

```sh
run=node_modules/.bin/tsx
python bench/ontario_roads.py "$STATCAN_GEO"
RECOVERY=11 $run bench/local.ts ontario-roads 2000 ON onBefore
RECOVERY=12 $run bench/local.ts ontario-roads 2000 ON onAfter
$run bench/local.ts ontario-roads 2000 ON onBounded
RECOVERY=11 $run bench/kingston.ts
$run bench/kingston.ts
$run bench/local.ts ON-check 3065 ON onReplay
```

Endpoint input SHA-256 is 98b254009cf4271cf04c6e9446d28074f73cbcecd683eaebe55970cedb1ae404. RECOVERY=12 is the experimental unbounded road variant. The default uses a 1 km bound. For the original register check use `$run bench/local.ts register 7800 AB,BC,MB,NB,NL,NS,NT,NU,ON,PE,QC,SK,YT finalEvidence`.

### Residential building controls in Nova Scotia

Contains information licenced under the [Open Government Licence—Halifax](https://data-hrm.hub.arcgis.com/pages/open-data-licence).
Join [Building Details](https://www.arcgis.com/home/item.html?id=255ffc6d20734218a6647d6ba18ccfda) to [Buildings](https://www.arcgis.com/home/item.html?id=1f73c9ad861a4fd9998c097d3544c08e) by building ID. Use private storage outside Git. An interrupted download resumes by edition. A STOP file indicates a host restriction. Stop requests even across editions. Compare edition metadata and hashes before interpreting results.

```sh
python bench/halifax.py fetch "$HRM"
python bench/halifax.py prepare "$HRM"
python bench/halifax_audit.py "$STATCAN_GEO"
node_modules/.bin/tsx bench/local.ts hrmDev 3000 NS hrmFull
ROADS_ONLY=1 node_modules/.bin/tsx bench/local.ts hrmDev 3000 NS hrmRoad
```

Only residential uses with a positive dwelling count qualify. Single and multiple refer to the number of dwellings. Select footprints coded PH (photogrammetric) from NSGC, HRMDM and HRMGIS. Reject repeated building IDs and duplicate address keys in the filtered details, repeated eligible polygons per linked ID, multipart or invalid shapes and duplicate interior points at six decimals. Use an interior point of the footprint, which may differ from a door or road access point. Split by community with SHA-256 of hrm-1|COMMUNITY modulo five, holding out residue zero. Order by the same seeded hash of building ID.

The city metric compares the supplied community to the returned label. The regional municipality includes many communities. A municipality label can disagree with a valid community. The building uses incorporate civic addressing, and the address index has local contributors. Exact coordinate collision counts at five and six decimals cannot exclude shared upstream records. Treat these rows as a housing control. Keep all rows out of index generation, and keep confirmation rows closed.

### Manitoba street checks

```sh
run=node_modules/.bin/tsx
sed -n '10001,13000p' .cache/dev.jsonl >.cache/compactFresh.jsonl
RECOVERY=13 $run bench/local.ts compactFresh 3000 MB compactBase
$run bench/local.ts compactFresh 3000 MB compactFresh
$run bench/compare.ts compactFresh 3000 compactFresh
python bench/paired.py compactFresh compactFresh photon-compactFresh
$run bench/local.ts test 35918 MB compactRepeat
python bench/extent.py "$ASSESSMENTS" test 35918 compactRepeat photon-blocks-repeat
$run bench/neighbours.ts test evidenceRepeat compactRepeat
```

Use the local Manitoba Photon import for compare.ts. The fresh slice is a development sample. Its SHA-256 is 4d1d1a2e85aeb57d70ef8cb53b4765cc83ef47a2f1c8b8d26f53f6818880f33b. The repeat uses previously scored municipalities. Neighbour strata list added answers, matching city labels, distances up to 100 m and distances over 1 km, in that order.

For the Halifax label audit run `node_modules/.bin/tsx bench/halifax_labels.ts`. Use the 2026-12-30 snapshot. The concatenated SHA-256 values in ascending object ID page order were 53264ea9834d86e9dc7328e37d703791752891d58cc0a742c5e42d024bacb647 for BuildingDetails and d9cb1cb00652a0e44a00eb2bb534ad3c391a97ef7c5d289879b732c71cefa2d2 for Buildings. The dev and confirmation file hashes were edadf2a9ac9f0b5e536b468ac44d386b499cd2f27b7722712b76410a9b887514 and 955755dcc35c7f015b71e8e7d065fb32016d2e8ead2a8dfcf2257ac2d39e6782.

### Street evidence experiments (2026-12-30)

Use the same Manitoba input order, SDB files and local Photon import described above. The older neighbours diagnostic defaults to recovery 15 for replay. Recovery 16 rejects a scattered band, 17 also accepts compact bands without a number gap limit, 18 caps that extension, and 19 adds the exact qualified-subdivision fallback. The unbounded option is for ablation only.

```sh
run=node_modules/.bin/tsx
for n in 15 16 17 18 19; do
  RECOVERY=$n $run bench/local.ts dev 5000 MB st$n
done
RECOVERY=13 $run bench/local.ts test 35918 MB evidenceRepeat
RECOVERY=15 $run bench/local.ts test 35918 MB compactRepeat
$run bench/local.ts test 35918 MB streetRepeat
python bench/street_deltas.py evidenceRepeat compactRepeat streetRepeat
python bench/extent.py "$ASSESSMENTS" test 35918 streetRepeat photon-blocks-repeat
sed -n '13001,16000p' .cache/dev.jsonl >.cache/stFresh.jsonl
RECOVERY=15 $run bench/local.ts stFresh 3000 MB stBase
$run bench/local.ts stFresh 3000 MB stFresh
$run bench/compare.ts stFresh 3000 stFresh
python bench/paired.py stFresh stFresh photon-stFresh
```

The additional development file has SHA-256 37316d9e0e051ef785c2df609a449d4cd9d7f6e88579ef5aef32502eaea6815f. Never interpret a replay as a new confirmation sample.

### Repentigny building control

Adapted from [Ville de Repentigny, Bâtiments](https://www.donneesquebec.ca/recherche/dataset/c14d1ead-6b64-4088-ba19-37376724f7cd) and [Québec, MAMH property roll](https://www.donneesquebec.ca/recherche/dataset/roles-d-evaluation-fonciere-du-quebec), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Use the verified qc.zip and extracted qc.gpkg from the private provincial controls. Keep the municipal file and all derived rows out of the index and Git.

```sh
python bench/repentigny.py "$CATALOG"
python bench/halifax_audit.py "$STATCAN_GEO" QC
node_modules/.bin/tsx bench/local.ts rptDev 3000 QC rptFull
ROADS_ONLY=1 node_modules/.bin/tsx bench/local.ts rptDev 3000 QC rptRoad
```

The municipal category combines residential and commercial buildings. Require a unique normalized address join to a roll record with dwellings in municipality 60013. Use the roll for eligibility and unit count only. Keep valid single polygons and use an interior point. The source feature ordinal is zero-based within the pinned GeoJSON. Split on the street label after removing the leading number, using SHA-256 seeded with rpt1| modulo five, with zero held out. Order by seeded roll ID hash. Development and holdout SHA-256 values are 4773347fea8287d15d589cc9c7b3173eab0ccbc78e898fe0d237f9a01fed698e and 5b15c04c8d595721ee3dffa20847b510ecb350fc975972a261f04534620866a0. The city also supplies civic data to ODA. This is a separate control with strong selection bias towards matching labels.

### Manitoba locality experiments

From a staged register and road build, refresh the auxiliary layer with `REGIONS=MB LAYERS=AUX STAGED=1 bash scripts/register.sh`. For isolated reproduction, run `REGION=MB REGISTER=2 python scripts/project.py` and `REGION=AUX-MB node_modules/.bin/sdb build` in order. The local runner requires the other Manitoba layers. Recovery 19 is the previous method. Option 20 adds directional ordinals, 21 adds local variants, 22 adds the ending index, and 23 restricts inferred directions.

```sh
run=node_modules/.bin/tsx
sed -n '16001,26000p' .cache/dev.jsonl >.cache/geo10k.jsonl
sed -n '26001,29000p' .cache/dev.jsonl >.cache/locFresh.jsonl
for n in 19 21 22 23; do
  RECOVERY=$n $run bench/local.ts geo10k 10000 MB geo$n
done
RECOVERY=19 $run bench/local.ts test 35918 MB streetRepeat
$run bench/local.ts test 35918 MB safeRepeat
python bench/deltas.py streetRepeat safeRepeat
python bench/exclusive.py "$ASSESSMENTS" test safeRepeat photon-blocks-repeat
python bench/extent.py "$ASSESSMENTS" test 35918 safeRepeat photon-blocks-repeat
RECOVERY=19 $run bench/local.ts locFresh 3000 MB locBase
$run bench/local.ts locFresh 3000 MB locFresh
$run bench/compare.ts locFresh 3000 locFresh
python bench/paired.py locFresh locFresh photon-locFresh
```

The first slice has SHA-256 efd20a2857232551cf28ac3d7f66f4ce2ea5f30322ff173098173d9eea6694ee. The second has 6b764327e140ffe096849bacaa1cdb573d68487de30069595c056f6e315363d0. Both are development rows. The older repeated municipalities were used for failure analysis. The exclusive diagnostic counts answers unique to either engine on compact parcels, splitting at 100 m and 1 km. It uses aggregate comparison flags only. No comparator coordinate or name enters the search projection.

### Winnipeg parcel control

Contains information licensed under the [Open Government Licence – Winnipeg](https://data.winnipeg.ca/open-data-licence). Use [Assessment Parcels](https://data.winnipeg.ca/Assessment-Taxation-Corporate/Assessment-Parcels/d4mq-wa44) separately from OpenMB. Winnipeg is excluded from that earlier comparison. Set WPG to a private directory outside the index stage. Do not publish the individual records.

```sh
python bench/winnipeg.py fetch "$WPG"
python bench/winnipeg.py prepare "$WPG"
python bench/halifax_audit.py "$STATCAN_GEO" MB
node_modules/.bin/tsx bench/local.ts wpgDev 3000 MB wpgFull
ROADS_ONLY=1 node_modules/.bin/tsx bench/local.ts wpgDev 3000 MB wpgRoad
```

The API updates daily. The download uses selected fields, sorted page offsets and the source update timestamp, checks counts and verifies that the timestamp remained stable. Resume only the same edition. Stop requests on a STOP file. For the 2026-12-30 run, rowsUpdatedAt was 1798624847 and the concatenated SHA-256 was cb9ff3171d436a940bf406e1f7db11a3b931137feb6ff54b2f48fe5c55f82835. Other revisions need separate reporting.

Require a residential primary class and positive dwelling count. Use a single valid parcel polygon, with an interior point computed locally. Construct the civic input from number, suffix, name, type and direction. Exclude repeated roll identifiers, normalized addresses or rounded interior points. The comparison is at building address granularity. Single and multi refer to reported dwelling counts. The street split hashes wpg1| plus the upper-case street label stripped to ASCII letters and digits, reserving residue zero modulo five. Order by the same SHA-256 seed with roll identifier. Development SHA-256 was 4b4cddca196c961d0662ba783906422f53e9188d7886fa2f334476f6ca4789fc and holdout cf28008ed513cb6972bb2dfa5aedb669f3a066981a4d6cffacdade8ccfd9498f.

The point indexes and assessment control share many coordinates. Use this to study coverage and the effect of withholding points. Do not interpret the scores as independent accuracy.

### Manitoba point gaps

Use the same local Manitoba register and Photon 1.3.0 import. Recovery 23 denotes the prior matcher, 24 adds ending-based direction checks and municipality display consistency, and 25 adds bilingual point variants. The diagnostic uses the repeated parcel set. It selects previous misses on compact parcels where the comparator answered within 100 m. It then searches only the register, using a 100 m spherical radius from the assessment reference and exact civic number. The nearest such point is diagnostic evidence. It could still belong to a different property. Comparator coordinates are never passed to the matcher. The city-label transition counts cover all repeated answers.

```sh
run=node_modules/.bin/tsx
RECOVERY=23 $run bench/local.ts test 35918 MB safeRepeat
$run bench/local.ts test 35918 MB variantRepeat
python bench/point_gaps.py "$ASSESSMENTS" "$STATCAN_GEO" test safeRepeat photon-blocks-repeat variantRepeat
python bench/extent.py "$ASSESSMENTS" test 35918 variantRepeat photon-blocks-repeat
sed -n '29001,39000p' .cache/dev.jsonl >.cache/v10k.jsonl
sed -n '39001,42000p' .cache/dev.jsonl >.cache/vFresh.jsonl
for n in 23 25; do
  RECOVERY=$n $run bench/local.ts v10k 10000 MB vx$n
done
RECOVERY=23 $run bench/local.ts vFresh 3000 MB vBase
$run bench/local.ts vFresh 3000 MB vFresh
$run bench/compare.ts vFresh 3000 vFresh
python bench/paired.py vFresh vFresh photon-vFresh
```

SHA-256 for the two files, in order, is 49dde4bd7139b90e463bf8a4fe1d8b38d67d856528627e4fb941449873fae3c7 and 5574b0bd5b75e997c6228f27f5f032b8e8a568962d638768cf6ebd6d1c70d762. Both are development samples. Keep the raw files private.

For the city-label audit, generate the two register runs in the same order and compare changed labels on existing answers. The script replays both methods with codes included and prints only totals.

```sh
regions=AB,BC,MB,NB,NL,NS,NT,NU,ON,PE,QC,SK,YT
RECOVERY=23 $run bench/local.ts register 7800 "$regions" locNational
$run bench/local.ts register 7800 "$regions" vNational
$run bench/label_changes.ts register locNational vNational
$run bench/label_changes.ts test safeRepeat variantRepeat
```

### Manitoba road labels and number bands

Use recovery 25 explicitly to reproduce the preceding baseline. Recovery 26
adds road allowance and provincial route forms, 27 lets an unsuccessful
point band reach the later matching stages, and 28 adds joined words.
Use the same Manitoba Photon import with register and blockface points as
above. The additional development slice has SHA-256
`0c33fe9f5bfbfb17b877cf02f995a0feca886da717c2cc7239c633574760aec4`.

```sh
run=node_modules/.bin/tsx
RECOVERY=25 $run bench/local.ts test 35918 MB variantRepeat
RECOVERY=28 $run bench/local.ts test 35918 MB roads28
python bench/deltas.py variantRepeat roads28
python bench/point_gaps.py "$ASSESSMENTS" "$STATCAN_GEO" test variantRepeat photon-blocks-repeat roads28
python bench/extent.py "$ASSESSMENTS" test 35918 variantRepeat roads28 photon-blocks-repeat
python bench/paired.py test roads28 photon-blocks-repeat
sed -n '42001,45000p' .cache/dev.jsonl >.cache/roadFresh.jsonl
RECOVERY=25 $run bench/local.ts roadFresh 3000 MB roadBase
RECOVERY=28 $run bench/local.ts roadFresh 3000 MB roadFresh
python bench/deltas.py roadBase roadFresh
$run bench/compare.ts roadFresh 3000 roadFresh
python bench/paired.py roadFresh roadFresh photon-roadFresh
RECOVERY=28 $run bench/local.ts register 7800 AB,BC,MB,NB,NL,NS,NT,NU,ON,PE,QC,SK,YT roadNational
```

### Blockface street coverage

Build the auxiliary index from staged sources. Use the same Photon import
and assessment data as above. Run recovery 28 with the old index for an
I/O baseline. The added labels are unused at recovery 28. The diagnostic
counts exact normalized street and locality combinations in NRN and NAR
building points. A missing combination can also reflect a naming mismatch.
The range check only tests numeric containment, before parity or geometry.

```sh
STAGED=1 LAYERS=AUX REGIONS=MB bash scripts/register.sh
run=node_modules/.bin/tsx
RECOVERY=28 $run bench/local.ts test 35918 MB roads28
RECOVERY=31 $run bench/local.ts test 35918 MB block31
python bench/deltas.py roads28 block31
python bench/point_gaps.py "$ASSESSMENTS" "$STATCAN_GEO" test roads28 photon-blocks-repeat block31
python bench/extent.py "$ASSESSMENTS" test 35918 roads28 block31 photon-blocks-repeat
python bench/paired.py test block31 photon-blocks-repeat
sed -n '45001,48000p' .cache/dev.jsonl >.cache/rangeFresh.jsonl
RECOVERY=28 $run bench/local.ts rangeFresh 3000 MB rangeBase
RECOVERY=31 $run bench/local.ts rangeFresh 3000 MB rangeFresh
$run bench/compare.ts rangeFresh 3000 rangeFresh
python bench/paired.py rangeFresh rangeFresh photon-rangeFresh
RECOVERY=31 $run bench/local.ts register 7800 AB,BC,MB,NB,NL,NS,NT,NU,ON,PE,QC,SK,YT rangeNational
```

Development slice SHA-256 is `c0813b66b7d3bf673c097ac5270191bda15f487d0b51da45736b8d115f78dc5d`.

### Thunder Bay building control (Ontario)

Contains information licensed under the [Open Data Licence – The Corporation of the City of Thunder Bay](https://www.thunderbay.ca/city-hall/thunder-bay-open-data/).
The city's [building footprints](https://www.arcgis.com/home/item.html?id=cc7cb51753384ca99e566834cd48924b)
come from aerial digitization, LiDAR and legal building plans.
[Municipal addresses](https://www.arcgis.com/home/item.html?id=edd16d2e45804345a9f3189a2b52f453)
supply labels only. No address point geometry is requested. Both editions
were described as updated on 2026-11-24. Keep the downloads and both
splits outside version control. Do not feed them to an index builder.

```sh
python bench/thunder_fetch.py "$TB"
python bench/thunder.py "$TB"
python bench/thunder_overlap.py "$STATCAN_GEO"
node_modules/.bin/tsx bench/local.ts tb-dev 29971 ON tbDev
ROADS_ONLY=1 node_modules/.bin/tsx bench/local.ts tb-dev 29971 ON tbRoads
```

Use a separate directory for each revision. The downloader pins the edit
timestamps, checks counts and paginates by object ID. Stop on a STOP file.
The split builder checks the concatenated page hashes. Require one address
RSN and one residential building Prop_RSN per key. Use the city's single
and multi-family classifications. Exclude conflicting address components,
suffixes, ambiguous joins, invalid polygons and repeated normalized labels
or locations rounded to six decimals. The reference is a Shapely 2.2.0
interior point of the footprint, not an entrance. The five-way street split
uses SHA-256 of `tb1|` plus uppercase alphanumeric street text, reserving
residue zero for confirmation. The ordering hashes the same seed with
property, building and address identifiers. The sample excludes residences
sharing a property ID. Avoid interpreting it as representative of apartments.

| Split | Rows | SHA-256 |
|---|---:|---|
| Development | 29,971 | 3f0ebb3aa0e2479f20323693b53c30b86ece4acee6435d989ee8a5681cc0de44 |
| Reserved | 6,774 | 8d4b330b1351bd5ce34f6519e9b4b770879588eaf61f00011082811b0aba4e0e |

For the Ontario comparison, use the already prepared development controls.
Recovery 31 is the baseline for Thunder Bay. The road-only run restricts
keys to road ranges and short streets. Kingston measures labels only.

```sh
run=node_modules/.bin/tsx
for version in 31 32; do
  RECOVERY=$version $run bench/local.ts tb-dev 29971 ON tb$version
  RECOVERY=$version $run bench/local.ts ontario-roads 2000 ON on$version
  RECOVERY=$version $run bench/kingston.ts
done
python bench/deltas.py tb31 tb32
python bench/deltas.py on31 on32
RECOVERY=32 $run bench/local.ts register 7800 AB,BC,MB,NB,NL,NS,NT,NU,ON,PE,QC,SK,YT tbNational
```
