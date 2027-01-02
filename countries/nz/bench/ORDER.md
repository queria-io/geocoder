# Town order and external property checks

Use the [private environment](README.md), an absolute NZ country directory, and separate local input and comparator directories. Keep all row-level files out of Git. Use the same nationwide indexes for both bundles. The baseline is a13632b. Freeze 042958d before opening the external property sample.

## Register and development tests

Run `python "$NZ/bench/order.py" "$NZ_ADDRESSES"`. Select up to 100 current points per authority with a town distinct from the locality, ordered by MD5 of address ID followed by nz-m. Test ordered, swapped and negative. The negative appends a deliberately invalid word to the locality. For each form use the [paired protocol](COLLISIONS.md), including highways.py for ID recall. Use base- and latest- as output prefixes. From the country folder, run `python bench/order_perf.py "$PRIVATE" "$BASE_BUNDLE"` for the swapped variant. It checks prediction equality between Node and workerd and reports process measurements, with optional simulated delay applied to every read.

Use the four development councils in the same protocol. For the new responses run:

```sh
python "$NZ/bench/changed_plots.py" sample-place.json base-sample-place.json latest-sample-place.json "Kaikoura District" "$KAIKOURA_PLOTS"
```

Plot containment and distances to plot geometry are separate from the distance to the plot centroid. Contains data sourced from Canterbury Maps and partners licensed for reuse under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## External proxy

[Queenstown Lakes District Council Building Consents](https://www.arcgis.com/home/item.html?id=63e6088babc544e3bebbbe2c93ad4847), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Use layer 0, lastEditDate 1798661109317. Select non-null PHYSADDRESS and PROPERTY_NO. Request these fields and OBJECTID, including EPSG:2193 point geometry in ascending OBJECTID pages of 5000. Respect service limits, space requests at least a second apart and stop on denial. Check the revision on both ends and verify the total count. A later live revision cannot reproduce the exact historical result.

Write each features array as Python json.dumps(features, sort_keys=True) in private/REVISION/OOOOOO.json using six-digit offsets. qldc-manifest.json needs revision (string), count and files (filename to SHA256). Run `python "$NZ/bench/qldc.py"`. This collapses identical versions within a property, drops conflicting versions and shared coordinates or normalized addresses, keeps numbered text with letters, converts to WGS84 and restricts the comparison window. It preserves the physical address without adding a district. Use the complete sample and the first 500 by SHA256 of nz-m: followed by property number. No development split from this source.

Run qldc.sh with absolute paths to the Photon NZ dump and Photon jar from a clean comparator directory. Run the local comparison as in [the Canterbury protocol](CANTERBURY.md) on panel-qldc.json only. After scoring, run qldc_audit.py with the national address parquet, sample, predictions and optionally the comparator predictions. This measures the presence of same-number points and normalized road prefixes near missed property centres. It cannot establish that a nearby address belongs to the property. Never feed these observations back into matching.
