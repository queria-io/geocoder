# Italian geocoder

**Experimental.** All 20 regions have municipality coverage. Only 950 municipalities in seven regions have indexed civic observations. Check match_level before treating an answer as an address. A municipality response can be kilometres away. There is no national residential accuracy claim.

See [design](DESIGN.md), [source review](RESEARCH.md), [measurements](BENCHMARK.md) and the [evaluation protocol](bench/README.md).

## Local build

Use Node 24, npm, Python 3.12, GDAL 3.10 with ogr2ogr, and Linux flock. Run in countries/it. The shared Worker also needs its locked dependencies.

~~~sh
(cd ../../worker && pnpm install --frozen-lockfile)
python -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
npm ci
scripts/build.sh
bench/check.sh
SERVE=1 node bench/local.mjs it 0
~~~

The build verifies SHA-256 against sources.json. Mutable daily files may no longer match. Use retained snapshots in .cache or review a new release. Never substitute a new hash without checking the source terms, field meanings, coordinates, coverage and tests. For a refresh in a separate checkout run python scripts/sources.py --review. Compare .cache/sources.json with sources.json, update the lock and corresponding source versions in src/match.ts, and rebuild. A stopped host requires an access review. Leave at least 5 GB free. Use the same approach with --reference only for a new evaluation cohort.

The build writes the national tables .cache/cities.parquet, .cache/localita.parquet and .cache/points.parquet and CSV audits before SDB compilation, including .cache/municipal-coverage.csv. The Trento and Messina extracts are .cache/trento.parquet and .cache/messina.parquet. Trento retains secondary doors in the extract. Only main doors enter the index. The Padova, Reggio Emilia and Rimini projections share .cache/registers.parquet. Genova street ranges are in .cache/genova.parquet. The Palermo and Parma projections also produce .cache/palermo.parquet and .cache/parma.parquet. The dataset projections consume those same files. Each downloaded file is a restart checkpoint. ZIP members and regional CSV pages are verified via their pinned container or page. The point file retains missing civic attributes for analysis. Code joins and index filters further restrict the search set. No reference file participates in compilation.

For a standalone deployment bundle src/index.ts for Workers. Mount the contents of .cache/index under an R2 root with the INDEX binding and keep the Worker and manifest in sync. Do not expose the local no-key test configuration as an authenticated production service. The optional work checkpoint helper uses boto3, probes a random object under geocoder-work/it/ and saves content-addressed snapshots only with --save. The checkpoint layout is separate from the serving root. No deployment is part of the build.

## Local API

~~~sh
curl -G http://127.0.0.1:8799/v1/forward --data-urlencode 'address=Piazza Maggiore 6, Bologna BO' -d include=codes -d limit=5
curl http://127.0.0.1:8799/v1/forward/batch -H 'Content-Type: application/json' -d '{"addresses":["Roma RM","Bologna BO"]}'
curl 'http://127.0.0.1:8799/v1/reverse?latitude=44.4944&longitude=11.3426'
curl 'http://127.0.0.1:8799/v1/autocomplete?address=bolo'
~~~

Forward and autocomplete take address. Batch accepts 1–25 addresses by POST or repeated address parameters by GET. Options are limit (1–20, default 1) and include=codes. Batch returns a results array in input order. Each search has results and ambiguous, evaluated before truncation. Each candidate includes formatted_address, latitude, longitude, match_level, coordinates_level and source. Optional codes include municipality, province, region and cap. Only Bologna supplies CAP. Reverse prefers a civic within 70 m, then a containing generalized municipality, then a nearby municipal proxy within 7 km. The distance_m field measures distance to the returned coordinate. Near borders the nearest civic can be in another municipality. Autocomplete accepts municipality prefixes or street prefixes with a comma and municipality.

## Reuse and attribution

Retain source attribution, the applicable terms, date and notice of transformations with published results. The underlying data have their own terms independent of the software. Coordinates were transformed to WGS84 where necessary, fields selected and names normalized for lookup.

