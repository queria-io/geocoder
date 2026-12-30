# Evaluation protocol

The indexed-address diagnostic cannot establish positional accuracy. Do not pool it with externally sourced panels. No independently surveyed national residential score is available.

Run python bench/sample.py after the address projection. Municipality groups use SHA-256 of fi-42: followed by the source municipality code. Reserve groups beginning with hex zero. Sort addresses by SHA-256 of fi-42: plus the address key and retain at most 20 per group. Require a street, a number and a five-digit postal code other than all zeros. This is an equal-area diagnostic by source code, including historical codes. It is not population weighted.

Run node_modules/.bin/tsx bench/run.ts dev MODE with plain, unit, bare, locality or sv. Unit inserts a staircase and apartment. Bare drops both locality and postal code. Locality drops only the postal code. The language variant uses the Swedish name where present and otherwise the original. Omit removes all retrieved points of the target municipality before matching for that request. This simulates loss of address points and does not model road coverage. Replace dev by check only after freezing. JSON diagnostics in .cache contain row-level observations. Never publish them.

Use the shared Worker distance in rounded metres. Report coverage, first building answer, municipality code equality, distance thresholds and answers beyond 1 km. For thresholds divide by all inputs and separately by coordinate answers. For distance quantiles take the nearest rank among answers only. Top 1/3/5 means recovery of the original address key on the indexed panel only. Geographic proximity and recovery of a particular building are different metrics. Street answers are never counted as building or house-number matches.
