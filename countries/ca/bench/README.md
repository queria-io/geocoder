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
