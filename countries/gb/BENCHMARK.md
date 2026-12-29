# UK benchmark protocol

No independent sample has been accepted. No national score or comparison is available.

Keep all data under .cache. Audit source rights, survey method, coordinate precision, observation date and upstream lineage against the index first. Reject geocoded, ambiguous and shared-source references. Use stable string IDs, globally consistent building, parcel and canonicalAddress keys, and set independenceReviewed only after manual review. Run python bench/split.py .cache/input.jsonl .cache/split once. Keep confirmation data sealed until code, source hashes and indexes are frozen. Connected components are assigned by SHA-256 modulo five with seed gb-v1.

Run node --import tsx bench/report.mjs .cache/split/dev.jsonl .cache/predictions.jsonl for each engine and panel. Reference rows require id, latitude, longitude, region, type, source, settlement and postcodePresent. Predictions require id and ordered results, including [] for abstentions. Each result requires latitude and longitude, with method point or range only for proven address points or interpolation, and numberMatched only for confirmed numbers. Assign lad to both sides with one boundary vintage and omit ambiguous reference councils. Never use the input postcode district to grade the returned point.

Use separate independent, index perturbation, geographic holdout and practical panels. Repeat with and without postcodes. Stratify residential type and settlement. Report population-proportional, region-balanced and pattern-balanced samples separately. Retain all misses in coverage, number, method and top-k denominators. Top-k is proximity within 100 metres, not identity. Use lower median and nearest ranks for answered distances. Report both denominators for distance thresholds. Missing council predictions count against accuracy but are not a wrong code. Reject empty panels and incomplete prediction files.

For paired local comparisons record binary revision, import vintage, country filter, resources and command. Run identical rows in the same order. Keep source-restricted comparator outputs separate. No external queries.

## Snapshot integrity

Run the panel commands in README after a full build. Every indexed unit is tested for text extraction. The country probe appends Scotland even outside Scotland to isolate syntax. A matched token does not imply a valid address. Separately retrieve 1,000 units per country ordered by a seeded SHA-256 hash and compare the record, country and coordinates with the input to SDB. Both checks use index data. Neither measures positional accuracy.