|Credit|Version and record|Terms|
|---|---|---|
|[ISTAT](https://www.istat.it/note-legali/)|2026 statistical boundaries, PRO_COM_T, derived representative point. 2021 Località, LOC_ID. 2026 Sardinia municipality code concordance.|[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)|
|[Comune di Palermo](https://opendata.comune.palermo.it/opendata-dataset.php?dataset=1782)|Municipal access points, 14 April 2026, PROGRESSIVO_ACCESSO, decimal conversion|[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)|
|[Comune di Trento](https://dati.trentino.it/it/dataset/numeri-civici-open-data)|Numeri civici 2026-12-30, main entrance in WGS84, one-based feature number|[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)|
|[Comune di Messina](https://opendata.comune.messina.it/dataset/08f64302-54e3-4d77-be2b-e9f2abaa1194)|Indirizzario 2026-12-30, survey UUID, selected columns. Renumbering may differ from registry records|[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)|
|[Comune di Padova](https://dati.veneto.it/content/numeri-civici-del-comune-di-padova-2020)|Municipal civic points, one-based exported record, dash qualifiers removed|[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)|
|[Comune di Reggio Emilia](https://opendata.comune.re.it/it/dataset/civici-del-comune-di-reggio-emilia/resource/a4ca348b-65cc-4c34-b043-97082cbbd95f)|SIT_CIVICI, ID_CIVICO, civic qualifier split at slash|[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)|
|[Comune di Rimini](https://opendata.comune.rimini.it/dataset/civici1/resource/6e303483-6276-42dd-9551-6164164215c2)|Civici, ID_CIVICO, trimmed qualifier|[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)|
|[Comune di Genova](https://dati.comune.genova.it/it/dataset/toponomastica-i-civici-e-le-strade-di-genova)|Stradario cittadino 2025, CODVIA paired with ISTAT locality ID, locality position only|[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)|
|[Comune di Parma](https://opendata.comune.parma.it/dataset/livello-cartografico-dei-numeri-civici-di-parma-2025)|December 2025 civic layer, CIVID, transformed to WGS84, both published street forms|[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)|
|[Comune di Bologna SIT](https://opendata.comune.bologna.it/explore/dataset/rifter_civici_pt/)|2026-12-30, id_civ|[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)|
|[Regione Friuli Venezia Giulia, IRDAT](https://www.dati.friuliveneziagiulia.it/d/fcre-uegn)|Numeri Civici ASCOT 2024, ID|[IODL 2.0](https://www.dati.gov.it/iodl/2.0/)|
|[Regione Toscana](https://www502.regione.toscana.it/geoscopio/download/grafo_stradale/)|ITER.NET 4.48, cod_civ|[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)|
|[Regione Siciliana](https://dati.regione.sicilia.it/dataset/carta-tecnica-numerica-scala-1-2-000-numeri-civici)|CTN urban areas, 2017 ZIP members, municipality code and one-based GeoJSON line|[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)|
|[Regione Piemonte, BDTRE](https://www.geoportale.piemonte.it/geonetwork/srv/api/records/r_piemon:294c64e5-5888-43c4-9bb7-e3636721230e/formatters/xml)|acc_pc UUID, orthophoto reference only|[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)|
|[Comune di Verona](https://dati.veneto.it/opendata/Numerazione_civica_Comune_di_Verona)|Numerazione civica, 2026-04-23, ID_OGGETTO|[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)|
|[Dati Lombardia](RESEARCH.md#municipal-civic-views-in-lombardy)|Municipal views, Provincia di Lodi and Valle Sabbia, 2026-12-30 snapshot. View ID and one-based CSV record in the pinned export|[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)|
|[Comune di Ferrara](https://dati.comune.fe.it/dataset/opendata-civici)|Numeri civici ACI, 2026-12-30 snapshot, ID_CIV, transformed to WGS84|[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)|
|[Unione dei Comuni Valle del Savio](https://dati.emilia-romagna.it/dataset/udcvs-numeri-civici-2)|2026-12-30, OBJECTID, selected columns and transformed coordinates|[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)|
|[Unione della Romagna Faentina](https://dati.emilia-romagna.it/dataset/udcb_ra-numeri-civici)|2026-12-30, ID_STD_CIV, selected columns, duplicate removal and transformed coordinates|[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)|

## Recover a pinned build

Use the optional boto3 helper from this directory. Supply the three R2 variables through the runtime secret store. Every invocation probes a random key under geocoder-work/it/probe/ and verifies deletion before processing checkpoints.

~~~sh
python scripts/work.py --save
# On a new machine at the same source revision
python scripts/work.py --restore
scripts/build.sh
~~~

Add --with-reference to both commands only when checkpointing the two locked evaluation inputs as well. This does not include geocoding outputs. Restore looks up the exact raw names and SHA-256 values from the selected locks, verifies existing local files and creates missing files only after checking the entire object. It requires 5 GiB free after each download and a local filesystem supporting hard links. Missing objects are reported so the regular build can fetch outstanding inputs where permitted. A changed upstream file will still fail lock validation. Rebuild Parquet and SDB locally. Run python bench/test_work.py for offline tests. The tests do not validate remote credentials or bucket policy.

### Optional Lombardy topography

Run `python scripts/dbgt.py` from this directory with the Python requirements
and GDAL CLI installed. Supply individual six-digit codes from `dbgt.json`
to resume. Each archive is checked against its SHA-256 pin. Review changed
archives and layer lists before updating the lock. This produces separate
GeoParquet files under `.cache`. The search index does not ingest them.
Add `--with-dbgt` to the work checkpoint commands to save the archives
and projections or restore the archives for rebuilding.

Regione Lombardia, DBGT, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Selected layers, 2D reprojection to longitude and latitude, grouped use codes
and geometry validation. See [source details](RESEARCH.md#lombardy-topography).
