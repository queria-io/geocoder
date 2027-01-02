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

## Official road and locality context

The additional geographic round uses the same source, plot eligibility, input construction, seed and metrics. Keep separate snapshot directories and use exactly these council labels.

* Development — Timaru District Council.
* Check — Selwyn District Council and Waitaki District Council. Only the portion of Waitaki published in this service is eligible.

Use `--round K` in both roots for generation and polygon scoring, adding `--reserve` in the check root only. Freeze before generating the latter. The baseline is 9113e9a with the previous places tree. Use a separate checkout and set INDEX_ROOT and BUNDLE to its public directory and bundled Worker when comparing with an earlier build. Use the same national address revision in both. Keep each Worker with its own index.

```sh
# Timaru. Add --reserve to both canterbury.py invocations for the two other districts.
python "$NZ/bench/canterbury.py" --round K
root=$PWD
for sample in external panel; do
  (cd "$NZ" && node bench/run.mjs "$root/$sample.json" "$root/nz-$sample.json")
  "$NZ/node_modules/.bin/tsx" "$NZ/bench/score.ts" "$sample.json" "nz-$sample.json"
done
python "$NZ/bench/canterbury.py" --round K external.json nz-external.json
```

Use a single regional Photon 1.3.0 index with competing cities. In a fresh directory run `bash "$NZ/bench/canterbury.sh" "$DUMP" "$JAR" K` and start the service as above. For each group in its own private directory set COMP to a different empty output directory. Do not resume a previous panel with new input.

```sh
python "$NZ/bench/photon.py" panel.json "$COMP/panel.jsonl"
"$NZ/node_modules/.bin/tsx" "$NZ/bench/score.ts" panel.json "$COMP/panel.json"
"$NZ/node_modules/.bin/tsx" "$NZ/bench/paired.ts" panel.json nz-panel.json "$COMP/panel.json"
```

For the national spelling test in a new private directory run the following commands. Each label comes from the same official sources used to build the index. Select up to 40 rows per authority and form, ordered by MD5 of the decimal ID plus nz-k, then label. Forms may share a point. Major names are a diagnostic control and are not loaded as aliases. The small number of eligible major names prevents generalization.

```sh
python "$NZ/bench/context.py" "$NZ_ADDRESSES" "$NZ_ROADS" "$NZ_LOCALITIES"
root=$PWD
(cd "$NZ" && node bench/run.mjs "$root/context.json" "$root/nz-context.json")
python "$NZ/bench/highways.py" context.json nz-context.json
"$NZ/node_modules/.bin/tsx" "$NZ/bench/score.ts" context.json nz-context.json
```

For the local context performance test use the first 100 panel records, without shuffling, for single requests and the full Timaru panel for batches. Set BATCH to 1 or 25, pass workerd and the delay in milliseconds as the last two arguments to run.mjs and use a separate output file for every run. Repeat batches with HEAP=1 for post-response V8 samples. Verify that all ordered candidate lists match the Node run. Timing results on this deliberately difficult input distribution should be reported separately from the national control.

An additional diagnostic was specified after the original check showed no activation of the new paths. In the check directory run `python "$NZ/bench/omissions.py"`. This takes only inputs ending in one of the 13 supported English road types before the comma and removes that single word. Repeat the panel commands with omissions.json and fresh output paths. This is an edited subset and does not replace the check. Do not tune the Worker on these results.
