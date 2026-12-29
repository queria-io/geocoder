# Australian numbered addresses

The national pipeline uses the November 2026 Minus34 principal table. Retain OT as supplied alongside the six states, ACT and NT. State, locality, thoroughfare, civic number or range, then subunit form the search hierarchy. A postcode is a four-character constraint. Neither postcodes nor localities identify councils. Inputs with an explicit conflicting state or postcode get no match. A missing postcode keeps all otherwise matching candidates.

## Retrieval

DuckDB selects geocoded rows with a usable number, street, locality and nonnegative confidence. Separate levels, lots without numbers and unsupported unit strings are excluded. Build labels in number-first form and use the same street type dictionary as the Worker. Fold case, punctuation and spaces next to slashes and hyphens. Keep the first street word. A type word later in a locality may still collide. The Worker also accepts labelled units. A supplied type must agree when the record has a known unit type. Keep slash notation neutral. No address-specific exceptions, corrections for conflicting localities or inferred number ranges.

SDB exact lookup P stores the first twelve normalized characters (or the whole key if shorter). Both forward and autocomplete read this bucket. Forward checks the complete key, autocomplete requires at least twelve characters and verifies the requested prefix. Rank principal records first and break ties by stable ID. Report ambiguity before limiting. No inferred confidence from sorting. A compact row has PID, state, postcode, coordinates, source geocode description, display address and optional unit type. The manifest digest identifies the set of input files. The separate original GDA2020 staging path uses object rows and a different build flag.

G stores thousandth-degree cells. Search the surrounding nine cells together, reject coarse locations and gap geocodes, then rank eligible points within 50 m using local equirectangular distance. This is proximity only. A matched apartment may have a parcel centroid. GG identifies interpolation performed by the source. Preserve unknown descriptions and avoid inferring precision from the text.

## Runtime

Use one isolated Worker and the existing request, error, authorization and batch helpers. SDB caches decoded metadata by revision. A cold lookup normally reads the manifest, block directory and one compressed block in sequence. A warm lookup usually needs one range. Dense keys may cross blocks. A batch limits outstanding lookups to four. No stored queries, server database or external geocoding calls. Bind the matching distribution and Worker together. Measure the 128 MiB isolate budget separately from process RSS.

When initial parsing fails, a leading alphabetic building label may precede a numbered street address. Require both state and postcode, reject delivery and subunit markers and only accept a complete match. Return the skipped text as unmatched_prefix. It supplies no location evidence.
