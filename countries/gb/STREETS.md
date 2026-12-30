# Postcode-free street and site lookup

Run the snapshot build in README.md and then run `node --import tsx bench/streets.mjs`. Retain the exact inputs in [the manifest](scripts/streets.json). These distributions can change independently. The build fails on a changed digest.

Use comma-separated places, e.g. the fictional `12 Sample Rd, North Sampleton, Sampleton`. Existing number and register matches take precedence. The fallback expands common street endings, tries number and locality, then district and town, then street and locality. It rejects conflicting locations over 500 m apart at the selected street level. It leaves the postcode path untouched. A unique key in this sample does not establish national uniqueness.

The SDB has 881,918 additional keys. H denotes a numbered site, D a street with two place components, S a street with one place component. Multiple keys can describe the same road. Coordinates are WGS84. Span is a source extent or spread in metres where available, never an accuracy bound. Zero may mean unknown.

* CAN (454). [Canterbury City Council, granted applications 2019](https://www.arcgis.com/home/item.html?id=641d8bf658f94169a12ba2ca835dac13). From 1,076 features retain compact single-ring sites with a unique numbered label and a centroid inside the polygon. Return house_number with coordinates_level site. A site can serve several buildings or non-residential premises. No evidence of a resident, entrance or UPRN.
* ROS (1,223). [Stirling Council, OS Open Roads](https://www.arcgis.com/home/item.html?id=5c23a9fc653341ef83ae920e7d9e5cd3). A link midpoint with one same-name Locator place within 350 m. Record IDs refer to the pooled road extracts in the manifest.
* ONM (17,712). [Camden, OS Open Names](https://opendata.camden.gov.uk/d/8kti-vh4k). Named road points with place or borough aliases for part of London.
* LOC (773,580). [OS Locator 2014_2 via OpenAddressesUK](https://github.com/OpenAddressesUK/OS_Locator/tree/501040f0a11c54dbf02418c9c5243fda387b89bf). Historical street centres for Great Britain. Later changes and new roads may be missing.
* SEG (4,795). Additional historical street centres derived from the same OS Locator snapshot. Use only if no direct street key matched. Require 2–12 same-name records in one place, connected by touching or overlapping bounding rectangles with a combined diagonal up to 1,200 m. Average their representative points weighted by rectangle diagonal (minimum 1 m). Rectangles cannot establish road connectivity. The estimate can lie off the road. The reference SEG/a/1+b/2 means line 1 of xaa and line 2 of xab, numbered from 1. Look up each input digest in scripts/streets.json. Run `python bench/segments.py` for geometry checks.
* BUS (84,154). [Department for Transport, NaPTAN](https://www.data.gov.uk/dataset/ff93ffc1-6656-47d8-9155-85ea0b8f2251/naptan). A representative active bus stop on the street. It may be far from the requested number.

All street estimates return street for both levels and omit the requested number from matched_address. Never count these as property hits. No interpolated numbers are served.

## Reuse

Keep the source names and links above and pass through source.attribution. Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Contains Ordnance Survey data © Crown copyright and database right 2014 and 2026. See the [OS OpenData licence](https://www.ordnancesurvey.co.uk/opendata/licence). Retain these acknowledgements on commercial reuse and redistribution. Personal data and third-party rights outside the grants are excluded. No endorsement is implied.
