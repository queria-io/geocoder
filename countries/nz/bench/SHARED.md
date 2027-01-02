# Additional name and boundary audit

Use the [private environment](README.md). Inputs are LINZ NZ Addresses and NZ Suburbs and Localities, including the matching boundary manifest. Use the previous bundle and paired index root from 08ab568 and the revised bundle and root from 357d551. Preserve each index separately. Do not change the input data between runs.

From a clean private directory with NZ set to the absolute country directory:

```sh
python "$NZ/bench/shared_names.py" "$NZ_ADDRESSES" "$NZ_LOCALITIES"
python "$NZ/bench/unrelated.py" "$NZ_ADDRESSES" "$NZ_LOCALITIES" dev-label.json
# After freezing the revision
python "$NZ/bench/shared_names.py" "$NZ_ADDRESSES" "$NZ_LOCALITIES" --check
python "$NZ/bench/unrelated.py" "$NZ_ADDRESSES" "$NZ_LOCALITIES" check-label.json
```

Authorities whose MD5 of the exact authority plus nz-n starts with 0 through 3 form the check group. For each exact suburb within an authority take up to three current sites by MD5 of address ID plus nz-n. Select one additional label per ID, preferring boundary then shared names. Score label, canonical, wrong (invented suffix), and label-unrelated (different actual place in that authority) using [the paired procedure](COLLISIONS.md), including highways.py for exact IDs. Use base- and latest- output prefixes. A wrong-place input may identify another real address. Count responses separately from valid-label recall. The split applies to these new probes only. Other tests use the same register.

For duplicate names the text-only generator may assign a label from another polygon. Retain the original denominator. Run the following diagnostic on both splits after scoring:

```sh
python "$NZ/bench/name_audit.py" "$NZ_ADDRESSES" "$NZ_LOCALITIES" "$NZ_LOCALITY_SHAPES" dev-label.json base-dev-label.json latest-dev-label.json
```

From the country directory run `python bench/order_perf.py "$PRIVATE" "$BASE_BUNDLE" dev-label "$BASE_ROOT"` with absolute paths. It compares workerd and Node and reports Linux process metrics.

For a separate external regression, concatenate sample-place.json from the four [development councils](COLLISIONS.md) in Kaikoura, Mackenzie, Timaru and Waimate order. Generate the balanced panel with four_councils.py. Take 125 rows per council in its existing deterministic order. Run the [regional comparator](CANTERBURY.md) using the default J extract, panel-four.json, photon.py and paired.ts. Contains data sourced from Canterbury Maps and partners licensed for reuse under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Do not treat the panel as an independent national sample.
