# German geocoder (experimental)

Standalone Worker. Postal locality lookup spans all 16 Länder. House numbers cover Berlin, Brandenburg, Baden-Württemberg, Lower Saxony, Rhineland-Palatinate, Mecklenburg-Western Pomerania, Saxony, Hamburg, North Rhine-Westphalia, Hesse and Thuringia, with a municipal pilot in Haar, Bavaria. A response can be empty. The [benchmark](BENCHMARK.md) separates postal lookup, indexed spelling tests and independent positions.

## Build locally

Use Node 24, Python 3.12 and the repository's Worker dependencies. From this directory, install them once and build from the locked releases.

```sh
(cd ../../worker && pnpm install --frozen-lockfile)
npm ci
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
bash scripts/build.sh
python bench/sample.py
python bench/regional.py
node_modules/.bin/tsx --test bench/test.ts
node bench/local.mjs full
```

The local workerd harness listens on 127.0.0.1:8799. It emulates R2 using range reads from public/full/data. The standalone entry is src/index.ts. Bind INDEX to an R2 bucket with data/ at its root. Use immutable builds and replace the binding with the matching Worker. Supply KEYS before exposing an authenticated service. No deployment is part of the build.

The publisher URLs can change in place. Keep the locked `.cache/<code>.zip` or `.cache/<code>.csv` inputs. A hash mismatch stops the build. Check metadata, rights, schema, counts and region bounds before revising sources.json. Recreate affected projections when changing the transform. Never retry a blocked publisher. Use PANEL=area or PANEL=pilot on the build command for postal-only or postal plus Berlin. The build uses the same projections for every panel. Regenerate all panels when changing keys.

### State snapshots

The full panel has 16,778,410 eligible house points from 11 state releases and one municipal sample in Bavaria. There is no house layer for Bremen, Saarland, Saxony-Anhalt or Schleswig-Holstein. See [measurements](BENCHMARK.md) for what was tested. Localities, building references and postal records differ in precision and coverage.

On a cache miss for NW, scripts/project.py calls scripts/nrw.py. This keeps 452 JSON pages under .cache/nrw, along with receipts for the response timestamps and hashes. Cached pages can also be stored as `<offset>.json.gz` after verifying the original bytes. It creates a deterministic ZIP of selected columns in page order. Retain the ZIP for offline builds. A change in count, order or values can invalidate the lock. After HTTP 403 or 429 the collector writes a stop marker. Check publisher access before resuming. Never mix snapshots when revising the lock. For TH the projection resolves component identifiers after streaming the GML. Run the ingestion tests with `python -m unittest discover -s scripts`.

### Municipal additions

The Bavarian file is an example release from Haar dated 1 March 2024. Only 3,476 complete address points enter retrieval. The provider gives X and Y without a confirmed datum. The build assumes ETRS89 / UTM 32N from the coordinate range and checks the location against a town envelope. This does not establish survey precision. See source.coordinate_note. Do not infer state-wide coverage.

Hamburg search also accepts a city and district joined by a hyphen. The builder assigns aliases only for a point strictly inside a single polygon in the separately locked 2017 district snapshot. This does not validate today's boundary and does not change the original address file. Keep the boundary attribution in the response. To isolate the two additions for development, use PANEL=supplement with the build command. Finish with the full panel before running country tests.

## HTTP

- GET /v1/forward?address=10115%20Berlin&include=codes
- POST /v1/forward/batch with JSON `{"addresses":["Berlin","Potsdam"],"limit":3}`. One to 25 strings. Results follow input order.
- GET /v1/reverse?latitude=52.52&longitude=13.4 returns nearby indexed points within 600 m. It cannot establish an administrative boundary.
- GET /v1/autocomplete?input=Ber&limit=5 searches locality prefixes of at least two normalized characters.

Supply limit (1–20, default 1) and include=codes to get state and available postal code. Enter a street, number, comma, optional five-digit postal code and town. A leading number also works with an explicit comma between street and place. Use fallback=area on forward or in the batch body only if a postal locality point is useful when the number fails. Even an exact postal lookup may be kilometres from the site. BW, NW, HE, TH, NI, RP, BY and MV lack point-level postal codes. For such points an input code must support the state, but the code itself remains unverified. Without a code, even a matching street and number may be in another state. With area fallback, a unique postal entry can return match_level=postal_code and locality_matched=false. Ambiguous cross-state localities after a failed street search can return alternatives with no selected result. The service does not match people, units or PO boxes. Check ambiguous and candidate_count before accepting the first result.

