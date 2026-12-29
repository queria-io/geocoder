# Candidate retrieval and precision

Reviewed December 29, 2026. These are design references. No third-party index, model weights, source code or geocoded results enter the search data.

|Reference|Observation|Consequence|
|---|---|---|
|[PostGIS TIGER geocode_address](https://github.com/postgis/postgis/blob/5852d36c880b2eb645478bf412eb0fa4f48f1b9a/extras/tiger_geocoder/geocode/geocode_address.sql) and [attribute rating](https://github.com/postgis/postgis/blob/5852d36c880b2eb645478bf412eb0fa4f48f1b9a/extras/tiger_geocoder/geocode/rate_attributes.sql)|Joins FEATNAMES to ADDR by state and TLID, expands locality search, compares odd/even and gives name, directional and type edits different costs.|An exact concatenated key loses plausible candidates before scoring. Separate the core from modifiers. Numeric closeness of ZIP codes alone cannot establish proximity.|
|[Geocoder::US](https://github.com/geocommons/geocoder/blob/2500432a06d34ea726ec8b86c703430c8224b5d0/lib/geocoder/us/database.rb)|find_candidates starts with ZIP or city, widens street retrieval, and assign_number! distinguishes a contained number from a nearby street corner.|Use observed local names to retrieve alternatives. Require independent number evidence.|
|[usaddress](https://github.com/datamade/usaddress/blob/aa7699b53a0843fc443f9e87285b88cbd9eaf50a/usaddress/__init__.py) and [libpostal](https://github.com/openvenues/libpostal/tree/25099c506612b34b23b1bfe286ca6321fcf06f35)|Sequence labeling separates number prefixes, suffixes and directional roles. Repeated labels can be ambiguous. Libpostal augments training examples by dropping components.|Try more than one interpretation of a modifier. Keep the existing deterministic normalization and test missing components.|
|[Pelias interpolation](https://github.com/pelias/interpolation/blob/ded41cc9d0ddc0fc6e4a6f7b4da9ebedc15a503e/query/search.js) and [fallback confidence](https://github.com/pelias/api/blob/48f7c88f8b3dd0ebf9d5bd8b0243093890779500/middleware/confidenceScoreFallback.js)|Bounds candidates geographically and looks up address neighbors. A fallback loses confidence when the returned layer differs from the requested layer.|Distinguish an explicit locality request from a failed physical address search.|
|[Nominatim token assignment](https://github.com/osm-search/Nominatim/blob/d871eb62321605dfb8db701141f501a7499ed448/src/nominatim_api/search/token_assignment.py)|Alternative token assignments retain their penalties and direction.|Keep literal matching first and rank relaxed alternatives by the evidence they discard.|

## Evidence from published evaluations

- [Positional error in automated geocoding of residential addresses](https://doi.org/10.1186/1476-072X-2-10) examined 3,000 addresses against aerial imagery and found much longer error tails at low density. Track the kilometer tail alongside median error.
- [Accuracy of residential geocoding in the Agricultural Health Study](https://doi.org/10.1186/1476-072X-13-37) reports median errors of 39 m for E911 and 90 m for address matching against rooftops. Prefer a verified point when locality and street evidence are equal. These study medians do not transfer to industrial facilities.
- [Spatial Heterogeneity in Positional Errors](https://doi.org/10.3390/ijerph18041637) compares multiple vintages in Iowa and North Carolina. Common matches and all-input coverage answer different questions. Report both and retain the source revisions.

## Evaluation design

Reserve new samples with bench/reserve.py and bench/sample.py fresh check before tuning. Exclude previous sampled facility IDs and normalized addresses, including pilot and development records. Keep the original split. Evaluate the previous and new code on the same rows. Preserve the previous Census Match proxy for continuity and separately count intersection matches where the response indicates an intersection. Use the independent measured coordinates throughout. Never learn search terms from provider results.
