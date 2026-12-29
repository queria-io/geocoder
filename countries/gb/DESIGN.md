# UK postcode baseline

Use unit postcodes as the first measurable level. Preserve raw units and quality indicators outside the index. Use quality 1 through 3 for Open Postcode Geo. The alternate Code-Point input uses PQI 10 and 20. Never infer a dwelling from a unit. Unmatched premise text has no influence on the point. Even contradictory locality text can produce the unit's point. Postal evidence alone cannot establish a street, a council for a premise or a door. No verified ranges are available for interpolation.

Normalize Unicode width, case and postcode whitespace. Require a single terminal unit with optional country suffix. Reject common non-physical routing forms. A missing code yields no result. Do not silently substitute a nearby spelling. Consult [research](RESEARCH.md) for address types outside this baseline.

Use one SDB exact index. P keys retrieve units. A keys store up to 20 lexical completions per prefix of at least two characters. G keys group units by floor of degrees times 100 on each axis. Read the surrounding nine cells together and return at most five representative points within 500 m, ordered by rounded distance then postcode. At 62 degrees a longitude cell spans about 522 m. This search never determines polygon containment. Check maximum group sizes before release.

For N eligible units the index input has at most 8N records before compression (two spatial and postal entries plus up to six prefixes). A request submits one logical multi-key lookup per input. Physical ranges, manifest reads, serial depth, transfer size, CPU and peak memory require measurement. Limit batch concurrency to four and scope clients to a request. The SDB build budget is 1.8 GB. This is independent of the Worker memory budget.

## Snapshot-specific checks

Accept a constituent country after a postcode only if the directory agrees, including Cymru and Alba. The alternate Code-Point adapter lacks the same country labels and abstains on these suffixes. Country names before the unit are ordinary address text. The country in the Open Postcode Geo projection is used internally for grouping. It is never returned as a district code.

Keep one SDB metadata map per isolate and one client per request. Only completed metadata reads cross request boundaries. The batch shares an in-flight lookup per unit within that request. The client and the source metadata must be released together with an immutable index. Reverse ranks lightweight point references before formatting up to five responses. The 25-row cap limits simultaneous decoding and response growth. No reverse point establishes a postal boundary.
