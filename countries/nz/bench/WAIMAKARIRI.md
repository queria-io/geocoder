# Residential and lifestyle properties in Waimakariri District

## Reference construction

* Contains data sourced from Canterbury Maps and partners licensed for reuse under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Rating Units](https://www.arcgis.com/home/item.html?id=e6684238e1d44d72a3dadccb857509dd), layer 2. Filter LocalCouncil to Waimakariri District Council. Keep OBJECTID, StreetAddress, LocalityName, LandUse, Category, PublishDate and geometry. Append the district name to every StreetAddress, without a postcode. This gives both systems administrative evidence. It makes authority recovery an extraction test.
* [Building Footprints and Outlines](https://www.arcgis.com/home/item.html?id=0bdb2359de5b4b13ba50c749a7838395), Waimakariri District Council, layer 6, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Keep OBJECTID, SURVEY_NAME, DATE_FLOWN, LICENSE, ACCURACY_XY and geometry. The original aerial surveys span multiple vintages. Only polygon centroids are derived here. No rating boundary, roof or evaluation-specific label enters the index.
* The council assigns numbers and reports them to LINZ. Survey geometry provides a separate location reference, but the street numbers have a common origin. This is an external residential sensitivity test. It cannot establish independent national accuracy. See [sources and classifications](../RESEARCH.md).
* Restrict LandUse to 91, 92, 21 and 22. Require an initial number, a letter, a unique normalized street address within the district, and a valid single-ring polygon with an internal centroid. Exclude plots crossing a 2 km NZTM cell boundary. This favours smaller properties and excludes repeated labels even if they belong to different communities. The first byte of SHA-256 of `wai-v1:x:y` below 64 reserves the whole cell for confirmation. No sampling by error or prediction availability. Aggregate land use and token frequencies were examined before allocation.
* Retain an additional roof cohort when exactly one outline ring intersects the property, with one part, full containment, an internal centroid and no repeated building ID. Compute both centroids in EPSG:2193 then transform to WGS84. Score the same predictions twice. The roof is not necessarily the occupied building, especially on lifestyle properties. One rating record can represent several units.

## Reproduction

Use a private directory with plots and roofs subdirectories. Each contains ArcGIS JSON pages of 1,000 records in ascending OBJECTID order, with outSR=2193. Each ready file contains the SHA-256 of the entire sorted ID list serialized with Python json.dumps defaults. Name pages HASH-000000.json, HASH-001000.json and so on. Each sidecar with suffix .sha256 contains the SHA-256 of the raw page. The services are live. ID checks cannot exclude in-place edits. Preserve a dated copy to reproduce historical results.

Set NZ to the country directory. Use the dependencies in [the benchmark protocol](README.md).

```sh
python "$NZ/bench/waimakariri.py"
# Run for dev first. Use check only after freezing the method.
sample=dev
root=$PWD
(cd "$NZ" && node bench/run.mjs "$root/$sample.json" "$root/nz-$sample.json")
python "$NZ/bench/waimakariri_score.py" "$sample" nz
for ref in "$sample" "$sample-roofs"; do
  "$NZ/node_modules/.bin/tsx" "$NZ/bench/score.ts" "$ref.json" "nz-$ref.json" >"nz-$ref-score.json"
done
```

## Local comparison

Photon 1.3.0, Java 21, [New Zealand dump](https://download1.graphhopper.com/public/australia-oceania/new-zealand/index.html) dated 2026-12-27. © OpenStreetMap contributors, ODbL. No comparator records are used for the reference or index. Start in a new isolated directory. A predefined rectangle around the outline service covers longitudes 171.9 to 172.8 and latitudes −43.5 to −42.9. Regional import reduces competing matches outside this rectangle. The Worker uses the full national index.

```sh
bash "$NZ/bench/waimakariri.sh" "$DUMP" "$JAR"
java -XX:TieredStopAtLevel=1 -XX:+UseSerialGC -Xmx3g -jar "$JAR" serve -listen-ip 127.0.0.1
```

From the evaluation directory set COMP to the absolute isolated comparator directory. Start with no prior predictions. Both services receive just the same text and the top-five limit.

```sh
python "$NZ/bench/photon.py" check.json "$COMP/wai-check.jsonl"
python "$NZ/bench/waimakariri_score.py" check "$COMP/wai"
for ref in check check-roofs; do
  "$NZ/node_modules/.bin/tsx" "$NZ/bench/score.ts" "$ref.json" "$COMP/wai-$ref.json" >"photon-$ref-score.json"
done
```

The paired engine comparison uses all confirmation inputs. Do not tune against this partition. Distances use the common Worker benchmark function. An absent match contributes to the all-input denominator for proximity and never to the count of distant replies. Photon authority labels require a district name in the district, county or city field. Returning a number does not verify that number.
