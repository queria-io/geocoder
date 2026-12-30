# Address evidence in Spain (ES)

[CartoCiudad product specification 15.1, 3 August 2026](https://www.idee.es/resources/documentos/Cartociudad/CartoCiudad_Especificaciones.pdf), especially the portalpk_publi dictionary, and the [download guide](https://www.cartociudad.es/web/portal/directorio-de-servicios/descarga) define the target. Cover all 50 provinces plus Ceuta and Melilla, including the Canaries, Balearics and the foral territories. Do not extend Spanish postal conventions to Andorra or Gibraltar. Keep the five-character INE municipality code separate from the five-digit postal routing code (first two digits identify province). A settlement within a municipality need not bear its name. A block (manzana) is not a building.

Typical input runs from street type and name to portal number and letter, staircase, floor and door, postcode and town. Numbering often alternates parity. A motorway identifier may contain digits and a PK is a distance marker, never a portal. A rural lugar or diseminado may have no named street. Preserve digits, articles, ordinal names, directions and ñ. Compare abbreviated types (C/, C., Avda., Pza.), Catalan carrer, Galician rúa and Basque kalea with care. A slash in a bilingual municipality may separate alternatives. Latin script needs no transliteration. Historical names and municipal changes require dated concordances. Do not infer a dwelling from a PO box, intersection, building name, unit or s/n alone.

## Prior work and boundaries

The [Spanish bibliography](https://www.cartociudad.es/web/portal/documentacion/articulos) identifies Mapping 2020 on collecting official addresses and Mapping 213 (2023) on unified search. Integration across authorities makes another publication of a contributing register unsuitable as independent truth. No comparative accuracy estimate follows from this literature.

Code inspected at these revisions. Licences describe code, not imported databases.

* [CartoCiudad](https://github.com/IDEESpain/Cartociudad/tree/73f47e7), EUPL 1.2. Java Queries and GeocodingServiceElasticCore use Elasticsearch, with separate candidates, find and mass lookup outcomes including closest portal and different road type. National sources include population entities, gazetteer and cadastral references. Preserve evidence of a fallback. No equivalent local search cluster or populated index is included.
* [Nominatim](https://github.com/osm-search/Nominatim/tree/d871eb6), GPL family. In nominatim_api/search/db_searches/address_search.py SQL ranking penalties and number interpolation subqueries are different operations. A street hit alone cannot establish number evidence. Requires imported OSM/PostGIS.
* [Photon](https://github.com/komoot/photon/tree/1b102de), Apache 2.0. SearchQueryBuilder uses OpenSearch boosts and disables automatic fuzziness below four characters in one path. Short tokens include number suffixes here. Avoid fuzzy expansion of these. Its Nominatim-derived names are outside this build.
* [Pelias interpolation](https://github.com/pelias/interpolation/tree/ded41cc), MIT. lib/interpolate.js measures along a street, reverses descending pairs and avoids extrapolation. Requires conflated vertices. Do not draw a straight line across unverified bends or disconnected places.
* [libpostal](https://github.com/openvenues/libpostal/tree/25099c5), MIT. Dictionary expansion in src/expand.c is useful offline. Full multilingual models and alternate parses would expand the Worker footprint. It supplies no reference coordinates.
* [OpenAddresses Spain](https://github.com/openaddresses/openaddresses/blob/master/sources/es/countrywide.json) documents a single-source export of the provincial GeoPackages. Preserve original fields rather than treating extension as apartment. [IGN terms](https://www.ign.es/resources/licencia/Condiciones_licenciaUso_IGN.pdf) and the product specification control reuse. No OSM layers, blended roads or external lookups.

Resource requirements and Spain-wide comparative performance of these systems have not been measured here.

## Coordinate meaning and independence

The [May 2026 source register](https://www.idee.es/resources/documentos/Cartociudad/Fuentes_direcciones.pdf) describes four-month refreshes. IGR transport points can be at parcel edges. Catastro uses a building entrance where possible and otherwise a parcel centroid. A portal record therefore does not certify entrance-level survey precision. Contributors include regional registers in Andalucía, Catalonia, La Rioja, Navarra, Madrid and the Basque Country and municipal sources including Valencia, Gijón and Santander. A new download from these authorities does not establish independence. In particular CDAU mentions CartoCiudad among its inputs. Use coordinates obtained independently of these registers to measure positional error. See also [residential positional error](https://doi.org/10.1186/1476-072X-2-10) for the distinction between address matching and positional validation.

In the national service's Queries.java, PORTAL_QUERY combines a bool_prefix match with AUTO:2,7 fuzziness and weighted fields. CLOSEST_PORTAL_QUERY sorts by absolute number difference. A nearby available number must not count as a recovered requested number. The [R](https://github.com/rOpenSpain/caRtociudad) and [Python](https://github.com/PyLadiesMadrid/pycartociudad) clients do not constitute additional independent reference systems.

## INE street ranges and section boundaries

The [electoral street directory](https://www.ine.es/dyngs/DAB/es/index.htm?cid=1390) contains municipal street codes, number intervals and postal districts. The [record specification](https://www.ine.es/prodyser/callejero/Dis_nuevo.xlsx) defines fixed byte positions. Use the January 2026 VIAS and TRAM records only. The INE [census geography](https://www.ine.es/dyngs/DAB/es/index.htm?cid=1389) provides polygons in UTM zone 30. These two sources can locate an area independently of a runtime portal search. They cannot validate entrance accuracy. TINUM 1 has odd endpoints in all 724,923 rows and TINUM 2 even endpoints in all 699,794 rows. Bounds describe assigned ranges and do not prove that intermediate numbers exist.

## Andalusian roads

The [Callejero Digital de Andalucía Unificado](https://www.callejerodeandalucia.es/portal/) publishes [WFS 2.0](https://www.callejerodeandalucia.es/servicios/cdau/wfs?service=WFS&request=GetCapabilities) road geometry. The named v_vial layer provides id_vial, ine_via, ine_mun, nom_tip_via, nom_via, fuente and geometry. The v_tramo segment layer lacks the street identifier needed for this join. We do not request the portal layer. The WFS advertises pagination and no access fee. The [legal notice](https://www.callejerodeandalucia.es/portal/aviso-legal) explicitly permits commercial derivatives under CC BY 4.0 with attribution. Fuente: CDAU (Entidades Locales-Junta de Andalucía- IGN).

For the 2026-12-30 sample, a GetFeature request with count=1 returned a total of 292,151. A hits request only reported 6,000. We checked the ordered page boundaries, full record count, ID uniqueness and each extracted page hash. The ZIP export uses ISO-8859-1. A comparison of 6,000 rows with GeoJSON found one street name with character substitution. Original spelling outside the ZIP character set is not recoverable from this export. Do not claim identity across formats. CDAU and CartoCiudad may share upstream data. Never use these results as independent reference coordinates.

## Postal intervals and orientation

The [Madrid municipal dictionary](https://datos.madrid.es/dataset/200075-0-callejero/resource/200075-5-callejero/download/200075-5-callejero.pdf) lists start and end numbers and qualifiers for postal stretches. The approximate coordinates at both ends belong to the whole street in the separate street table. A street may have many postal stretches. Joining on street ID alone would attach the same geometry to each one. No municipal data from this dictionary enter the index.

In Andalucía we tested whether the next same-parity range in a neighbouring census section identified one endpoint of a simple clipped axis. Of 636 development axis results, 34 had an adjacent range, 14 a simple continuous open line and 11 consistent evidence at one end. Only one additional case fell within 100 m. The index keeps the undirected sample.
