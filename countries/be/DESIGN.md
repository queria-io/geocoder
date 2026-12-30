# Belgian address lookup

The three regions share BeSt, including stable region-qualified record references and national coordinates. Separate current civic sites (street ID, municipality, postcode and full number) from boxes. Choose the base record before a unit, then the lexical ID. Do not infer unit precision. Sites without a usable position never supply coordinates. A representative point may be a building point and need not locate an entrance.

Use an SDB exact catalog of folded street names and a second SDB lookup for the selected street groups. Keep all official languages on a group. Drop accents, punctuation and spacing, expand sharp s, preserve numbers and directions. Postcodes constrain candidates. Compare locality against both administrative and postal names. Prefer full numbers. Unmatched numbers retain street-level certainty. See missing civic positions below. Retain ties.

Plan for one manifest, directory and data blocks for two dependent lookups. Budget a few hundred MB on disk for millions of grouped points. Inspect long streets and duplicate names. Bound candidate expansion and batch concurrency. Target under 128 MB per isolate. Local process memory is not isolate heap.

## National layout

The n keys hold street aliases. Each p key resolves a street, municipality and postcode to current civic points. A missing number returns the middle element in lexical house order, not a geometric center. Catalog fanout is capped at 20 groups before checking house numbers. High-frequency street names without context can lose valid candidates. A wrong explicit locality or postcode can suppress the entire answer. Numeric street names and four-digit civic numbers may be ambiguous.

The g keys group points into 0.005 degree cells. A 3 by 3 neighborhood covers the 300 m reverse search radius throughout Belgium. Rank with a local equirectangular approximation. Resolve the resulting street IDs through s keys. Reverse is proximity only and does not test containment. The a keys store normalized names by four-character prefix. Return up to the requested number of distinct streets, with no fabricated number or point. No other search structure is used.

One manifest and SDB directory are needed on a cold lookup. Warm forward requires two sequential key reads in the measured case. The build with postal pairs and empty-group hints occupies 127,644,719 bytes locally. Four concurrent forward operations per batch window bound request fanout. High-ambiguity batches still need production load tests.

A street group may contain different postal locality labels. Preserve all alias records for filtering, then deduplicate qualified groups by ID. Use a total order on metadata and a sorted single-threaded final Parquet write so parallel execution does not change tied rows. Keep the civic number strings unchanged for lookup. Strip an explicit unit marker only as a suffix, prefer the last standalone four-digit postcode, and use commas to distinguish reversed civic numbers from numeric street names.

## Missing civic positions

When only one street group remains with a postcode or locality and an integer house number has no exact match, look for n−2 and n+2. This keeps parity and avoids assuming a continuous sequence across a large gap. If both have distinct positions no more than 200 m apart, return their midpoint. The limit keeps each anchor within approximately 100 m of the estimate. It does not bound the error to the requested location. Curved streets, renumbering and rural properties can violate this model.

If no municipal road estimate applies, prefer the lower adjacent same-parity point, then the upper, as a street representative. If neither exists, choose the numerically closest plain civic number in that group, preferring the lower number on ties. This avoids selecting a distant middle record on long streets with gaps. Opposite sides, nonsequential numbering and disconnected segments can still produce large errors. Retain the middle record in index order for ineligible inputs or when no plain number exists. This adds at most one linear scan to the adjacent-number search and uses the same SDB block. The neighbor rule itself needs no road geometry or extrapolation. Never infer a number or box from this estimate.

## Spaced civic suffixes

With a postcode, retain text between the number and the postcode for the full
civic lookup after stripping explicit unit markers. Discarding a detached
letter can falsely identify the unsuffixed property. Without a postcode the
trailing words may identify the locality, so retain the locality interpretation.

## Street identity when points are missing

Preserve official names for unlocated groups in the SDB street catalog.
Their point lookup remains empty. When several localized candidates fold to
the same key, prefer literal spellings within each municipality and postcode.
Never substitute an address point from a different postal zone. Autocomplete may suggest
a registered street with no forward position.

Allow dots in civic tokens. If a street ending in a number has no candidate
and the input includes a postcode, retry the preceding street with the numeric
tail included in the civic string. Retain the full string for exact matching.
This adds at most one dependent name lookup. A valid numeric street wins.

## Supplemental coordinates

Optionally link the municipal CSV by exact postcode and the complete street
and house label after trimming, NFC normalization and lowercasing. Require
a unique municipal record and a unique current registry site before testing
for missing positions. Never replace a usable registered point. Attach the
CSV receipt to the internal reference in both point lists and spatial cells.
Restore the original BeSt ID in responses and expose the municipal provenance
separately. Neither this file nor the registry is independent evaluation data.

