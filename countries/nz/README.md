# New Zealand

Experimental national physical-address lookup. Scope and caveats are in [research](RESEARCH.md). Data and deployment credentials are excluded.

The input contract is LINZ NZ Addresses, current and proposed rows retained in Parquet. Required fields are address_id, full_address_number, full_road_name, territorial_authority, suburb_locality, town_city, address_lifecycle, latitude, longitude and source_revision. Coordinates are WGS84 degrees. Preserve OBJECTID and source_sha256 in the input for audit. Never supply a benchmark file as input.

Crown copyright (c) - Land Information New Zealand. [NZ Addresses](https://www.arcgis.com/home/item.html?id=3632c8130f034ff8bbfb122a50533550), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Fields selected, coordinates transformed, search keys normalized. No endorsement implied.
