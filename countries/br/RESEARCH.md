# Brazil • evidence review, 2026-12-30

[Correios](https://www.correios.com.br/enviar/precisa-de-ajuda/tudo-sobre-cep)
defines CEP as eight routing digits. Keep leading zeros. A CEP can denote a
locality, street, recipient or delivery facility. A bairro or postal district
need not be a municipality. Cover the 26 states and Distrito Federal, including
island localities where present. Brasília administrative regions need their
own names even when the municipality code is shared.

Read logradouro type, title and name before número, complemento (apto,
bloco, andar), bairro, município, UF and CEP. Preserve numerals in Rua 25 de
Março and directions in Asa Norte. S/N is missing, not zero. Quadra, conjunto,
lote and Brazilian highway km markers need separate keys. Rural properties,
informal settlements, intersections and caixa postal cannot be resolved to
a dwelling by treating the last integer as a house number. Keep Portuguese
and indigenous names as published. Fold diacritics only for lookup. Do not
infer translations, historical names or changed municipality codes without
dated crosswalks.

## Evidence and alternatives

* [IPEA geocodebr](https://github.com/ipeaGIT/geocodebr/tree/8122074/python-package/geocodebr)
  Python 0.2.0 MIT, matching.py orders nearest numbers by absolute gap,
  number and coordinates, ranks ties by CNEFE support then dispersion and
  address text. Separate municipality/street tables allow searches without
  CEP. [Standardization v0.5.0](https://github.com/ipeaGIT/padronizacao_cnefe/releases/tag/v0.5.0)
  uses enderecobr 0.6.1 and filters distant census-sector outliers. Its
  aggregates share CNEFE lineage. Neither these nor
  [IBGE CNEFE](https://ftp.ibge.gov.br/Cadastro_Nacional_de_Enderecos_para_Fins_Estatisticos/Censo_Demografico_2022/)
  can validate the other. The [explicit scope of the MIT grant](https://github.com/ipea/padronizacao_cnefe/blob/b9f437998af74cf565177ef6456c077fdddf6643/LICENSE.md)
  covers release Parquets. Credit IBGE and cite geocodebr. Ipea aggregates
  observations and filters outliers. Dispersion describes source uncertainty,
  not predicted distance to a building. Keep both Rio municipal layers out
  of search and CNEFE out of the Rio reference.
* [Pelias parser](https://github.com/pelias/parser/blob/1cd1a23/solver/HouseNumberPositionPenalty.js)
  (MIT) penalizes number-first parses in Portuguese. Keep multiple hypotheses
  for numbered streets. [libpostal](https://github.com/openvenues/libpostal)
  is a multilingual statistical parser, not a coordinate source. Neither
  parser supplies a benchmark by itself.
* [Nominatim](https://github.com/osm-search/Nominatim/blob/d871eb6/src/nominatim_api/search/db_searches/address_search.py)
  checks step and start before line interpolation. Without licensed oriented
  ranges do not synthesize a door. [Photon](https://github.com/komoot/photon/blob/1b102de/src/main/java/de/komoot/photon/opensearch/AddressQueryBuilder.java)
  switches from zero to AUTO fuzziness for lenient searches. Test approximate
  names only inside a known locality. PostgreSQL/PostGIS and OpenSearch are
  offline comparison stacks. Exclude OSM and derived databases from builds.
  [OpenAddresses](https://github.com/openaddresses/openaddresses/tree/master/sources/br)
  and [Overture](https://docs.overturemaps.org/guides/addresses/) require
  upstream review per contribution.
* [Rio de Janeiro study](https://doi.org/10.1590/0102-311x00039321)
  used regular expressions, dictionaries and DNE linkage. 113,876 of 132,863
  validated matches measure completeness under that protocol, not distance
  to independently surveyed entrances. Do not reuse vendor coordinates.
* [GeoNames postal release](https://download.geonames.org/export/zip/readme.txt)
  covers major codes only. Estimated WGS84 points can use neighboring codes.
  Attribute GeoNames under CC BY 4.0 and describe transformations. Do not
  infer a polygon, parcel or entrance from these points.

## Brazilian comparators reviewed on December 30, 2026

|Code snapshot|What to compare|
|---|---|
|[geocodebr Python](https://github.com/ipea/geocodebr/tree/8122074618aa94d4aaf94463df8a7cebb9657c30/python-package/geocodebr) · MIT|In string_dist.py Jaro similarity is rounded to three decimal places, filtered by threshold, then ties are resolved by street name. In matching.py the weighted location uses inverse fourth powers of house-number differences. The nearest-number ordering chooses descriptive fields.|
|[geocodebr-go](https://github.com/bsoares/geocodebr-go/tree/af064e25a1ba6fe73fb751260fe36ddf1e102fee/internal/geocoder) · no explicit license found|Read-only implementation reference. match_interp.go uses inverse distance to the first power. DA01 to DA04 progressively drop CEP or locality constraints while retaining municipality and street. match_fuzzy.go uses Jaro. Separate this variant from the IPEA score.|
|[enderecobr R](https://github.com/ipea/enderecobr/blob/85d05c3095775551f2737ced5c14f9bbc4cccb3f/R/padronizar_numeros.R) · MIT|Numeric zero becomes missing. A character result can render missing as S/N. Repeated strings are standardized once and expanded back to input order.|
|[enderecobr Rust and Python](https://github.com/ipea/enderecobr_rs/tree/9a16efe5113b41ca6d932d777cc3e6024d6b6fd6) · MIT code|The sequence model uses token types, neighborhood and vocabulary features. Its training notes mention CNEFE-assisted annotations. Keep weights and predictions outside the index and the reference labels.|
|[Rio research scripts](https://github.com/reprotc/geocoding/blob/b5f312705409193d7b2dd3357a329b5a1945c447/script4_fuzzyjoing_basecepDNE.R) · no explicit license found|Levenshtein joins with maximum distance two follow earlier dictionary steps. Study evidence only. Do not use linked data, vendor coordinates or implementation code.|
|[Pelias parser](https://github.com/pelias/parser/blob/1cd1a23e631b6692fe45f8058362ff98ec670e44/parser/Parser.js) · MIT|Classify tokens and spans before solving, then order solutions by score. Evaluate the first solution only. This does not include Pelias search or geographic ranking.|

The [municipal Rio evaluation](bench/RIO.md) reserves both the city building and
street sources for reference construction. The street directory supplies labels
only. No Rio address or geometry from this benchmark enters the SDB build.
