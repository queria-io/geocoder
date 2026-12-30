# Forward and spatial lookup

The Worker uses a provincial partition (two-letter code), a locality, a named street and a civic number. A unit can prefix the number. An exact civic site does not establish the unit. Preserve alphanumeric suffixes. Treat an optional postal code as secondary evidence and never synthesize one. Postal towns and CSDs can differ. Use both when present. Keep ambiguous matches in the response up to the requested limit.

Fold case and Latin diacritics, normalize punctuation, expand directional and street-type variants through a shared vocabulary. Keep the relative token order for French and English. No inference from a PO box, landmark or intersection alone. The source spelling travels with each candidate.

SDB exact lookups group point rows by street, locality and numeric band. Road keys group by street and locality. Prefer matching points over parity-compatible bracketing ranges. Estimate a position along a sampled polyline using first and last numbers oriented with the geometry. Never extrapolate. An interpolated number does not prove a property exists. Return evidence identifying the regional source row. Use a separate spatial key for near-point searches and a short prefix key for street suggestions. No database or remote geocoding service is needed at request time.

Budget before measurement for ten million sites and 2.5 million segments is several GB including spatial duplicates. Target one manifest, directory and block per lookup with concurrent independent keys. Limit candidate lists, input lengths and batch concurrency. Profile request CPU and isolate memory separately from build consumption.
