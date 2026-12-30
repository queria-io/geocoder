# Private inputs

Only the physical register enters the build. Do not put input or prediction files in Git. Run from an isolated data directory with the Python dependencies in the national build plus pyproj 3.8 and shapely 2.2.

* plots.py reads the complete STDC Assessment capture, using ADDRESS and OBJECTID and EPSG:2193 rings. Use service 9500c6f5a6c14d84a8dc1171b5ab65ba layer 1, ascending OBJECTID pages of 1000, original geometry. Check the revision on both ends. Exclude unnumbered entries, repeated normalized text, complex geometry, outside centroids and plots crossing 2 km NZTM cells. Seed nz20261230 hashes the entire cell into one fold. Unit strings at a shared site stay together geographically. Large rural sites are underrepresented. Use only dev.json until freeze. CC BY 4.0, South Taranaki District Council, parcel centroids calculated here.
* matching.py ADDRESS_PARQUET samples up to five records per authority and kind. Matched-register and practical variants have no postcode and are dependent.
* photon.py INPUT.json comparator/run.jsonl uses only a local service, no geographic bias parameter. Use an empty output on each new run. Keep ODbL results isolated. Never load them into index or truth.
* From the country folder run npm run --silent score -- INPUT.json PREDICTIONS.json. Each prediction is an ordered array. Check paired input hashes. Top k is proximity within 100 m, not an identity test. Counts have two denominators. Missing municipality evidence stays unknown. No answers means null distance percentiles. Distances use the Japanese local-distance approximation in metres.

## Reproduce controls

Use an absolute path for the private working directory. Run population.py with the address Parquet, the census coverage CSV and population.json. It uses largest remainders on 2023 usually resident counts. Run panel.py dev.json panel.json for a 200-site development subset. Run region.sh from a directory containing Photon 1.3.0 and the [NZ 1.0 dump](https://download1.graphhopper.com/public/australia-oceania/new-zealand/index.html) saved as nz.zst. Use Java 21. This restricted comparison excludes competing places outside the window. Data © OpenStreetMap contributors, ODbL. The current dump changes over time.

From the country directory after the national build:

```sh
node bench/run.mjs "$PRIVATE/dev.json" "$PRIVATE/predictions.json"
npm run --silent score -- "$PRIVATE/dev.json" "$PRIVATE/predictions.json"
python bench/roads.py "$PRIVATE/roads.parquet"
ROADS=1 node_modules/.bin/sdb build
node_modules/.bin/tsx bench/roads.ts "$PRIVATE/panel.json" "$PRIVATE/road-only.json"
bash bench/perf.sh "$PRIVATE"
python bench/perf.py "$PRIVATE"
```

The road control removes all address evidence nationwide. A unique folded road name selects the point halfway along the line. This control has no territorial authority field. Never deploy its index. The performance harness uses local workerd, a ranged file service, the first population sample repeated once and a total of 100 single lookups per condition. Batch uses 250 inputs. The Japanese control reads two fixture town rows via the Japanese SDB client. No Japanese address parsing, production network or full Japanese dataset is measured. Linux /proc ticks are coarse per-process CPU estimates and VmHWM includes the entire workerd process. Waves count intervals with outstanding reads and can overcount at zero simulated delay.

For an independent measurement of allocation, run `HEAP=1 BATCH=25 node bench/run.mjs "$PRIVATE/batches.json" "$PRIVATE/heap.json" workerd 0` after perf.sh. This samples V8 heap and backing store after the response via the local inspector. It can miss transient allocations. Keep its latency measurements separate.

The optional second parcel audit uses `plots.py --north`. Contains data sourced from Taranaki councils and partners and licensed for reuse under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Use [TRC Property Rating](https://www.arcgis.com/home/item.html?id=73214348e9a242349384bf18d116618b) layer 0, EPSG:2193 envelope 1664000,5664000,1780000,5719000, OBJECTID and Property_Address only. Exclude polygons extending south of 5664000 m, beyond the maximum northing of the entire southern reference. All eligible sites are reserved for geographic testing. Municipality correctness is unknown and the published polygon method does not establish complete independence.

## Single-roof sensitivity analysis

Use the three Taranaki authority extracts of [LINZ NZ Building Outlines](https://www.arcgis.com/home/item.html?id=ef40ae8beaff4b6eb43f3c6971b34d1b), edit revision 1797383754207. Crown copyright (c) - Land Information New Zealand, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Retain the original rings in NZTM as rings_nztm (list of rings of XY pairs), building_id, capture_method and territorial_authority in one outlines.parquet per authority. The method computes roof centroids for evaluation only. Keep these extracts entirely outside the index build. Use Shapely 2.2, DuckDB and pyproj as above.

From the private input directory with both original council captures and their plots.py outputs, set NZ to the absolute country directory and ROOFS to the revision directory.

```sh
python "$NZ/bench/roofs.py" "$ROOFS"
for t in dev north; do
  (cd "$NZ" && node bench/run.mjs "$OLDPWD/$t.json" "$OLDPWD/$t-pred.json")
  python "$NZ/bench/subset.py" "$t" "$t-pred.json" "$t"
  for ref in plots roofs; do
    "$NZ/node_modules/.bin/tsx" "$NZ/bench/score.ts" "$t-$ref.json" "$t-selected.json" > "$t-$ref-score.json"
  done
  python "$NZ/bench/panel.py" "$t-eligible.json" "$t-panel.json"
done
```

Run the Worker and the isolated regional Photon service on each panel as above. The mask uses all intersecting roof rings. Require exactly one, valid, single-part and strictly inside the plot with an interior centroid. Exclude repeated building IDs within each cohort. The panel filter applies the comparator window before deterministic sampling. Neither the original southern check fold nor register predictions influence selection. A single detected roof need not be a residence. Undetected structures, vintage differences and council address origins limit inference.
