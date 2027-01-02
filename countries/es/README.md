# Spain (ES)

Experimental Spanish address search using static files. [Sources](RESEARCH.md) · [Design](DESIGN.md) · [Evaluation](BENCHMARK.md)

## Build locally

Use a Linux shell with Node 24, npm, curl, Python 3.12, system GDAL with GEOS and Python bindings (Debian python3-gdal for `/usr/bin/python3`) and at least 12 GiB free. Run from countries/es in a clean checkout with a fresh Python virtual environment. All generated data stay in .cache and .sdb.

```sh
python -m pip install -r requirements.txt
npm ci
./scripts/build.sh
python scripts/audit.py
node_modules/.bin/tsc
node_modules/.bin/tsx --test bench/match.test.ts
python bench/testscore.py
node bench/local.mjs es 0
```

The build downloads the pinned single-source CartoCiudad CSV export, verifies SHA-256, partitions it into Parquet with DuckDB, checks coverage and creates forward, reverse and explicit locality SDB directories, then builds the separate INE index below. No external geocoder or database server is used at runtime. The table can be read independently of SDB. Use read_parquet on the SHA-256 directory's province=*/*.parquet files. Keep INE and postal codes as strings. The prefix partition is an implementation detail, including 53 for shared areas. Use the original provincia when grouping by province. Source columns include id_porpk, fuente_datos, fecha_modificacion and archive_sha256.

Interruption before extraction finishes requires repeating the single archive pass. Later runs resume by partition. Keep one archive version per workspace. To check upstream metadata run `python scripts/check_update.py`. Before changing versions, review the source definition and terms, pin the archive URL, digest, member length, expected counts and source label, then rebuild in a **fresh** cache. Verify the source counts and SDB receipts, inspect per-province deltas, rerun replay and local smoke tests. Never mix manifests from different builds.

## Try it

`SERVE=1 node bench/local.mjs es 0` starts the local test harness on loopback (port 8799). The last argument is simulated object latency in milliseconds. This harness does not authenticate users.

```sh
curl -G http://127.0.0.1:8799/v1/forward --data-urlencode 'address=Plaza de Cibeles 1, 28014 Madrid' -d include=codes
curl http://127.0.0.1:8799/v1/forward/batch -H 'Content-Type: application/json' -d '{"addresses":["Plaza de Cibeles 1, 28014 Madrid"]}'
curl 'http://127.0.0.1:8799/v1/reverse?latitude=40.4193&longitude=-3.6931'
curl -G http://127.0.0.1:8799/v1/autocomplete --data-urlencode 'address=Plaza Cib 28014'
```

The contract is available at /openapi.json. Use a postcode or comma-separated municipality. Pass limit=1 through 20 and include=codes for postal and INE codes. POST batches accept 1 to 25 addresses in order. A request can return an empty results array. Check ambiguous and the two evidence fields before accepting an answer. Street samples do not prove a number. Autocomplete uses a prefix of at least three characters. Reverse searches only nearby portals within 150 m.

For a settlement whose name differs from its municipality, forward and batch accept a numbered street followed by a comma, the settlement, another comma, the postcode and municipality. A synthetic example is `Calle Prueba 4, Aldea Norte, 00000 Ejemplo`. Use the recorded spelling of the municipality. The returned address includes the settlement, and `include=codes` exposes the source settlement identifier `id_pob` where available. An unknown settlement can yield no answer. Omit the separate settlement field when the names are the same.

## Storage and attribution

Bundle src/index.ts for workerd with the dependencies in this directory available to the shared Worker imports. Bind INDEX at the root of .cache/index (data/, reverse/data/, locality/data/ and ine/data/). Use a fresh immutable root and isolate for each revision. A public installation needs the shared KEYS service and an approved dataset version. No deployment is included. Optional scripts/stage.py requires boto3 and the R2 environment variables. It stages only the source Parquet in the Spain work prefix after a small read/write/delete probe.