## Municipal road fallback

For unlocated, current numeric sites in Namur, require the same ICAR street
reference, trimmed lowercased NFC name and postcode. Accept exactly one
matching section side with positive endpoints of matching parity. Divide
the polyline length into equal shares for the same-parity numbers. Place
each number at the center of its share, preserving descending order.
Approximate segment lengths with longitude scaled by cosine of mean latitude.
On sections longer than 1 km use the midpoint to limit errors near the ends
when the direction is uncertain. Never infer a lateral offset.

Precompute the estimates as separate SDB entries keyed by r plus street
group. A street flag gates at most one additional dependent read, only for a
single localized street and an unmatched numeric request without a usable
two-point bracket. Use the exact civic string within this range block.
No estimated coordinate can be a reverse result, an interpolation anchor,
or an exact house match. A road record may supply a position even if the
street has no located registry sites.

## Locality evidence

Join the addressed BeSt street export on region, municipality, street ID and
postcode. In Flanders split the slash-delimited postal labels. In Wallonia
retain French and German city parts. Fold and deduplicate these names during
the build and exclude names already recognized for the group. Store the
remaining alternatives and regional CSV record in the SDB street value.
No additional index read is needed for an alias. Prefer direct locality
evidence in candidate order, retain alternative groups and still prefer
exact house matches. Do not combine names across postal zones.

If a four-digit token parsed as a postcode leaves no street candidates,
a comma-separated locality can justify retrying the preceding text as
street plus civic number. Require a registered exact site for this retry.
Never relax an explicit B- postcode. This handles four-digit house numbers
and street names containing a year. An ambiguous input can still identify
another municipality, particularly with no postcode.

### Short street types and locality typos

For a house number with postal or locality context, issue one SDB name
lookup with the literal key and up to three expanded keys. Identify the
French leading type before folding whitespace. For attached Dutch and German
endings, keep both expansions of str and pl. Prefer literal street names
within the surviving locality tier. A valid literal street can consequently
hide the intended expansion.

Only when municipality and alias matching fail, allow one adjacent pair of
distinct Latin letters to trade places in a folded municipality name of
at least six characters. Short names have fewer unchanged letters to
corroborate the correction. Require a matching four-digit postcode, even
when a later parsing attempt would normally ignore a number. Neither
correction may introduce a missing-house estimate. Shared postcodes can
still yield an unintended registered site. Return the correction flags
and retain the ordinary ambiguity signal. There is no new index.

### Street references for missing letter extensions

After exact matching, a single localized group can supply a street point
for an unlocated civic number with a single Latin letter. Accept one
optional space before the letter. First try its unsuffixed principal number.
Then take the closest letter on that number in alphabetic order, breaking
ties by index order. Otherwise apply the ordinary integer street-reference
rule to the principal number. Keep the source ID of the selected point and
street level for both match and coordinates. Never use the principal number
to claim a house match or to interpolate an extension. A neighboring letter
may refer to a different building. This adds at most one scan before the
ordinary numeric fallback and no SDB reads. Literal extensions, boxes and
ambiguous streets retain their existing handling.

## Empty postal sections

A registered street ID can span postal sections. In Wallonia only, build
an optional SDB key `x` plus the original group ID for an empty section
when a current integer target lacks road evidence. Require a unique pair
of n−2 and n+2 in a single other section of the same municipality and
official street. Reject the target if its number has a position on any
section of that street. Keep both anchor IDs and their common postcode.
The pair does not enter the point, reverse or autocomplete indexes.

Consult that key only for a single localized candidate with explicit
postcode, no local points and evidence of a second section in the name
lookup. Apply the same nonzero and 200 m span guard as local interpolation.
A hit adds at most one sequential lookup. Report a street match, interpolated
coordinates, the target postcode in codes and the anchor postcode in source.
The estimate does not establish that the midpoint is inside the postal
boundary. The same rule rejects one-sided and arbitrarily invented numbers.
An older index has no such key and retains abstention.

Unit markers following a civic token can introduce a box. Preserve those
words in street names. Keep accented letters attached to civic numbers,
including a slash followed by a unit label. Do not silently reduce such
a registered compound to the first integer.

### Avoiding negative lookups

When a group has no point block after municipal supplementation, the SDB
name row stores `pair_targets`, the list of civic numbers with a postal
pair key for this group. An empty list rules out both point and pair reads.
It does not rule out municipal road estimates. A nonempty list permits a
pair lookup only for listed numbers, subject to the ordinary interpolation
checks. Missing fields retain the old lookup path. This keeps older clients
and older indexes usable. Build the list and all point and pair blocks from
one snapshot. The audit checks every name alias against the emitted blocks.
