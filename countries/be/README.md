# Belgian address lookup

Local development only. Run from this directory with Node 24, Python 3.12 and DuckDB 2.0.1. The Worker uses only Static Database Builder (SDB) and an R2 binding named INDEX.

## Data

Source and attribution for derived results and indexes: FPS BOSA BeSt, Digitaal Vlaanderen, Paradigm and Wallonia ICAR, [weekly regional files](https://opendata.bosa.be/index.fr.html), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes include current-status filtering, grouping by civic site, key normalization and representative point selection. Include this credit and indicate changes when sharing. No ownership, occupancy or guaranteed entrance information.

Set BE_DATA to an absolute private directory. For a complete refresh set BE_DATASET to the separate be_bosa project with fetch.py, install its requirements in a virtual environment and run:

```sh
REFRESH=1 bash scripts/build.sh
```

Omit REFRESH to verify and reuse local snapshots. The companion project is pending publication. To reproduce from existing bru.parquet, wal.parquet, vlg.parquet and the three postal-BE-*.parquet files under BE_DATA, run:

```sh
npm ci
mkdir -p .cache
python scripts/coverage.py
python scripts/entries.py
npx sdb build
npx tsc
SMOKE=1 node bench/local.mjs be 0
node bench/local.mjs be 0
```

The local endpoint listens on port 8799. Keep the three source receipts with each immutable build. For a future deployment bind a dedicated index root containing data/ as laid out under public/. Publish blocks before the manifest and change the binding or restart isolates on version changes. Never expose benchmark inputs or intermediate data with the Worker.

## Requests

* GET /v1/forward?address=Rue%20de%20la%20Loi%2016%2C%201000%20Bruxelles&include=codes
* POST /v1/forward/batch with JSON `{"addresses":["Wetstraat 16, 1000 Brussel"]}`. Supply 1–100 strings, each up to 300 characters. Results preserve input order.
* GET /v1/reverse?latitude=50.846&longitude=4.36 returns nearby sites within approximately 300 m.
* GET /v1/autocomplete?address=Wetstra returns street suggestions without coordinates. Supply at least four normalized letters or digits.

Use limit=1 through 20 (default 10). Include codes with include=codes. No hit returns an empty results array. Inspect ambiguous and truncated flags before using the first result. A street coordinate is a representative address on that street. Units are stripped and never certified. Credentials, public routes and production policies are outside this local Worker.

For an unmatched numeric house number, a single localized street may return
`match_level=street` and `coordinates_level=interpolation`. Without a road section this is a midpoint
derived from two BeSt sites identified by `source.anchor_address_ids`.
It does not establish that the requested address exists. Street representatives
use `source.address_id` for the selected point. Require `match_level=house_number`
when street estimates are unsuitable.

### Optional municipal supplement

To include [Ville de Verviers, Adresses - Verviers](https://www.odwb.be/explore/dataset/adresses-verviers/)
set VERVIERS_DATA to a separate absolute cache directory and VERVIERS_DATASET
to the municipal project alongside its shared CSV extractor. Run the same
build command. Unset both to build solely from BeSt. Use a dedicated cache
per release and keep the municipal receipt alongside the federal receipts.
For a cached build, set VERVIERS_DATA before running scripts/entries.py and
run python bench/municipal.py to verify forward and reverse record linkage.

Credit Ville de Verviers under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
in addition to the BeSt attribution when sharing supplemented data or results.
Changes include selection, linking and coordinate rounding. The registry
supplies the address identity. When a position comes from the city,
`source.coordinate_sources` identifies the BeSt address ID, city, CSV SHA-256
and one-based data record number after the header. This includes municipal
anchors used for midpoint estimates. The position may differ from an entrance.

### Optional Namur road ranges

Set NAMUR_PROJECT to the absolute municipal project path and NAMUR_ROADS to
a separate private cache. The full build runs roads.py only for this source.
For a cached build set NAMUR_ROADS before scripts/entries.py and run
`python bench/road_audit.py` before the SDB build. Keep the voiries.json receipt.
Do not import the city's address or building files into this pipeline.

Credit Ville de Namur, [Namur - Filaire des voiries par section](https://data.namur.be/explore/dataset/namur-filaire-des-voiries-par-section/),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), alongside BeSt.
Changes include linking, interpolation on the road centerline and rounding.
The result is not an entrance or certified house location. When
`source.road_section` is present it gives the municipal CSV record, hash, side
and method. The BeSt address_id identifies the unlocated registration.
Midpoint estimates use street coordinate level. Other range estimates use
interpolation. Both retain street match level. Only two-point civic
interpolation has anchor_address_ids.

### Postal localities

The full build runs the companion postal.py importer. Keep postal.json and
the addressed street ZIP with each release. Only streets with addresses
supply aliases. Empty-street postcodes can be approximate and are excluded.
Credit the same [FPS BOSA BeSt sources](https://opendata.bosa.be/index.fr.html)
and CC BY 4.0 terms as for addresses. Changes include splitting postal names,
normalizing labels and joining current street records.

When an alternate label is used, locality_source identifies the kind
(postal_name or city_part) and one-based data record after the header.
Use source.region to select Flanders_postal_street.csv for BE-VLG or
Wallonia_postal_street.csv for BE-WAL under the SHA-256 in postal.json.
The locality is evidence for matching a street, not proof of a village boundary.
Use the postcode where possible and check ambiguous before accepting a result.

Forward results can include `spelling`. Check `street_abbreviation` and
`municipality_transposition` to see which corrections contributed to a
match. These flags describe the input transformation. They do not measure
confidence in the returned coordinates.

With a rebuilt index, a street-level interpolation can carry
`source.anchor_postcode` when both points come from another postal section
of the same official Walloon street. The requested postcode stays in
`codes.postcode`. See DESIGN.md for eligibility and limitations.
Run `python bench/no_points.py` after building to audit the anchors and
write private municipal counts to `.cache/no-points.csv`.
