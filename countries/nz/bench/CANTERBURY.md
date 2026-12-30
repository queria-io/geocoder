# Canterbury district audit

Contains data sourced from Canterbury Maps and partners licensed for reuse under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Use the [Rating Units and snapshot format](WAIMAKARIRI.md) without the roof layer. Keep each council in a separate private working directory named after the lower-case first word of LocalCouncil, with pages in its plots subdirectory. Use these exact council filters.

* Development after initial scoring — Kaikoura District Council, Mackenzie District, Waimate District Council.
* Geographic check after freezing — Ashburton District Council, Hurunui District Council.

Use the same single-ring, unique-label, residential and lifestyle restrictions as Waimakariri. Append the district to each street field verbatim, including any repeated district stem. This tests district extraction with explicit context. No postcode is added. District labels are compared without macrons and case distinctions. Council addresses can share lineage with the register. These are auxiliary property tests. The distance to the NZTM polygon is zero for any point inside it or on its boundary. A large property may cover several dwellings. Neither polygon distance nor distance to the internal centroid establishes the location of an entrance.

Run in separate private roots. Use the built national Worker and set NZ to its absolute country directory.

```sh
flag="" # set to --reserve in the second root
python "$NZ/bench/canterbury.py" $flag
for sample in external panel; do
  root=$PWD
  (cd "$NZ" && node bench/run.mjs "$root/$sample.json" "$root/nz-$sample.json")
  "$NZ/node_modules/.bin/tsx" "$NZ/bench/score.ts" "$sample.json" "nz-$sample.json"
  python "$NZ/bench/canterbury.py" $flag "$sample.json" "nz-$sample.json"
done
```

The panel is a subset of external, taking the first 250 records per district by SHA-256 of nz-j1 followed by a colon and the decimal OBJECTID. For Photon 1.3.0 use the [local comparison procedure](WAIMAKARIRI.md) with `bash "$NZ/bench/canterbury.sh" "$DUMP" "$JAR"` in a fresh comparator directory. Append the third argument `reserve` for the second import. Run photon.py on external for both groups and on the check panel separately. Substitute its JSON output for the Worker predictions in both scoring commands. The rectangles limit competing candidates. Keep the ODbL comparison data isolated.

For national register probes, in a separate private root run both generators with the current register Parquet path. Score with the same Worker command above using highways and authority as sample names. Also run `python "$NZ/bench/highways.py" "$sample.json" "nz-$sample.json"` for exact source-ID recall. Route style uses the first SHA-256 byte of nz-route-v1, colon and ID modulo four. Authority probes select up to 30 per authority and suffix type by MD5 of ID followed by nz-j-ta. The strata are disjoint. Neither probe estimates population accuracy.

After scoring, run the following diagnostics. COMP holds the isolated comparator outputs, with full.json in input order. The first command tabulates first-result distance classes, Worker first, using hit for at most 100 m and distant for over 1 km. The second command counts unanswered plots with current points from the same district inside the plot. It compares the first space-separated number token literally ignoring case, then checks a folded road prefix. A shared prefix does not prove an exact match. A point outside the plot can still be valid. Never use these spatial joins for selection, retrieval or labelling reference records.

```sh
"$NZ/node_modules/.bin/tsx" "$NZ/bench/paired.ts" external.json nz-external.json "$COMP/full.json"
python "$NZ/bench/plot_audit.py" external.json nz-external.json "$PARQUET"
```
