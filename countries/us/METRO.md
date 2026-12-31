# Twin Cities parcel experiment

This opt-in Minnesota build uses the [Metropolitan Council parcel geodatabase](https://gisdata.metc.state.mn.us/gisdata/Parcels/regional_parcels.zip).
The [publisher metadata](https://www.arcgis.com/sharing/rest/content/items/136b28bd0d874076b702ca55b9aafffc/info/metadata/metadata.xml?format=default&output=html)
identifies the data as public domain. The geodatabase hash in `scripts/metro.py` pins
the exact file retrieved on 2026-12-31. The live feature service can have different counts.

After staging the usual Minnesota address points and roads, run from this directory
with GDAL 3.10 (OpenFileGDB, SQLite and GEOS), DuckDB, dbt and the local SDB CLI available.

```sh
python scripts/metro.py && MN_PARCELS=1 HOLDOUT=parcel bash scripts/index.sh MN
```

Allow at least 9 GiB free on /dev/shm for the download and projection.
A changed archive requires a new source review. Retain the projection receipt
alongside the Parquet file. The trial writes to `public/withheld/MN`.
No changes to the deployed index or request handler are required.

Only site fields are projected from the seven polygon layers. The representative
point is the centroid in EPSG:26915 when inside a valid single-part polygon,
otherwise a point on its surface. Units collapse to the base address.
After exact location deduplication, a parcel must be alone on its normalized
house number, street and ZIP key across active sites. Alternative spellings,
other ZIPs and missing ZIPs can still produce competing candidates.
A parcel identifies land and may be far from a building or its entrance.

Use the archive hash prefix, county FIPS and OBJECTID in
`METRO:<hash>:<county>:<row>` to trace a result to a Parcels layer.
Include the publisher metadata and the notice below when sharing extracted GIS data.

## Publisher notice

> NOTICE: The Geographic Information System (GIS) Data to which this notice is attached are made available pursuant to the Minnesota Government Data Practices Act (Minnesota Statutes Chapter 13). THE GIS DATA ARE PROVIDED TO YOU AS IS AND WITHOUT ANY WARRANTY AS TO THEIR PERFORMANCE, MERCHANTABILITY, OR FITNESS FOR ANY PARTICULAR PURPOSE.
>
> The GIS Data were developed by the counties of Anoka, Carver, Dakota, Hennepin, Ramsey, Scott and Washington and the Metropolitan Council for their own internal business purposes. These organizations do not represent or warrant that the GIS Data or the data documentation are error-free, complete, current, or accurate. You are responsible for any consequences resulting from your use of the GIS Data or your reliance on the GIS Data.
>
> You should consult the data documentation for this particular GIS Data to determine the limitations of the GIS Data and the precision with which the GIS Data may depict distance, direction, location, or other geographic features. If you transmit or provide the GIS Data (or any portion of it) to another user, it is recommended that the GIS Data include a copy of this disclaimer and this metadata.
