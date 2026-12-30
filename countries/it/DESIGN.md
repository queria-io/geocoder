# Address resolution in Italy

Country IT → region → province/metropolitan unit → comune → optional località → circulation area → civic and qualifier. The lookup unit is an external access. See RESEARCH.md for exceptions. Use national ISTAT units for scope, municipal records for finer evidence, and no residential inference from facility lists. Keep source IDs in every result. Preserve historical codes in the source tables.

One SDB SSTable exact index over tagged keys. A city-name suffix (also each official slash-separated form) selects a municipality. Province constraints disambiguate. Exact normalized address outranks street, then locality, then municipality. Separate missing coordinates from match resolution. Use a real access closest to the street's coordinate mean as a street proxy. No extrapolation or interpolation without validated ranges. A guessed civic must never be reported as observed. CAP is optional. Keep five digits as text. No PO box geocoding.

Strip combining marks, lowercase, tokenize punctuation and retain words and numbers. Strip a trailing country and marked unit. Expand abbreviated road types only at road boundaries. Preserve distinct suffixes. Never choose a regional special case by address. Request up to five alternatives for ties.

Build from shared Parquet. Batch candidate keys using many(). Limit geographic and prefix buckets before serving. Target about 1 million entries at 200 bytes before compression and a manifest plus two block lookups for a typical forward call. Aim for under 10 ms of computation and under 128 MiB including the isolate. Measure uncached and cached behavior separately. The national directory does not imply national street coverage.
