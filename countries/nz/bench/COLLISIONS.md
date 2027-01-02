# Same-name road audit

Use the [private environment](README.md) and [Canterbury snapshot protocol](CANTERBURY.md). Set NZ to the absolute country directory. Keep private inputs, outputs and regional comparator data outside Git.

## Register test

Run `python "$NZ/bench/collisions.py" "$NZ_ADDRESSES"` with the national snapshot. It counts current points by exact authority, road and full number. Groups with two or more points are eligible. Select up to 40 groups per authority by MD5 of the JSON array containing number, road, authority and nz-l1. Use all group members with equal weight. Compare plain and named, which adds the registered locality where available. For an input with n distinct IDs the best possible deterministic top-k method can recover at most min(n, k) IDs across n copies of the input. This bound concerns exact IDs in this particular design. Nearby points can share a distance hit.

## Council test

Contains data sourced from Canterbury Maps and partners licensed for reuse under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Use the Rating Units layer and EPSG:2193 pages in the same format as the previous round. Keep each council in a clean working directory. Use Timaru, Kaikoura, Mackenzie and Waimate for development. Use Christchurch only after freezing. The Christchurch filter is Christchurch City Council. Council labels can have common origins with the register. Do not treat these tests as independent national accuracy.

```sh
python "$NZ/bench/council.py" Christchurch plots
python "$NZ/bench/council_panel.py"
```

Keep residential and lifestyle labels with a leading number, a letter and one valid ring containing its centroid. Rank by SHA-256 of nz-council-l, a colon and the decimal OBJECTID. The raw-area control takes the first 5,000 with unique normalized street labels. For paired tests require a nonempty LocalityName and a unique normalized street and locality pair across the council. The sample takes up to 5,000. The repeated subset includes all eligible pairs with street labels seen more than once in the original roll, even if other occurrences were excluded. The subsets may overlap. Repetition in the roll does not guarantee multiple candidates in the register.

Append the authority to StreetAddress for the area form. Insert LocalityName verbatim between these fields for the place form. No postcode is added. Do not infer the value from the expected coordinates. Keep development cohorts in separate directories and concatenate by filename in council order Kaikoura, Mackenzie, Timaru, Waimate.

## Running and comparing

```sh
sample=sample-place
root=$PWD
(cd "$NZ" && node bench/run.mjs "$root/$sample.json" "$root/nz-$sample.json")
"$NZ/node_modules/.bin/tsx" "$NZ/bench/score.ts" "$sample.json" "nz-$sample.json"
# For plain and named only
# python "$NZ/bench/highways.py" "$sample.json" "nz-$sample.json"
```

Repeat for each form and for the previous build with its own INDEX_ROOT and BUNDLE. Compare with aggregate.py using the reference, previous and revised files in order. For Photon use the K regional import and the same local service, with each panel in a separate comparator output path. Each panel is the first 500 or fewer rows of its parent. Score both systems on the panel. The Photon adapter accepts explicit District or City suffixes from district, county or city fields. A bare city label does not establish the territorial authority. Unknown labels should be reported separately.

For the ranking diagnostic combine development records from South Taranaki, Waimakariri, round J development and round K development in that order. Run the previous Worker and then `python "$NZ/bench/priors.py" development.json base-development.json "$NZ_ADDRESSES" "$NZ_LOCALITIES"`. The diagnostic reranks existing candidates only. Missing counts receive zero. The original order breaks ties.

To pair the two forms run `python "$NZ/bench/compare_fields.py" sample-area.json sample-place.json nz-sample-area.json nz-sample-place.json` and repeat with repeated instead of sample. Counts include abstentions in the denominator. Pairing checks IDs, districts and reference coordinates.