For Hamburg only, set `fallback=street` to allow an estimate when a bare house number is missing. A result with `estimated=true` and `match_level=street` gives either a compact group of suffixed addresses (`address_cluster`) or a midpoint between two nearby same-parity numbers (`interpolated`). The returned number repeats the request. Its existence is unverified. The field `support_ids` identifies the official points used. See [bounds and exclusions](DESIGN.md#optional-hamburg-street-estimates). Leave fallback unset for strict matching.

## Source notices

Keep the attribution and URI in each result. Modified projections use WGS84. [Release lock](sources.json) gives archive hashes and original member names. A source_id combines a region with an upstream ID or a version-specific row number.

- GeoNames, https://www.geonames.org/ — [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Only rated postal records assigned to a state.
- Geoportal Berlin / Hauskoordinaten Berlin — [DL-DE Zero 2.0](https://www.govdata.de/dl-de/zero-2-0).
- Datenquelle: LGL, www.lgl-bw.de, [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0), Daten geändert.
- © GeoBasis-DE/LGB, [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0), Daten geändert. [Georeferenzierte Adresse](https://geobroker.geobasis-bb.de/gbss.php?MODE=GetProductInformation&PRODUCTID=51600a1d-c7a3-4211-aff8-e94fb7dc166d), cached source archive via OpenAddresses.

Additional attribution for the regional releases is recorded in [sources.json](sources.json). The coordinates are transformed, filtered and indexed. Keep the original URI, attribution and indication of changes with redistributed results.

- Geobasis NRW, Gebäudereferenzen NW, DL-DE Zero 2.0, Daten geändert.
- Hessische Verwaltung für Bodenmanagement und Geoinformation, DL-DE Zero 2.0, Daten geändert.
- © GDI-Th, CC BY 4.0, Daten geändert.
- Quelle: Auszug aus den Geodaten des Landesamtes für Geoinformation und Landesvermessung Niedersachsen, ©2026, CC BY 4.0, Daten geändert. OpenAddresses.
- ©GeoBasis-DE / LVermGeoRP 2026, dl-de/by-2-0, www.lvermgeo.rlp.de [Daten bearbeitet].
- GeoSN, dl-de/by-2-0, Daten geändert.
- Freie und Hansestadt Hamburg, Landesbetrieb Geoinformation und Vermessung (LGV), dl-de/by-2-0, Daten geändert.
- ©GeoBasis-DE/MV/CC BY 4.0 (Quelle verändert). OpenAddresses.

The extra address_point level indicates an official point without a confirmed position inside a building. NI uses representative points of building geometries. In MV, a cadastral district can be returned with no verified municipality. NI and MV extracts without a persistent identifier use the one-based data row in the pinned source version. Check state_ambiguous on no-code inputs. A single indexed street can still have a namesake elsewhere.


- Stadt Haar, [Hausnummernverzeichnis](https://open.bydata.de/api/hub/search/datasets/hausnummernverzeichnis-haar), Beispiel 01.03.2024, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), Daten geändert.
- Freie und Hansestadt Hamburg, Landesbetrieb Geoinformation und Vermessung (LGV), [Stadtteile 2017](https://www.daten-hamburg.de/geographie_geologie_geobasisdaten/ALKIS_Verwaltungsgrenzen/ALKISVerwaltungsgrenzen_HH_2017-01-24.zip), [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0), Daten geändert.

### Input spelling

A five-digit postcode can carry a D- or DE- prefix. Preserve leading zeros. An attached number after a recognized street ending requires a following comma or postcode, as in `Musterweg12b, DE-01234 Beispiel`. A literal street ending in Nr. or Hausnummer takes precedence. If the literal number key is absent, the service can retry without that marker. This can cost another index lookup. A missing spelling in the source can make an alternative interpretation ambiguous. Supply the official spelling and a space before the number when possible.

### Postal locality recovery

Use `fallback=locality` on forward or batch queries with a postal code to try a town variant when the literal address has no candidate. The default behavior stays strict. The option uses the existing postal index and still requires the street and full house number. It can handle an omitted geographic qualifier, an abbreviated preposition, an appended district or a single edit in a long place name. For six or seven normalized input characters it can restore a missing adjacent repeated letter. This option does not enable area or street estimates.

Recovered results include `locality_variant`, `locality_matched=false` and `postal_evidence` with the postal locality, attribution and source row. A removed district has `district_verified=false`. A null point-level postal code remains null. The lookup checks state agreement, which cannot establish that a building lies inside the requested postal area. A missing literal name or a plausible but wrong spelling may lead to another locality. Review these results before relying on them.

### Optional Munich building panel

The default index remains unchanged. A separate panel combines Haar, two adjacent 2 km by 2 km Munich CityGML tiles and national postal localities. The panel adds 5,115 address labels on 4,870 building points. Neither city nor state coverage is implied. A BY-LOD2 result uses a representative point inside a building ground polygon. It has no verified entrance or postcode. West IDs start with BY:LOD2- and east IDs with BY:LOD2-E: followed by the original building identifier. On shared buildings the suffix :multi:N identifies a one-based position within the locked source list. Such results have shared_building=true and are excluded from reverse lookup. Positions can change across releases.

© Bayerische Vermessungsverwaltung, [3D-Gebäudemodelle LoD2](https://geodaten.bayern.de/opengeodata/OpenDataDetail.html?pn=lod2), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), Daten geändert. The [municipal manifest](https://geodaten.bayern.de/odd/a/lod2/citygml/meta/metalink/09162000.meta4) changes over time. Use the snapshot hash and URL in munich.json. A changed tile fails validation and needs a fresh review.

After preparing DE and BY, run the following from the country directory. Stop on any failed download. The panel has separate entries and output files. To include the verified projection in a fresh full build, set WITH_MUNICH=1 for the entries step. The combined full build has not been benchmarked.

```sh
set -e
curl -fS "$(node -p "require('./munich.json').url")" -o .cache/690_5334.gml
sleep 2
curl -fS "$(node -p "require('./munich.json').east.url")" -o .cache/692_5334.gml
python scripts/munich.py .cache/690_5334.gml .cache/692_5334.gml
PANEL=munich python scripts/entries.py
PANEL=munich node_modules/.bin/sdb build
```

### Optional street spelling

Use `fallback=spelling` on forward or batch requests. For equal-quality house candidates the original street spelling takes precedence over the ID tie break. Comparison preserves punctuation and umlauts while folding case and whitespace. All ambiguity warnings remain in effect. The default order is unchanged.

With a postcode and no literal or marker match, the option can try one change. It recognizes Dr., Prof. and St. at the beginning of a street and Doktor, Professor and Sankt in the opposite direction. Terminal Pl. can expand to Platz. The city and complete number must remain fixed. The option rejects multiple eligible hits. It does not combine with locality recovery or estimates.

A recovered result carries `street_variant=abbreviation`. If the point lacks a postcode the response retains the null field and includes `postal_evidence`. In that case the supplied code must list exactly one matching locality for the input name, with the same state and normalized town as the point. This cannot verify an individual building's postcode. A shortened title may have a different local meaning.

### State constraints on forward search

When the caller knows the German state, pass its uppercase two-letter code in `state` on the forward endpoint, for example `/v1/forward?address=Neuendorf&state=MV&include=codes`. On a batch the JSON field applies to every address. Group mixed inputs by state first. Valid codes are BW, BY, BE, BB, HB, HH, HE, MV, NI, NW, RP, SL, SN, ST, SH and TH. An invalid code returns HTTP 400.

The filter applies before fallback selection, sorting and limits. An incorrect constraint may suppress the right record or select a namesake. A state without indexed houses cannot return house matches. Same-state ambiguity and cadastral district limitations still apply. Without a constraint, multiple states among eligible house hits trigger `state_ambiguous` even if postal labels omit a state. This warning does not change the first hit. Request several candidates and check `ambiguous` before accepting one.

### Mecklenburg-Western Pomerania

The full build includes the [state cadastral boundaries](https://laiv.geodaten-mv.de/afgvk/Liegenschaftskataster/Beschreibung?produkt=DFG) dated 2026-09-29, ©GeoBasis-DE/MV/CC BY 4.0 (Quelle verändert), [license](https://creativecommons.org/licenses/by/4.0/). The pinned GeoPackage is inside the DFG archive in sources.json. Run `python scripts/mv.py` after project.py to regenerate just the enriched projection. The entries step runs it automatically in a full build.

For verified points the API returns both `municipality` and `cadastral_district`. Use `include=codes` for the eight-digit municipal identifier `ags` and six-digit cadastral district identifier `gmk`. They are strings. Searching by either name alone can produce namesakes. If both are known, supply the locality as `Municipality OT District`, `Municipality Ortsteil District` or `Municipality Gemarkung District` after the street and house number. No state parameter is needed. The district is checked against the cadastral name. An unknown pairing can remain unanswered.

In MV, `fallback=spelling` can also return `street_variant=surname` for a full hyphenated street name recorded locally in a shorter form. This requires a postcode, a verified municipality and district, a unique number candidate and one postal entry matching the municipality or its cadastral district in MV. Check the returned street and postal evidence. The pairing is a hypothesis and cannot prove official equivalence. Omitting the state is supported. Omitting the postcode disables this rule.
