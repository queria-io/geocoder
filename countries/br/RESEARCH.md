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
  can validate the other. The software grant alone does not clear the records.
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
