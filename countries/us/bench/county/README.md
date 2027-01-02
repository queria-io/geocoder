# County road range trial

This optional local trial uses public road centerlines from Wisconsin counties. The application does not enable it by default.

## Sources and attribution

- [Manitowoc County, Wisconsin, Centerline](https://www.arcgis.com/home/item.html?id=59f66dfb35eb40209a1e3faf0b789912), layer 16. The county lists no use restrictions and requests acknowledgement. Address ranges may describe actual or theoretical numbers.
- [Wood County, Wisconsin, Roads](https://www.arcgis.com/home/item.html?id=bbe536fa0a0442549975c5d04005ef2d), layer 0. [Creative Commons Attribution 3.0 Unported](https://creativecommons.org/licenses/by/3.0/). Retain attribution and license with redistributed data. The trial reformats coordinates to WGS84, normalizes names, splits road features by side, filters ranges and interpolates positions. The county does not endorse these modifications.

The manifest pins the layer edit timestamp (Unix milliseconds), page URLs, counts and SHA-256 digests. Refresh the source review and pins if a page changes. A result identifies the county GEOID, release, OBJECTID and side. Keep these identifiers with the source list.

## Rebuild and use

From countries/us with the project Python and Node dependencies, supply a new directory.

```sh
python bench/county/build.py /path/to/new-trial
python -m unittest discover -s bench/county
node --import tsx --test bench/county_ranges.test.ts
```

Use the resulting public/sdb/CW alongside the regional SDBs in a local bucket. Include CW in the enabled region list. Pass true for the last argument of forward (countyRanges) to try the fallback. The trial checks for a unique numbered side only after ordinary matching fails. It requires one parsed street, a state, a ZIP and an integer house number. Keys are C:state:ZIP:street. Multiple eligible sides, unmatched parity, nonnumeric house numbers and missing ZIPs are left unresolved. The trial adds one SDB lookup on eligible misses. There is no additional lookup when disabled.

The trial also checks the SR spelling for a numbered Wisconsin STH (state trunk highway) with a ZIP. This reuses ordinary point and range lookup before considering county data. For an ablation, omit CW from the explicit enabled region list while leaving countyRanges on. Wood contributes constructed roads with actual address endpoints only. Both sources require positive same-parity endpoints. The build honors explicit side parity where populated.

Keep the original line orientation. A range indicates possible numbers along a road. The interpolation is an estimate and does not verify a building or postal delivery. Evaluate against independent sites before enabling a new county.
