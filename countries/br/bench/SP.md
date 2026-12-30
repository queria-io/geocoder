# São Paulo polygon panels

Only use these municipal data for evaluation. Neither polygon dataset nor
its address labels are part of the Ipea search tables or the postal or road
layers. All source files, inputs and per-row outputs stay in the ignored
cache. Never distribute residential addresses or link residents to records.

* [SEHAB, Cortiços](https://dados.prefeitura.sp.gov.br/dataset/corticos),
  November 2026. The municipal housing registry maps multi-household rental
  sites. The dictionary identifies nome as the polygon address, localizacao
  as the street and distrito_nome as the administrative district. The
  lineage document (2025 metadata linked with the release, scale 1:2,500)
  describes manual delineation on GeoSampa in Habitasampa. Read only the
  feature ID, address, street, district and polygon. Require the street as
  an address prefix with a single positive number. Reject U+FFFD in the
  address rather than guessing missing letters.
* [SVMA, Áreas Contaminadas e Reabilitadas](https://dados.prefeitura.sp.gov.br/dataset/areas-contaminadas),
  June 2026. The city simplifies and dissolves cadastral parcel outlines
  and uses land records or project plans for rural sites. Restrict to a
  single street and number. This small-site subset cannot establish housing
  performance. Do not pass CEP to either method.

The city catalog lists both datasets as CC0. See sp.sources.json for the
pinned resources and dates. Recheck the catalog and dictionary on update.
In EPSG:31983 keep single valid polygons without holes and with every
vertex within 50 m of their interior area centroid. Transform that centroid
to WGS84. It estimates a site, never a particular entrance or unit.
Exclude duplicate normalized addresses across both panels. Assign entire
streets and intersecting polygon groups to the same split using the smallest
normalized street in the connected component. The first byte of SHA256 of
br-sp1: plus that street selects check below 51 and development otherwise.
The grouping can make the realized split differ from 80/20.

Run python bench/sp.py with the Rio reference dependencies. It verifies
the sample against sp.lock.json. Use the offline geocodebr setup from
BENCHMARK.md. Add municipio_localidade.parquet and
municipio_logradouro_cep_localidade.parquet in .cache/control, with the
pinned municipio_logradouro_numero_cep_localidade.parquet in .cache/ipea.
Use the same v0.5.0 release. Keep at least one second between requests.
Run these commands in the respective environments.

~~~sh
export SP_SPLIT=dev
python bench/ipea.py
../../worker/node_modules/.bin/tsx bench/sp.ts ipea
../../worker/node_modules/.bin/tsx bench/sp.ts
~~~

Use SP_SPLIT=check only for a frozen method. Compare the same plain address
with and without the published SEHAB district. The control takes separate
fields and the Worker receives one string. District and census locality
can differ. All municipal labels come from the source, never a spatial
join with the reference location. The two sources have different selection
biases and are reported separately.
