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

## ZIP city hints

Set `SITE_ALIASES=city` on the index command to add a postal lookup name to
local parcels. This option uses the [2023 ZIP Code Business Patterns totals](https://www2.census.gov/programs-surveys/cbp/datasets/2023/zbp23totals.zip)
from the U.S. Census Bureau. Retain the pinned archive in the input cache.

A parcel with an existing ZIP and no postal name receives a hint only if
the state and ZIP identify a single distinct ZBP city different from its
municipality. The original municipality is retained. The provider records
the source of each added name. A ZBP label is a statistical city name,
not proof of mail delivery or an official municipal boundary.

This build keeps directional house numbers intact and adds no request-time
lookups. To reproduce the comparison, build separately with and without
`SITE_ALIASES=city` and preserve each withheld directory before rebuilding.

For the optional road comparison, use the existing ZBP catalog alongside
the Wisconsin index. With the national area inputs staged, run
`bash scripts/zbp.sh` to generate `public/withheld/zbp/US`, then pass
`CATALOG=public/withheld/zbp RURAL_REGION=WI RURAL_ROOT=public/withheld`
to the local benchmark. This catalog also affects other states and should
be evaluated separately before deployment.

## Experimental parcel representatives

For a separate city-hint trial, set `WI_ANCHOR=55079` together with
`SITE_ALIASES=city` on the Wisconsin index command above. The selected
county must be among the staged WLIP V12 sources. Use the original NAD
r24 input. The build reopens the pinned county archive to read the
polygons corresponding to the DBF row numbers. Allow space for this
temporary download on /dev/shm.

When exactly one distinct active county NAD location lies strictly inside
a valid single-part parcel, use it as the parcel representative. Keep the
original representative otherwise. The temporary spatial tree is discarded
during the build. The Worker uses the same static SDB lookup as before.

The source identifier appends `|NAD24:<id>` to the WLIP identifier. When
several NAD rows have identical coordinates, the lexicographically first
ID represents that location. The result still reports parcel precision.
Containment does not prove an address match, roof location or entrance.
Assess new counties independently, particularly parcels containing
several buildings or units.
