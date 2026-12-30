# Finnish building address search

Postal district and municipality are different constraints. Preserve five digits as text. Build exact SDB keys from each attested street language and the complete house identifier, removing spaces and punctuation except range hyphens. Search nationally even without a postcode. Use postal code and then locality to disambiguate. Never claim delivery, unit, or entrance precision. Keep duplicates as candidates. No interpolation without verified road ranges.

Use separate key namespaces for reverse cells and street suggestions. Geographic cells are 0.005 degrees north and 0.01 east. The surrounding nine cells contain every point within 300 m in Finland. Check distance using the shared function. A four-character prefix bounds the initial suggestion search. Exact house lookup should need one SDB client initialization plus a directory and data read. Plan for about 1 GB per four million 250-byte rows before compression. Bound range reads at 256 KiB. Verify hot keys, cache and isolate usage before deployment.

## Resolution and evidence

Postal locality is checked against both language columns. Also accept a Statistics Finland municipal name in either language when its code matches the candidate. Reject a conflicting locality. Keep the hyphen and attached letters. Discard a staircase only when a unit follows it. With no locality and no postcode many street numbers remain ambiguous. Keep a failed postal constraint strict by default.

Duplicate buildings retain stable address-key order for ties. For a single municipality and postal area with three or more matching points, order by distance to the arithmetic mean using longitude scaled by the cosine of latitude. The optional building join promotes candidates reporting at least one dwelling within this same group. It does not add or move points. It supplies the building key when this evidence is present.

If a number fails and fallback=street is explicit, use the r namespace with an exact street and a supplied postal code. Within a street, postal and municipality group pick an observed building nearest the group mean. Do not return its house number as matched. Both precision levels say street. The representative can be far from the request on a long street. Leave this off for delivery. No road interpolation is enabled.

The g namespace uses the complete 3 by 3 neighbourhood and then distance checks. The s namespace deduplicates street, postcode and municipality before indexing. All four namespaces share a single SDB exact index. No secondary database runs in the Worker. Request-scoped clients share only SDB's memory map for a given bucket binding. Replace the binding when changing releases.

## Candidate separation

After ranking, scan the filtered rows once and measure each position from the selected first point using the shared rounded distance in metres. This takes linear time and constant extra space. It adds no lookups and works with the existing SDB snapshot. Distances are approximate, especially over long distances. The reported maximum refers to the first point and can differ from the diameter of the set. No probability, source accuracy or bound on the error to an unknown building follows from this value. The caller chooses a tolerance. The Worker leaves the ordering and number of returned results unchanged.

## Optional locality fallback

Only retry the filtered street and number rows when none has the supplied postcode. Reuse the original SDB block. Require a match in the Finnish or Swedish postal locality field and a single destination postcode and municipality across the surviving rows. Suppress the municipal alias path on retry. This allows a reviewer to examine conflicts without changing existing matches. A locality and number can still identify the wrong place if the input is inaccurate.

## Direct address delivery

The WFS and the archived ZIP project to the same columns. The direct path checks the total before and after new downloads, the size of each page and strict address key order across pages. The receipt pins SHA-256 of decompressed CSV bytes. A live WFS provides no transaction across requests. Equal counts cannot rule out concurrent changes. Keep the reviewed bytes to reproduce the exact delivery.

Only EPSG:3067 point geometries are accepted. Project eastings and northings in that order. Round only after projection. Reject missing building links, duplicate address keys and points outside the national bounding box. The partition key is for storage only. Use address_key to trace a result and building_key to join an optional building table.

For direct builds the SDB source plugin prefixes the Parquet version hash with the Ryhti delivery date. The client loads a manifest through SDB and supplies that manifest to createClient. This keeps attribution and lookup on one version without another object read. Old untagged SHA-256 versions identify the September archive in this Worker. Use a separate binding for each staged snapshot.

The optional unit mode requests both a detached uppercase letter and the base identifier in the same SDB many() call when postcode and locality are supplied. Partition results by normalized number before locality filtering. A conflicting locality for an existing letter must not unlock another building. Reject a base-number interpretation spanning multiple municipalities. Keep floor and staircase evidence distinct. The original index and default interpretation stay in use.

### Municipal address points

The optional directory maps `d:<municipality>:<normalized street>:<number>` to the provider, source key, spelling, number, municipality and coordinates. Both Finnish and Swedish names can produce keys. Accept explicit Espoo/Esbo or Vantaa/Vanda only. A postal locality elsewhere cannot select a directory. Require a complete number including any subdivision, preserve multiple points and report the spread before applying the result limit. No postcode is inferred. The two sources cover some sites without a building in the national index.

The second SDB has 160,245 keys and occupies 3,019,375 bytes for the December delivery. It opens lazily on a qualifying miss. A warm directory miss path adds one exact query after the national lookup. Cold requests also load the separate manifest and index. Batch items share this client. The combined mode retries the national unit rule only when the input can change. Default, reverse and autocomplete routes use the national index alone.

### Recovery after directory and unit misses

Some Finnish service listings supply a locality in the form “district (municipality)”. After the other modes miss, use the final municipality as a constraint only when the municipal name index resolves it uniquely. Filter numbered records by that code before ranking and retain the original postcode. Preserve the submitted string in the response. For ordinary locality names reuse the existing postcode-conflict and street-anchor rules. One request-local numbered lookup can serve the different comparisons. No new index or municipal alias list is required.

### Unnumbered names

Use all numbered and unnumbered records in a postal area when checking uniqueness, including Finnish and Swedish spellings. A key of the form `n:<normalized name>:<postcode>` qualifies only when exactly one label remains, all number and subdivision fields are null and a building and municipality are present. Exclude digit-bearing names and common postal box tokens. This conservative rule discards repeated aliases even when they refer to the same building. The client checks the spelling again, allowing whitespace, case, dash variants and a trailing delimiter, and requires the postal locality or a uniquely resolved municipality. Never synthesize a number. The named-site index is joined to the optional city SDB by union of disjoint key spaces. Its records stay separate from the city publication tables.

Numbered inputs take a different path. Recognized suffixes can be removed only if the remaining numbered address passes strict lookup with the original postcode and locality. Retain complete number ranges. A repeated postal label must agree with the supplied locality. The returned building need not be the requested wing or door. The retry never changes an earlier hit.

### Endpoint and district checks

An ascending numeric pair can have distinct numbered records even if the full expression has no match. Before returning an existing street fallback, look up both written numbers in one SDB request. Require exactly one candidate per endpoint in the supplied postcode and postal locality, the same municipality and at most 100 m between points. The distance cap keeps both candidates within the same 100 m neighborhood used for evaluation. List them in input order and preserve street match level. Do not generate interior numbers, infer parity or use this rule for descending identifiers.

Paavo keys use `p:<postcode>`. Only compare against complete names or components separated by a spaced hyphen. Retain internal hyphens. The district check and explicitly marked visiting address retry run after earlier numbered and named lookups fail. The numbered lookup still requires the supplied postal code and locality. Never use a statistical area's municipality assignment as proof of a building's municipality.
