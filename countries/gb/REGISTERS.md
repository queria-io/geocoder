# Council label lookup and UPRN coordinates

Snapshot prepared 2026-12-30 UTC. The index covers five English council registers. It is selective and time dependent. Do not infer residents, tenure, current licensing status, a specific entrance or eligibility for any service. Never use these data for direct marketing.

## Lookup

Use a complete comma-separated label with all building and unit components. The lookup normalizes case, whitespace and comma spacing. It preserves names, numbers, suffixes and ranges. A conflicting supplied postcode cannot select a register UPRN. With `include=codes`, a direct UPRN match includes the identifier as text without zero padding. Multiple UPRNs can share a location.

* `register_label_uprn` indicates an exact council label linked by UPRN to a property point. The directory postcode and local authority must agree. The result includes the register source and coordinate_source.
* `register_label_postcode` indicates an exact council label whose recorded postcode resolves to a representative point in the existing postal index. Both precision levels are postcode. No UPRN is inferred. Return the postcode as matched_address. Retain source and postcode_source. A higher precision existing building hit takes precedence over this route.

Use `scripts/registers.py` in the snapshot build. The [input manifest](scripts/registers.json) pins URLs and SHA-256 hashes. Keep dated inputs private under .cache/designations. Changes require review and a new pin. The council records are one-based data rows for EPS and LEI, one-based JSON positions for CAM, PDF pages for EHT and worksheet rows for MDV. No applicant, resident, manager or owner columns are indexed. Only the full labels are looked up. There is no name, prefix or reverse search on this index.

## Sources and reuse

Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Retain attributions and source links. Personal data and third-party rights outside the licences are excluded. Do not imply endorsement.

| Source | Indexed labels | Evidence |
| --- | ---: | --- |
| EPS [Epsom and Ewell Borough Council](https://www.data.gov.uk/dataset/36fd826e-2336-496e-9d13-6c08633b27f7/licensed-hmo-register), 7 December 2026 | 111 | Council UPRN and ONS directory, 105 distinct points |
| CAM [London Borough of Camden](https://opendata.camden.gov.uk/Housing/HMO-Licensing-Register/x43g-c2rf), 26 December 2026 | 3,235 | Recorded postal unit, full label including London |
| LEI [Leicester City Council](https://data.leicester.gov.uk/explore/dataset/public-register-of-licenced-hmos/information/), 10 November 2026 | 785 | Recorded postal unit, simple numbers, Leicester inferred from council |
| EHT [East Herts Council](https://www.eastherts.gov.uk/hmo-licencing), 28 October 2026 | 90 | Standalone premises field only. [Re-use terms](https://www.eastherts.gov.uk/about-east-herts-0/information-requests/re-use-council-information) |
| MDV [Mid Devon District Council](https://www.middevon.gov.uk/your-council/access-to-information/freedom-of-information/open-data/licensing-open-data/), January 2026 | 16 | Premises column only. Mid Devon used to qualify one label without a town. [Open data terms](https://www.middevon.gov.uk/your-council/access-to-information/freedom-of-information/open-data/) |

[Office for National Statistics, ONS UPRN Directory, September 2026, Epoch 128](https://www.arcgis.com/home/item.html?id=4198f5e0d6654d8a9661d0c15d4f912b) and [user guide](https://www.arcgis.com/home/item.html?id=be9d01d5afd7444c90a4dff39088df15). The directory covers Great Britain and may include historical UPRNs. The Worker uses the South East file. The directory record is one-based after the header. British National Grid (EPSG:27700) is converted to WGS84 using pyproj with ballpark operations disabled. Grid resolution does not establish physical accuracy.

Contains OS data © Crown copyright and database right 2026. Contains Royal Mail data © Royal Mail copyright and Database right 2026. Contains GeoPlace data © Local Government Information House Limited copyright and database right 2026. Source: Office for National Statistics licensed under the Open Government Licence v.3.0.

The postal fallback uses [Open Postcode Geo](https://www.getthedata.com/open-postcode-geo), snapshot 2026-12-21. Contains OS data © Crown copyright and database right 2026. Contains Royal Mail data © Royal Mail copyright and Database right 2026. Contains National Statistics data © Crown copyright and database right 2026.

## Checks

Run `node --import tsx bench/registers.mjs` after building. The test checks source attribution, coordinates and precision on every indexed label, and rejects mismatched postcodes and altered units for the UPRN route. These are snapshot checks. See [benchmark limitations](BENCHMARK.md).
