# Italy | evidence reviewed 2026-12-30 UTC

## Address evidence

IT covers all ISTAT regions and islands. San Marino and Vatican City have separate country codes despite postal links. DPR 223/1989 arts. 41–43 distinguish circulation areas, external accesses and internal numbering. See the [national register](https://www.anncsu.gov.it/it/consultazione-dellarchivio/open-data/) and [Bologna regulation](https://www.comune.bologna.it/amministrazione/documenti-e-dati/regolamenti/regolamento-toponomastico).

A typical query has a road class, dedication, civic and optional suffix, then five-digit CAP, comune and province abbreviation. Preserve leading zeros, articles and numerals in dedications. CAP may cover several comuni or part of one. Province boundaries and codes change. A frazione can precede the comune. Retain both names in bilingual municipalities including German and French forms. Fold accents and apostrophes for retrieval only. Preserve D and Dell tokens. Avoid translating directions or Roman numerals indiscriminately.

Civics can be attached, slash-separated or qualified by colour (red series in Florence and Genoa). Venice may use sestiere-wide numbers. Rural località, kilometre markers and scattered dwellings need distinct evidence. Scala, piano and interno identify subdivisions. SNC gives no civic. Avoid inferring positions from a PO box, intersection, building name, historic comune or bare number. Multiple accesses may share a building. Parity alone cannot establish an interpolation interval.

## Software inspection

|Repository and revision|Evidence and implications|
|---|---|
|[Nominatim](https://github.com/osm-search/Nominatim/tree/d871eb6) GPL and Apache components|src/nominatim_api/search/db_searches/address_search.py combines token penalty, optional postcode and viewbox penalties and importance. Separate interpolation branch uses numbered lines. Postgres/PostGIS and OSM name variants are comparison-only.|
|[Photon](https://github.com/komoot/photon/tree/1b102de) Apache 2|OpenSearch queries combine boosts and fuzzy terms, disabling fuzziness on short tokens. Nominatim import supplies multilingual names. Keep short civics exact.|
|[Pelias API](https://github.com/pelias/api/tree/48f7c88) MIT|middleware/confidenceScore.js distinguishes linguistic agreement and result type from Elasticsearch score. Structured fields, optional libpostal and separate interpolation require services and separately licensed imports.|
|[libpostal](https://github.com/openvenues/libpostal/tree/25099c5) MIT code|src/address_parser.c uses sequence features and trained weights. Italian dictionaries. No coordinates. Large model and mixed training provenance preclude bundling.|
|[OpenAddresses](https://github.com/openaddresses/openaddresses/tree/6a208ce/sources/it)|Discovery only. Piemonte maps civico_num and civico_sub, Lombardia points to province downloads. Verify upstream rights independently.|

CPU, storage and accuracy remain unmeasured. [Public Nominatim policy](https://operations.osmfoundation.org/policies/nominatim/) discourages bulk queries.

## Data and studies

* [ISTAT](https://www.istat.it/notizia/basi-territoriali-e-variabili-censuarie/) supplies census localities and housing counts. Version codes separately from current boundaries. [Terms](https://www.istat.it/note-legali/).
* ANNCSU offers monthly regional CSV archives. A denied download prevents establishing actual point completeness.
* [Bologna SIT](https://opendata.comune.bologna.it/explore/dataset/rifter_civici_pt/) publishes daily civic records with CAP, building and street identifiers. Coordinate acquisition is insufficiently documented for truth.
* [Piemonte BDTRE](https://www.geoportale.piemonte.it/geonetwork/srv/api/records/r_piemon:294c64e5-5888-43c4-9bb7-e3636721230e/formatters/xml) exposes production method per access. Orthophoto interpretation at map scale has uncertainty. Exclude automatic processing.
* [Lazio study](https://doi.org/10.19191/ep22.3.a463.031) reports 99% geocoded and above 56% at civic level across over a million residential addresses. Good accuracy by their classification varies from 82.7% in Rieti to 97.1% in Rome province. These resolution classes give no observed distances. Report regional distributions and retain misses. See also [selection bias in student addresses](https://doi.org/10.1289/ehp.11542).

## Italian tools and additional public feeds

* [capri 2505887](https://github.com/ClouDesire/capri/tree/2505887), AGPL-3.0. UrbanDataServiceImpl.kt fetches a comuni-json database, indexes by CAP and resolves a separate code through singleOrNull. The [Italian Cities 1139418](https://github.com/afrittella/italian-cities/tree/1139418) MIT Laravel model defines a one-to-many postal code relationship. Code licenses do not establish underlying postal data rights. Neither lookup supplies a verified civic point.
* [StreetMaster example 356eec3](https://github.com/StreetMaster/Comuni-italiani-VerifyFree-Rest-NET/tree/356eec3). frmVerifyFreeRest.cs sends Localita and Cap in a keyed request. The client does not expose server ranking. No data or implementation imported.
* [Regione Toscana ITER.NET 4.48](https://www502.regione.toscana.it/geoscopio/download/grafo_stradale/) includes a civic layer and street graph. Acquisition method varies between regional maps, local systems and orthophotos. The release has a colour field distinct from the numeric qualifier. Keep it during ingestion.
* [Sicilian CTN](https://dati.regione.sicilia.it/dataset/carta-tecnica-numerica-scala-1-2-000-numeri-civici) includes urban civic points by map sheet, some without street names or assigned numbers. Use the explicit residential category for a separate retrieval control only.
* [Regione Friuli Venezia Giulia](https://www.dati.friuliveneziagiulia.it/d/fcre-uegn) reports checks against participating municipal registers. Membership and road spelling do not guarantee positional accuracy.

ISTAT publishes [old and new municipality codes for Sardinia](https://www.istat.it/classificazione/codici-dei-comuni-delle-province-e-delle-regioni/). The 2026 province reform breaks the direct join to 2021 localities across the entire region. The statistical code is a versioned key.

The [Veneto open data portal](https://dati.veneto.it/opendata/Numerazione_civica_Comune_di_Verona) describes municipal external accesses in Verona, updated 23 April 2026 under CC BY 4.0. The published WGS84 shapefile has separate number and qualifier fields. Three points without a civic number are retained in the public projection only. Survey provenance is insufficient for independent validation.

[Ferrara ACI](https://dati.comune.fe.it/dataset/opendata-civici) publishes active municipal civic numbers through WFS. The CKAN license label is CC BY 4.0 but its hyperlink points to an ODC category. The [publisher's RDF](https://dati.comune.fe.it/dataset/opendata-civici.rdf) resolves the discrepancy with a direct CC BY 4.0 license URI on the ZIP distribution. The original layer georeferenced telecommunications service locations in 2000 and was updated through censuses and municipal registration. Exclude it from independent evaluation. WFS ZIP packaging and contents can change independently of the catalog date.

[Regione Piemonte BDTRE Edificio](https://www.geoportale.piemonte.it/geonetwork/srv/api/records/r_piemon:753327be-7ef2-4aa6-bf49-19e9eb6e0af4/formatters/xml) publishes building use, type and status under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The evaluation uses spatial association with the access layer from the same publisher. Building attributes provide context, not a second independent position or an official address-to-building link.

### Lombardy topography

Regione Lombardia's [Database Geotopografico](https://www.geoportale.regione.lombardia.it/metadati?p_p_id=detailSheetMetadata_WAR_gptmetadataportlet&p_p_lifecycle=0&p_p_state=normal&p_p_mode=view&_detailSheetMetadata_WAR_gptmetadataportlet_identifier=r_lombar%3A0092b7ba-c697-433b-b5f2-9f9d9b8694e3)
lists CC BY 4.0. See the [publisher terms](https://www.geoportale.regione.lombardia.it/note-legali)
and [municipal downloads](https://www.geoportale.regione.lombardia.it/download-pacchetti?p_p_id=dwnpackageportlet_WAR_gptdownloadportlet&p_p_lifecycle=0&p_p_state=normal&p_p_mode=view&_dwnpackageportlet_WAR_gptdownloadportlet_metadataid=r_lombar%3A0092b7ba-c697-433b-b5f2-9f9d9b8694e3&_jsfBridgeRedirect=true).
The DBGT 2.0 packages (distribution 514) contain mapping of varying ages and
scales, including aerial photogrammetry. A package timestamp does not date
the survey. Read the full dbgt.gpkg rather than the planning base. Preserve
the source layer, municipal scope, OBJECTID, CLASSREF and archive digest.
The coordinates are transformed from EPSG:7791 to WGS84, dropping Z and M.
Retain invalid shapes with a flag for filtering.

Milano, Monza and Abbiategrasso have building geometries. Only the latter
two packages include ACC_PC_ACC_PC_POS. These positions lack a verified
street and civic key. Assigning a nearby number would introduce unmeasured
error in dense blocks. Keep these layers separate from both serving and
evaluation. Counts of shape records need not equal census building counts.

Group EDIFC by CLASSID and the package's COD_CONS or DATA_CONS field
before joining CLASSREF. Keep distinct use codes at that same grain.
If multiple distinct attribute combinations remain, report their count
and leave type, status and scale null. Check geometry counts against the
original layer. In particular CLASSID alone is non-unique in Milano.

### Municipal civic views in Lombardy

The regional catalog lists CC0 1.0 for each of these municipal views.
Check the license and update date at the linked metadata before refreshing.
Use the public resource API because the older rows.csv export returns HTTP 410.
The eight ordered exports fit below the 50,000 row limit. Verify the complete
record count against the publisher before changing the lock.

|Municipality|View|Rows|Last data update (UTC)|
|---|---|---:|---|
|Cremona|[tcf3-tiq6](https://www.dati.lombardia.it/api/views/tcf3-tiq6)|26,127|2026-04-16|
|Bergamo|[pcif-9jj7](https://www.dati.lombardia.it/api/views/pcif-9jj7)|20,920|2024-09-19|
|Vobarno|[nrjs-kse2](https://www.dati.lombardia.it/api/views/nrjs-kse2)|5,234|2018-09-25|
|Vestone|[qr3e-i3f7](https://www.dati.lombardia.it/api/views/qr3e-i3f7)|2,859|2018-09-26|
|Bagolino|[i9zz-j7yd](https://www.dati.lombardia.it/api/views/i9zz-j7yd)|4,999|2018-09-26|
|Sabbio Chiese|[k3p3-5prp](https://www.dati.lombardia.it/api/views/k3p3-5prp)|2,733|2018-09-26|
|Roè Volciano|[bkm2-yh8f](https://www.dati.lombardia.it/api/views/bkm2-yh8f)|2,661|2018-09-27|
|Villanuova sul Clisi|[3t92-hvvu](https://www.dati.lombardia.it/api/views/3t92-hvvu)|3,547|2018-09-27|

These municipal releases are separate from DBGT. Longitude and latitude
or WKT point positions were checked against generalized ISTAT boundaries.
Survey methods and positional accuracy remain unverified. Use the records
for retrieval and same-source controls only. In particular the six Brescia
province releases have 2018 update dates. Some omit a qualifier field.
A missing qualifier can leave multiple entrances at one street number.

### Valle Sabbia

[Comunità Montana di Valle Sabbia, Accessi e numeri civici](https://www.dati.lombardia.it/api/views/kakt-jtas)
uses CC0 1.0. Data last updated 2018-03-29. Download the two ordered pages
together and verify both digests. The geography covers 25 municipalities,
including six with separate municipal releases. Preserve those six municipal
views and use the valley source only in the 19 remaining municipalities.
A valley qualifier can disagree with a municipal qualifier, even at the same
position, so no fields are filled across releases.

Of 54,056 raw records, 54,051 have nonzero projected coordinates. Interpreting
the pair as UTM 32N (EPSG:32632) agrees with the published geographic column
within one metre throughout. This is an inferred CRS and a consistency
check, not a measurement of survey accuracy. Compute output positions
from POINT_X and POINT_Y. Do not use the geographic column as ground truth.

### Monza, the province of Lodi and Brescia

The regional portal marks all three views CC0 1.0. These are source
observations, with no independent survey accuracy claim.

* [Monza municipal civic register](https://www.dati.lombardia.it/api/views/5nty-g6dv),
  2019-03-28. The published X and Y fields lack an explicit CRS.
  Treat them as UTM 32N (EPSG:32632) based on the independent coordinate
  representation check below. Exclude empty street names from serving.
* [Provincia di Lodi civic points](https://www.dati.lombardia.it/api/views/8vuy-6e5d),
  2023-08-02. The longitude and latitude fields are in degrees. The
  seven-digit Sezione_ISTAT values encode the region digit and a municipal
  identifier in this export. Validate against current ISTAT boundaries.
  Map Camairago and Cavacurta to Castelgerundo. Preserve 21 records without
  a municipal key in the dataset only. No nearest-town assignment.
* [Brescia municipal street names](https://www.dati.lombardia.it/api/views/k2xa-yjg3),
  2019-06-24. All 1,387 street codes are unique and marked non-historical
  in the snapshot. The register does not supply civic positions or roadway
  geometry. See also the [city documentation](https://www.comune.brescia.it/it/documenti_pubblici/toponomastica).

Compare Monza positions with the nearest of 11,556 DBGT accesses, using a
common metric CRS. Median distance was 2.29 m for both EPSG:32632 and
EPSG:7791, versus 25.96 m for ED50 / UTM zone 32N. This distinguishes
the broad projection choice but cannot establish the exact datum. There
are 53 observations over 100 m from a mapped access. DBGT is used only
for checking, with no transfer of identifiers or coordinates. The two
releases may share upstream records. Never score this as independent truth.

### Romagna municipal unions

The Emilia-Romagna regional catalog and ZIP distribution records both
specify CC BY 4.0. Use the two union-wide releases to avoid double
counting records republished by member municipalities.

* [Unione dei Comuni Valle del Savio](https://dati.emilia-romagna.it/dataset/udcvs-numeri-civici-2)
  integrates the regional topographic database, municipal registry checks,
  business information and civic surveys. The WFS uses ETRS89 / UTM 32N.
  Use only the union view, with no resident counts or household attributes.
* [Unione della Romagna Faentina](https://dati.emilia-romagna.it/dataset/udcb_ra-numeri-civici)
  publishes the municipal property register (ACI) maintained as numbers
  are assigned, changed or retired. The supplied PRJ specifies Monte Mario
  / Italy zone 1. Use the municipality identifier ID_ENTE. COMUNE is
  missing in some rows. Skip cadastral and parcel attributes.

Neither release establishes independent ground truth. In particular the
Cesena and union releases cannot serve as independent checks for each other.

### Municipal registers in Palermo and Parma

[Palermo's open data portal](https://opendata.comune.palermo.it/opendata-dataset.php?dataset=1782)
publishes the municipal contribution to ANNCSU as an annual CC BY 4.0
distribution. The April 2026 register uses method 3 throughout.
The [ISTAT technical specification, section on access coordinates](https://www.istat.it/wp-content/uploads/2022/05/Specifiche-tecniche-anccsu-2024.pdf)
defines this as indirect derivation from a territorial database with an
estimated accuracy under 5 m. That class is a publisher designation.
The actual error has not been measured here. Coordinates follow the
national ETRF2000 frame. RDN2008 to WGS84 operation (1) leaves decimal
longitude and latitude numerically unchanged at this precision.

[Parma's December 2025 point layer](https://opendata.comune.parma.it/dataset/livello-cartografico-dei-numeri-civici-di-parma-2025)
is available in UTMRER and RDN2008. The city documents transformation of
the latter with the regional NTv2 grid. Read the RDN2008 UTM zone 32N
shapefile as EPSG:7791. Its NOMEVIA and NomeANNCSU fields encode two
orders of personal names in street labels. These explicit alternatives
avoid speculating about where a surname begins or ends.

Both sources are index inputs. Their addresses and positions are useful
for retrieval tests only. Keep both out of independent evaluation.

## Municipal registers in Veneto, Emilia-Romagna and Liguria

The [source table](README.md#reuse-and-attribution) links to the city resources. On 30 December 2026 two downloads each of Padova, Rimini and Genova produced identical bytes. Reggio Emilia's GeoServer regenerated the archive. Both exports yielded the same sorted extract. The city catalog has a generic attribution label, while the shape resource itself specifies CC0 1.0 (A11_CCO10). Preserve attribution and review both levels on updates.

* Padova supplies WGS84 points with a street code and separate numeric and alphabetic parts. A dash occupies 44,220 empty qualifiers. Use the export ordinal for provenance within this snapshot only.
* Reggio Emilia supplies WGS84 access points, street IDs and four postal codes. Keep numeric subnumbers after the slash. The municipal publisher uses the short form Reggio Emilia alongside the statistical name Reggio nell'Emilia.
* Rimini links directly to its cartographic GeoJSON export on ArcGIS Open Data. The resource contains municipal features with ID_CIVICO. No geocoding service is involved in extraction. The measurement methods for these three registers are insufficiently documented for independent evaluation.
* Genova has 10,515 range records for 4,002 street codes. The colour flag distinguishes red numbering in 3,634 records. Even and odd series have their own bounds and qualifiers. Without a georeferenced segment or access, the range cannot locate the entrance. Keep these records for analysis and use only the street identity in search.

## Main and secondary entrances

[Comune di Trento](https://dati.trentino.it/it/dataset/numeri-civici-open-data)
defines a single main entrance per civic number and potentially several
secondary entrances. The CC0 resource is a ZIP containing GeoJSON in
ETRS89 UTM 32N. Two downloads on 30 December 2026 had different ZIP
digests but identical GeoJSON bytes. Pin the uncompressed payload,
including feature order. The source provides three CAP codes and 16
district names. It does not supply independent position accuracy for this
evaluation.

[Comune di Messina](https://opendata.comune.messina.it/dataset/08f64302-54e3-4d77-be2b-e9f2abaa1194)
publishes a CC BY 4.0 survey validated by its toponymy service. Its
metadata explicitly warns that some civic numbers were reassigned and
may differ temporarily from those in civil registers. A licensing addendum
permits reuse by OpenStreetMap. This extraction uses the city's direct
CSV and no third-party mapping database. Do not extrapolate the 168
observed street names to citywide coverage.

The Asti GIS viewer and Moncalieri's ANNCSU project documentation did
not establish a separately licensed bulk source independent of the
Piemonte reference. The benchmark files remain separate from compilation.

The Addok 1.3.2 implementation in
addok/helpers/text.py (see [the release](https://pypi.org/project/addok/1.3.2/))
flags only an initial numeric token. The indexer concatenates normalized
house-number tokens in helpers/index.py and the matcher reconstructs a
token from the query in helpers/results.py. A street-first Italian query
therefore needs explicit handling before comparing civic retrieval.
The evaluation protocol includes both the original and adapted versions.

## Piemonte settlement names

ISTAT census localities can include a settlement type in the official
name. A named road may also refer to a settlement in the same municipality.
Neither a locality name nor a road destination describes an entrance.
The [paired experiment](bench/README.md#piemonte-locality-fallback)
therefore distinguishes full settlement labels from a weaker inference
based on a road name. It uses only existing ISTAT localities and the
municipality directory at runtime. No additional civic source was verified
as independent of the regional reference.
