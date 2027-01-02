# English planning records and GB property coordinates

Research snapshot, 30 December 2026 UTC. This is a selective property index. Occupancy, residential use, entrance, current status and individual flats are unverified. Do not infer the identity of any resident. No personal or contact fields are included. Do not use for direct marketing.

## What a match means

Supply the complete numbered label with its locality, including comma separators. Case and whitespace are normalized. A supplied postcode must agree to return the planning UPRN. Request codes to see that identifier. The 20,679 new keys exclude exact duplicates of existing licensing keys. Other indexes can refer to the same places.

|Evidence|Keys|Meaning|
|---|---:|---|
|tree_register_uprn|1,806|One numbered label and one UPRN on a council tree record. The tree point must be within 50 m of the directory point. Only the directory point is returned.|
|planning_label_uprn|11|One label with a single UPRN on a direction record.|
|listed_feature_uprn|831|One council outline identifier linked by listing reference to a numbered Historic England feature and ONS built-up area. The two published points must be within 25 m.|
|planning_label_postcode|18,031|A label with a postcode. No UPRN assigned. Used only when more specific building and register lookups do not answer.|

A property point represents a directory identifier. Multiple units can share it. Postal points represent a postcode only. Do not pair multi-value lists by position. Only published single identifiers are used. Council codes must agree with the directory. Where supplied, the label postcode must match the directory for a direct link. The listing reference and UPRN must each occur once in the selected outline records. For the two council map extracts we also require a valid single ring containing the directory point or within one metre of it. Other councils use the national outline feed without that polygon check.

## Sources and reuse

Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Retain the acknowledgements here and in [REGISTERS.md](REGISTERS.md), including the ONS directory and Open Postcode Geo notices. Personal data and third-party rights outside the grant are excluded.

* Ministry of Housing, Communities and Local Government, Planning Data. [Article 4 direction areas](https://www.planning.data.gov.uk/dataset/article-4-direction-area), [trees](https://www.planning.data.gov.uk/dataset/tree) and [listed building outlines](https://www.planning.data.gov.uk/dataset/listed-building-outline). © Crown copyright and database right 2026. The contributing authorities are named in [authorities.json](scripts/authorities.json), keyed by organisation entity. Only selected authoritative pages are included.
* [Sevenoaks District Council](https://www.arcgis.com/home/item.html?id=b77cc4a911044620ae5f0803add29a89), HE, SDC, and [Forest of Dean District Council](https://www.arcgis.com/home/item.html?id=cf7fed6c91e54c23b4123f6875fd76f8), English Heritage. Open Government Licence.
* © Historic England 2026. Contains Ordnance Survey data © Crown copyright and database right 2026. The Historic England GIS Data contained in this material was obtained on 2026-12-29. The most publicly available up to date Historic England GIS Data can be obtained from HistoricEngland.org.uk.
* ONS Built Up Areas December 2024 EW BGG V2, [source](https://www.arcgis.com/home/item.html?id=8d5b9097972c41a2b3d84e2a10c9c8dc). Contains OS data © Crown copyright and database right 2026. Contains National Statistics data © Crown copyright and database right 2026.

## Rebuild and audit

Follow README.md. The build projects eleven regional ONSUD files, verifies [hashes](scripts/grid.json) and joins by UPRN before compiling SDB. It requires the pinned Python dependencies and the original snapshots. The [manifest](scripts/planning.json) records URLs and byte hashes. Live pages change. Review terms, field meanings, pagination and duplication before updating pins. Keep all source files, extracts, lookups and generated place filters private.

In the extracts, file identifies a manifest entry. Origin is a Planning Data entity or a council feature object ID. Part is the one-based label position. Ref identifies a listing. The research crosswalk also includes unnumbered and non-residential designations. Its 8,134 titles overlap the indexed listings and are not an additional address count.

Run `node --import tsx bench/planning.mjs` after building. This verifies key normalization, every direct result, a postal sample and conflicting inputs. It tests retrieval only. Independent residential evaluation is still needed within the new areas.
