# Residential assets and completion sites

Snapshot prepared 30 December 2026 UTC. This is selective council coverage. No UPRN, resident, current occupancy, tenure or entrance is inferred. The API distinguishes a site coordinate from a postal representative.

|Area|Records|Coordinates|Evidence|
|---|---:|---|---|
|Bristol|26,608|Area centroid inside a council property polygon|ownership_parcel_centroid|
|Nottingham|1,992|Postcode representative only|asset_label_postcode|
|East Suffolk|140|Council completion site point|single_home_completion_site|

Use the complete label including the locality. In Bristol a supplied matching BS postcode also permits a single street line. Comma-separated unit and building components are preserved. For East Suffolk use the full numbered address including its parish. The parser folds case, punctuation and spaces. A supplied postcode must agree to select the new record. A Nottingham query with a postcode keeps the existing postal lookup. Higher-priority property and listed-building matches can take precedence. The 21,613 shorter aliases are additional search keys for these records, not additional dwellings. A unique alias within the selected data does not establish citywide uniqueness.

## Data and limitations

* [Bristol City Council, Council property ownership](https://www.arcgis.com/home/item.html?id=648197cf3bd54e58b6479769aafa026b), layer 2. [Open data policy](https://www.bristol.gov.uk/council/data-protection-and-foi/open-data). Six residential categories yielded 29,676 polygons. Require one valid ring, 30–1,200 square metres, an interior centroid with all vertices within 30 m, and a matching postal unit within approximately 500 m. The radius describes parcel extent only. Several dwellings can share a site. The separate council house point layer is excluded.
* [Nottingham City Council, Asset Register 2026](https://www.nottinghamcity.gov.uk/your-council/about-the-council/access-to-information/nottingham-data-hub/). Use the combined label for residential dwellings. Do not use the LLPG reference, UPRN or council coordinates. The postcode lookup uses [Open Postcode Geo with its original acknowledgements](REGISTERS.md).
* [East Suffolk Council, Housing Completions Net Additional Dwellings](https://www.arcgis.com/home/item.html?id=e1914c8f3e594aada8f96c89c593e88f). © East Suffolk Council, 2026. This Housing Completions Net Additional Dwellings dataset is licensed under the Open Government Licence 3.0. The 2018–2026 feed yielded 751 records with one permitted unit and one gross completion in the period. Require an explicit number, parish in the address, matching IP or NR postal unit and a site point within approximately 500 m. A development address can refer to the original site.

Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Bristol City Council and Nottingham City Council. Contains OS data © Crown copyright and database right 2026. The licence excludes personal data and third-party rights outside the grant. Do not use for direct marketing.

## Build and audit

See [input URL and SHA-256 manifest](scripts/estates.json). Live endpoints may change. Review licence, pagination, schema and row counts before updating pins. Files are private build inputs. Run the standard build and then `node --import tsx bench/estates.mjs`. The source record is the Bristol OBJECTID, the one-based Nottingham worksheet row including the heading, or the East Suffolk FID. British National Grid coordinates are transformed to WGS84. Keys with more than one candidate at the grouping stage are dropped.

## Evaluation

The existing 5,643-site panel was reused after this change. In both modes, all nine changed predictions are Bristol sites within 10 m of the reference centroid. Four of those sites have nearly identical ownership and application footprints (intersection over union above 0.99999999). Seven have at least 95% overlap, including the four. These two city sources may share underlying geometry. They cannot establish fully independent property accuracy.

|Bristol without postcode|Queries|Within 10 m before / after|Within 100 m before / after|
|---|---:|---:|---:|
|All sites|1,200|0.17% / 0.92%|52.08% / 52.58%|
|Excluding overlap of at least 95%|1,193|0.17% / 0.34%|52.14% / 52.31%|

Excluding every application with positive area overlap removes 28 cases and all changes. Predictions in Nottingham and Bradford are unchanged. East Suffolk has no independent panel here. No benchmark address or application polygon is used for indexing.
