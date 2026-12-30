# France

Each department contributes postal code and normalized way keys to one national SSTable. Group the number observations in each way record so a request reads one street. Postal boundaries cross departments. A commune-name directory maps exact locality suffixes to postal codes when missing. Include old names, postal delivery names and municipal arrondissements. Use exact number plus suffix, then report a street centroid when the number is absent. Keep ties. No linear interpolation without a surveyed road segment. Averages can leave the street.

The build lowercases, removes accents, expands ligatures and splits punctuation. The reader expands conventional abbreviations. Keep digits in the street and never equate different suffixes. Prioritize locality agreement and number evidence. Treat post boxes as unlocatable. Use the BAN export date and physical row to disambiguate duplicate identifiers. Estimate 26 million points at 60 bytes each plus way headers before compression. Expect a manifest, directory and leaf on cold reads. Limit build memory and cap query fan-out for the 128 MiB isolate.

## National layout and limits

The primary lookup uses `s/<postal code>/<normalized way>` and `c/<locality>` for delivery and historic names. Try at most eight suffixes and 32 locality plans. The auxiliary lookup uses `p/<postal code>` for way labels, municipal names, AFNOR labels and mean positions. Only after an empty postal search, remove French articles and allow one edit for names of seven or more characters with identical digits. Keep at most five distinct candidate keys and require locality agreement when supplied. This path reports relaxed=true. The primary search can still return a different commune for a shared postal code. Exact number evidence and locality agreement determine the order. A B or T suffix can suggest bis or ter, with literal agreement first.

Reverse uses nine 0.005-degree grid cells around the query in the auxiliary SSTable, sorts by the shared approximate distance, then resolves the selected source rows in the primary SSTable. A 250 m cap avoids returning remote points. This is a nearby address service. Street coordinates are arithmetic means of BAN observations, including repeated identifiers. Way prefixes use normalized official and AFNOR labels within a postal code. No floor-level or intersection coordinates.

Both SSTables use the same generated schema and separate reader caches. The batch handler bounds concurrency at four. Limits of 524,288 bytes per SDB search and 2 GB or 6 GB of DuckDB build memory are configured. The local service reads the immutable version in each manifest. Both must be replaced together. No dynamic database service or external geocoder is involved.

For unresolved numbers of at least 5000, a street with 3–64 observations
can use a nearby cluster. Score each point by the sum of Cauchy weights
with a 100 m scale and take one weighted mean around the highest-scoring
point. Keep this estimate only if it moves the previous center less than
150 m, covers more observations within 100 m and covers at least as many
within 250 m. The cap bounds pairwise work. This changes only a street
coordinate. A concentration of entrances provides no house-level match.