**Obra derivada de CartoCiudad 2026 CC-BY 4.0 [scne.es](https://www.scne.es/)**. [Licence](https://creativecommons.org/licenses/by/4.0/) · [IGN terms](https://www.ign.es/resources/licencia/Condiciones_licenciaUso_IGN.pdf). The provincial files were combined and exported to CSV via OpenAddresses. This project converts them to Parquet, rounds coordinates to microdegrees for search, normalizes names and ranks results. Retain the credit visibly with redistributed results, link the licence and indicate further modifications.

For an unverified portal number, forward and batch can return `match_level=street` with `coordinates_level=interpolation`. This is the midpoint of two nearby same-parity portals. The number may not exist. The source object lists both original record IDs in `endpoint_ids` in ascending number order. In this case `id_porpk` identifies the lower endpoint. Require `coordinates_level=portal` and `match_level=number` for a confirmed portal match.

## Census fallback

When the primary lookup has no street, forward and batch may return `match_level=street` and `coordinates_level=census_section`. Require both a municipality and a postcode for this fallback. The location is inside a census section. It can be far from the address. The `section_radius_m` field describes the projected envelope and cannot guarantee a particular error. The response includes one-based TRAM and VIAS file record numbers and the section code (CUSEC). Use `include=codes` for administrative codes.

The full build requires three separate SDB roots. Replace them together. To rebuild the INE portion alone, run `python scripts/ine.py` and `INE=1 node_modules/.bin/sdb build`. Use the January street snapshot to align with the annual section boundaries. Before upgrading both inputs, verify the record layout, projection, redistribution terms, archive hashes and audit counts. Rebuild from an empty cache after a revision change. The pinned files are national archives. The three Parquet files in .cache/ine (vias, tram, sections) are reusable outside the geocoder. The entries file contains search keys only.

Elaboración propia con datos extraídos del sitio web del INE: [www.ine.es](https://www.ine.es) (2026-01-01). [INE reuse notice](https://www.ine.es/dyngs/AYU/index.htm?cid=125) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We selected fields, joined street segments to sections and computed interior points. Retain the source, date and change notice. No endorsement by INE is implied.

## Street and boundary estimates

The section build also reads the INE polygons and the CDAU road layer. The standard build includes this step. Rebuild the enriched index with `python scripts/ine.py` and `INE=1 node_modules/.bin/sdb build`. Test geometry with `PYTHONPATH=scripts python bench/testlines.py`. Run the INE and CDAU steps from the same checkout using the pinned Python dependencies. GDAL 3.10.3 was used for the original extraction.

Both estimates retain `match_level=street`. For `coordinates_level=street_axis`, display the combined attribution and use `source.id_vial` to identify the clipped CDAU road. For `section_boundary`, the line is an inferred shared edge between census sections. Use `opposite_tram_row` and `opposite_cusec` alongside the ordinary INE source identifiers. The optional `line_radius_m` describes the line envelope. Neither case indicates an entrance. The interior fallback continues to use `section_radius_m`.

Use `python scripts/ine.py --tables-only` for INE tables without the regional data. The separate `python scripts/cdau.py` command prepares only the reusable road Parquet pages in .cache/cdau. A live WFS may change. A digest mismatch stops the build. Preserve the original verified ZIP pages for replay. For an update, check the total from the published GetFeature result, review the licence and run `python scripts/cdau.py --review-rows N` in a clean workspace with the new count. Inspect .cache/cdau-review/candidate.json and the individual page receipts. Review ID order, geometry, coverage and encoding before updating models/cdau.json, counts, dates and tests together. Rebuild in a fresh cache. Review mode never writes the pinned index inputs.

Fuente: CDAU (Entidades Locales-Junta de Andalucía- IGN). [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [Terms](https://www.callejerodeandalucia.es/portal/aviso-legal). Retrieved 2026-12-30. We selected columns, converted axis order and encoding, and derived street samples by clipping to census boundaries. Keep the credit and indicate modifications. No endorsement is implied.

### Conflicting settlement names

With a named settlement, a matching street, postcode and number in another indexed settlement can produce `ambiguous=true`. Only direct matches and bounded midpoint estimates from the requested settlement can be returned in this case. The result list may be empty. Review the supplied locality before accepting a flagged result. A missing flag cannot establish that the input is correct.

**Upgrade from the previous experimental build.** Regenerate the locality keys with the [incremental rebuild commands](DESIGN.md#explicit-settlement-names), then use the matching Worker bundle and immutable index root together.

### Missing streets in a named settlement

For qualified queries with no street rows, forward and batch can return `match_level=locality` and `coordinates_level=locality_extent`. This gives a rough position from other streets in that settlement. The input street and number remain unverified. A nonexistent street may also produce this response. The `locality_span_m` field measures the diagonal of the supporting bounds. The `source.extent_ids` array identifies the southern, northern, western and eastern CartoCiudad records.

For the separate [gazetteer experiment](RESEARCH.md#settlement-references), run `python scripts/ngmep.py` after the national build. It downloads a pinned IGN settlement CSV mirror and creates .cache/ngmep/entidades.parquet plus an offline comparison table. It is optional for serving.
