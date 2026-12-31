# Wisconsin parcel gap trial

Source: Wisconsin Land Information Program (WLIP). Version 12 Statewide Parcel Database
(2026), Wisconsin Department of Administration and Wisconsin State Cartographer’s Office.
The [publisher schema](https://www.sco.wisc.edu/parcels/data/assets/V12/V12_Wisconsin_Statewide_Parcels_Schema_Documentation.pdf)
identifies the data as public domain with no use restrictions. See the
[county downloads](https://www.sco.wisc.edu/parcels/data-county/) for the original files.

Stage Wisconsin NAD and road inputs as usual. Run from countries/us on Linux with
the project Python dependencies, dbt, the SDB CLI and temporary space in /dev/shm.

```sh
python scripts/wibulk.py && LOCAL_SITES=wi12-55023,wi12-55025,wi12-55079,wi12-55123 HOLDOUT=sites bash scripts/index.sh WI
```

Each county uses one pinned shapefile ZIP. A changed archive needs review.
The importer reads only selected site and coordinate fields from its DBF.
The compressed archive is temporary. Keep each projected Parquet file with
its JSON receipt. R2 storage uses the same conventions as other local sites.

For example, the identifier format is `LOCAL:wi12-<FIPS>:1200:<row>`.
The last component is the one-based record position in the pinned DBF.
The source coordinates represent parcel centers. They cannot establish a building
entrance or unit location. The trial skips sites without a five-digit ZIP and
conflicting parcel locations. After location deduplication, the normalized house,
street and ZIP must have just one candidate across active sites. ZIP variations
can still yield competing candidates.

The trial writes public/withheld/WI. It includes the existing statewide points
and roads and four bulk counties. Keep separate from local alias experiments.
