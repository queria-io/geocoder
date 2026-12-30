# Brazil

Experimental Worker for numbered Brazilian addresses in all 26 states and
the Federal District. Supply street, number, municipality and UF. CEP is
optional. Coverage varies by place. There is no public endpoint.

[Evidence](RESEARCH.md) · [Design](DESIGN.md) · [Evaluation](BENCHMARK.md)

## Local build

Use Node 24, Python 3.12 and the same pnpm installation as the root Worker.
From this directory, install the dependencies once in an isolated environment.

~~~sh
pnpm --dir ../../worker install --frozen-lockfile
npm ci
python -m pip install -r requirements.txt
bash scripts/build.sh
../../worker/node_modules/.bin/tsc -p tsconfig.json
../../worker/node_modules/.bin/tsx bench/smoke.ts
~~~

The build downloads two archives and three national Parquet files sequentially, checks SHA256, writes
postal.parquet and roads.parquet under .cache and builds public/data using
SDB 0.22.0. No database service or geocoding account is needed. An optional
list of UFs after the script name restricts the index. Omit it to build all
regions. Verified ZIP files are local restart points. No archives or rows
belong in Git. For an update, stage new archives separately, review rights,
schema, counts and digests, then update the pins and API source metadata
together. Never reuse an old manifest for new files.

The Worker entry is src/index.ts. Bind INDEX to an isolated R2 root
containing data/, clusters/data/, districts/data/, streets/data/ and the UF/data/ directories as laid out under public/. Bind KEYS for authentication
before exposing the service. Local tests omit KEYS. No deployment is part
of the build.

## Interface

* GET /v1/forward?address=S%C3%A3o%20Paulo%20SP&include=codes
* GET /v1/forward/batch with repeated address parameters, or POST a JSON
  object such as {"addresses":["01000-000","Brasília DF"],"include":"codes"}.
  Supply one to 25 inputs. Output order follows the input.
* GET /v1/reverse?latitude=-23.627&longitude=-46.635 finds postal reference
  points within 40 km. This does not resolve boundaries or street addresses.
* GET /v1/autocomplete?address=Sao%20Pau searches place prefixes of at least
  three normalized characters.

Use limit from 1 to 20. An empty results array means no supported match.
Check ambiguous before accepting a first result. Each result distinguishes
match_level from coordinates_level. A postal_place is an estimate. A
house_number may use an aggregate address_point or interpolation. Neither verifies occupancy. A street match with nearby_number uses a neighbouring address as a proxy.
Apartment numbers do not change its coordinates. include=codes exposes
available identifiers, including nullable municipality codes.

## Attribution

[GeoNames](https://www.geonames.org/), [BR.zip](https://download.geonames.org/export/zip/BR.zip),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Postal punctuation
removed, names normalized for search, source line counted from one.
[Prefeitura Municipal de Porto Alegre, USIG/CGIU/SMAMS](https://dadosabertos.poa.br/dataset/eixos-de-logradouros),
Eixos de Logradouros, Creative Commons Attribution as listed by the provider.
Geometry reprojected and rounded for interpolation. OBJECTID refers to the
pinned shapefile. Preserve these credits and change notices on redistribution.


[IBGE CNEFE 2022, processed by Ipea](https://github.com/ipea/padronizacao_cnefe/releases/tag/v0.5.0).
Pereira, Rafael H. M. and Herszenhut, Daniel (2025), geocodebr,
Geolocalização de Endereços Brasileiros. Include [the MIT notice](IPEA-LICENSE.md)
with copies of these data or substantial extracts. The primary national source is
municipio_logradouro_numero_cep.parquet. Source rows are one-based.

### Ambiguous numbered addresses

For national number results with multiple candidates,
`max_distance_from_first_m` reports the distance from the first candidate
to its farthest alternative, including alternatives hidden by `limit`.
For bulk work where wrong neighbourhoods are costly, request a CEP or a
manual check when this exceeds 1,000 m. A single candidate can still be
wrong. See [the second Rio evaluation](BENCHMARK.md#second-rio-evaluation).
`street_variant` indicates a spelling or street-name substitution.

### Optional locality

Send a separate district in the form `street, number, district, municipality - UF`.
For repeated numbers the API can return a matched `locality` and a source
row from municipio_logradouro_numero_cep_localidade.parquet in the same
Ipea release. Check whether locality is present before assuming a district
was verified. An unmatched district allows the ordinary address search.
The [São Paulo benchmark](bench/SP.md) documents this distinction.

### Local memory diagnostics

After building the indexes and preparing the Rio and São Paulo development
samples and `python bench/national.py`, run the following from this directory.

```sh
for mode in district-batch mixed-batch point-batch; do
  BR_HEAP=1 node bench/runtime.mjs "$mode" 0 12
done
node bench/runtime.mjs district-batch 100 5
```

Each request contains 25 inputs. The first two requests repeat the same
batch. Mixed batches use a stride of 223 across the state-sorted sample.
Set BR_PREVIOUS=1 to read a previous public tree copied to
.cache/base/original. Compare response_hash for identical inputs. Use
separate runs without BR_HEAP for latency. The local inspector polls V8
every 5 ms at most once in flight. Peak used sums usedSize, embedder heap
and backing storage at each sample. Peak allocated substitutes totalSize.
Sampling misses short spikes and does not include all native allocations.
Process HWM covers all of workerd. Neither is a production memory limit test.

For an address formatted as `street, number, municipality`, UF may be
omitted when the normalized municipality is nationally unique in the
release. A trailing CEP can disambiguate a shared name. Explicit states
and postal constraints are preserved. Rebuild the base SDB after the
point source is available, as in `bash scripts/build.sh`.

Numbered requests can include separate apartment and district fields,
for example `Rua Exemplo, 25, Apto 12, Jardim Azul, Cidade Exemplo - SP`
(synthetic). The unit is ignored for positioning. When available, provide
district, UF and CEP to help distinguish repeated house numbers. The
district may be absent from census locality data.

### Addresses without a number

For an explicit `S/N` or `sem número` use a comma-separated address with
UF and either a district or CEP. For example, the synthetic input
`Rua Exemplo, S/N, Jardim Azul, Cidade Exemplo - SP` is eligible.
The Worker may also use this fallback after an unresolved house number.
It requires an exact street and every supplied district and CEP, a unique
group, at least two observations and dispersion no greater than 50 m.
It never returns the requested number as matched. Check
`match_level: "street"` and `coordinates_level: "street_cluster"` before
using these results. Dispersion describes the source observations. It is
not an error bound for your address.

Include the new clusters/data/ prefix when staging the Worker. The source
is the same [Ipea release](https://github.com/ipea/padronizacao_cnefe/releases/tag/v0.5.0),
file municipio_logradouro_cep_localidade.parquet. The suffix of
source_record is the one-based source row. The same attribution and
MIT notice apply as for the other Ipea tables.

For numbered input with an explicit district, some spelling variants
include `street_variant: true` and `locality_evidence`. The latter
identifies a one-based Ipea street group row supporting the match.
`source_record` still identifies the numbered coordinate. Rebuild
`clusters/data/` with the Worker to include the additional evidence.

For competing numbered results on one street without an input CEP,
`locality_evidence` can also identify the street group used to prioritize
a postal code associated with the input district. Inspect `ambiguous`
and the distance between candidates even when this evidence is present.

When a district-supported interpolation outranks a distant same-number
point, the response remains ambiguous even with `limit=1`. Check
`coordinates_level`, `range`, `source_record`, `second_source_record`
and `locality_evidence` to distinguish the estimate from a measured point.
