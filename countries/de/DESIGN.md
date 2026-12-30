# Retrieval

A German street line ends with a number and optional suffix. Take the postal place from the trailing line or the part after that number. Fold case, replace umlauts by ae/oe/ue and ß by ss, discard separators, expand terminal str. Preserve numbers and qualifiers. Require a municipality for cadastral retrieval. Do not overwrite mismatched PLZ or guess a range. Return A as building evidence and B as parcel evidence. Ties are visible before truncation. Only explicit area fallback permits downgrading an unmatched street.

Use SDB exact strings for municipality + street + number, postal locality, code, locality prefix and hundredth-degree cells. Postal and cadastral rows are keyed independently. Reverse checks adjacent cells and measures point distance, without polygon containment. No range or building inference across missing states. Bound batch concurrency to four. At two projections of roughly 100 bytes each, expect about 700 MB before compression and directory overhead. A cold request needs manifest, directory and data. A 64 KiB read target does not cap cumulative response size. Measure process memory and latency separately from isolate limits.

## Snapshot and ambiguity

The index records a distinct postal spelling when supplied alongside a municipality. If both forms fold identically there is only one entry. Cadastral IDs break ties within quality classes. A repeated number in separate districts can remain ambiguous. The postal result has no verified municipality. Expand Sankt to St only after exact postal matching fails and a postal code constrains the candidates. SDB reads all equal keys. Limit affects returned rows only. A request-local promise map shares identical postal lookups in batches.

An exact house key includes the full suffix. The remaining number comparison rejects accidental collisions. Absence of a state from the house index cannot be inferred reliably from a name alone. A supplied postal code must match the point or support its state when the point has no code. The two area keys are independent of the numbered streets. Prefix keys stop at eight characters and the remaining input filters those candidates. For reverse lookups each 0.01° cell spans more than 600 m in both dimensions in Germany. Search the surrounding nine cells and reject distant points. Retained coordinates are rounded to six decimals in the house index.

## Expanded state sources

In the current full panel, state releases replace the two municipal trials. A and B keep their building and parcel distinctions. G is a representative point from a building geometry. P denotes an address point. C does not enter retrieval. For a Mecklenburg-Western Pomerania point without a verified municipality the key uses the cadastral district. D marks that case in storage so that the display name cannot be mistaken for a verified municipality. In Lower Saxony, drop a closed list of terminal administrative titles after a comma for the search key.

For street queries without a postal code, read the postal locality key in parallel. If any listed state differs from the leading house result, return state_ambiguous and ambiguous even for a single candidate. This is a warning. It cannot detect names absent from the postal file and can warn on a correct match. When checking a supplied code against a point without one, require state support from the postal file. A postal code shared by multiple localities cannot confirm the parcel.

For North Rhine-Westphalia, pin the result of ordered extraction. Check the complete ID set across all pages, required address columns, coordinate bounds, source count and archive digest on a fresh projection. The live API has no transactional snapshot guarantee. For Thuringia, spool unresolved links and resolve municipality and road components only after reading the full document. Report unresolved rows and check the retained count. Keep excluded rows out of all index keys.

## District names and input order

Keep the original Hamburg search key. Derive one extra locality spelling from the municipal administrative release using strict point-in-polygon containment in EPSG:25832. Reject multiple polygon hits and keep the city-only key in that case. The alternative replaces the redundant Hamburg postal spelling in a search-only projection. Both keys keep the same ID and coordinates. The city name remains the municipality of the result. Removing an arbitrary suffix from a locality could silently turn an invalid district into a confident match.

For number-first inputs, move a one-to-four-digit number with optional letter to the end of the street line before parsing. Require a comma, an initial letter in the street and no competing terminal number. Retain dotted numeric street names and five-digit postal codes. This rule cannot resolve every street that starts with an undotted number. No rule depends on a particular school or tree.

### Optional Hamburg street estimates

Materialize two kinds of estimates under a separate i: key for the city and its district aliases. Require a single postal code and district, and reject groups spanning over 40 m in either axis. The F records average one to six suffixed points when a bare number has no point. The I records bisect two unique bare numbers four apart, at most 80 m apart, when the intervening same-parity number is missing. These use an approximate local metric. The 8,612 clusters and 5,718 midpoints can include nonexistent numbers, gaps in development and sites across a corner. The index contains no surveyed tree or school observations. Never add synthetic points to the address distribution, reverse index or counts of covered numbers.

Forward lookup first tries the exact number. With fallback=street, an empty key for a bare Hamburg number can trigger one additional lookup. An explicit postal code must agree. Return street precision, the estimate type and underlying IDs so the caller can audit the calculation. The number in the formatted string is the requested number. A cluster can share its supporting IDs with several queries through district aliases.

### Postal evidence for locality variants

Activate only on explicit request with a complete street, number and postal code, after both the literal street and possible number-marker interpretation miss. Never retry an existing house key that conflicts with the postal code. Read the postal key alongside the primary lookup, caching its promise within one request or batch.

Prefer the literal postal locality. Otherwise require exactly one qualifying postal row. A geographic suffix in parentheses or introduced by a conventional preposition may be missing. A hyphen or an explicit district token can introduce a district after the full postal town. Both names must have at least four normalized characters. For spelling, require at least eight characters on each side, the same first three and one insertion, deletion, substitution or adjacent transposition. Reject a spelling correction if the original name already has a postal locality key elsewhere. Normalization folds punctuation, case and umlauts before this comparison.

Look up the full postal spelling and, where applicable, the abbreviated a.d. form of an der or an den. Use the existing house keys and preserve the complete number. Return only one unique eligible row in the postal state, excluding cadastral-district-only answers. Reject a conflicting point-level postcode. The postal source can be older than the cadastral release. The system does not prove district membership, municipality identity across reforms or an individual point's postal code when that field is absent. Keep the postal reference separate from the address point's source.
