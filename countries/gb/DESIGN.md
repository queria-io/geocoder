# UK postcode baseline

Use unit postcodes as the first measurable level. Preserve raw units and quality indicators outside the index. Select PQI 10 and 20 only as an initial conservative filter. Confirm the release codebook before use. Never infer a dwelling from a unit. Unmatched premise text has no influence on the point. Even contradictory locality text can produce the unit's point. Postal evidence alone cannot establish a street, a council for a premise or a door. No verified ranges are available for interpolation.

Normalize Unicode width, case and postcode whitespace. Require a single terminal unit with optional country suffix. Reject common non-physical routing forms. A missing code yields no result. Do not silently substitute a nearby spelling. Consult [research](RESEARCH.md) for address types outside this baseline.

Use one SDB exact index. P keys retrieve units. A keys store up to 20 lexical completions per prefix of at least two characters. G keys group units by floor of degrees times 100 on each axis. Read the surrounding nine cells together and return at most five representative points within 500 m, ordered by rounded distance then postcode. At 62 degrees a longitude cell spans about 522 m. This search never determines polygon containment. Check maximum group sizes before release.

For N eligible units the index input has at most 8N records before compression (two spatial and postal entries plus up to six prefixes). A request submits one logical multi-key lookup per input. Physical ranges, manifest reads, serial depth, transfer size, CPU and peak memory require measurement. Limit batch concurrency to four and scope clients to a request. The SDB build budget is 1.8 GB. This is independent of the Worker memory budget.
