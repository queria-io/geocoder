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
