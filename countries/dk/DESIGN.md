# DK lookup

Use the national registry because municipalities assign road names and
house numbers. Preserve source granularity in the shared table. Deduplicate
units sharing the same registered position only for lookup. Return a source
row for that entrance and never claim a floor or door match. A missing
registered point has no verified road range here, so do not interpolate.

Normalize punctuation, case, spaces and Danish transliterations for candidate
retrieval. Keep literal spelling for ranking. Split before the postal district,
then parse the final house token on the first line. Search nationally by
street and house, even without postal evidence. Filter by supplied postal
code. Prefer corroborated supplementary names and towns. Expose ties and
alternative candidates. No postal centroid masquerades as a house.

SDB exact keys cover the complete address token, nearby grid cells and
street suggestions. The estimate for 2.61M entrances at 100 bytes each
is 261 MB before secondary keys and compression. Target one batched search
per forward request after manifest and directory reads, 256 KiB per range,
bounded result lists and no cross-request addresses. Measure workerd before
drawing conclusions about CPU or the 128 MiB isolate limit.

Use the last postal token to avoid reading a four-digit door as the
district. When the compact form has lost separators, test each split of
the trailing digit run after the road. If the supplied code has no hit,
accept only an exact folded town match and flag postal_code_relaxed.
More registered rows at an entrance break ties before the stable row ID.
This prior favors multi-unit entrances when sampling registry records.
It never clears the ambiguity flag. A known municipality can filter
candidates before ranking. The reject option withholds unresolved ties
even if the requested response limit is one. Consumers should inspect ambiguous before use.

A comma-delimited trailing locality without a code must match the postal
town or the supplementary locality. Without it, a missing island can
silently resolve to a mainland address with the same name and number.

One SDB table stores h/ (forward), g/ (reverse), r/ (street and postcode), n/ (lettered number stems) and s/ (street prefix)
keys. A reverse probe checks the containing cell and eight neighbors.
Cells are 0.002° high and 0.004° wide, both over 200 m across the DK
latitude range, so a 200 m search cannot skip a closer cell. Suggestions
store at most five shortest street labels per prefix, starting at two
folded characters. They carry no coordinates. A batch unions keys before
one many() call and preserves request order. Misses with a supplied
postal code can trigger a second batched read. Select the nearest numeric
stem on the same folded street and postcode, preserving spelling and
locality priorities. A changed suffix may refer to another entrance.
Even with an identical numeric stem the result is a street reference.
Numeric proximity alone cannot guarantee physical proximity.
Limit the numeric difference to two. This allows an adjacent number
of the same parity and prevents long extrapolations beyond known sites.
Apply this test before folding and scoring the reference candidates.
Keep the result distinct from interpolation. For a
number with a locality but no postal code, no road fallback runs.

### Optional municipality constraint

Before applying ranking or the response limit, gather the municipality
codes of each row's full exact candidates after normal postal and
locality filtering. Intersect the sets only under the explicit
single_municipality batch scope. Any empty row or missing municipality
code disables this first pass. A unique intersection restricts candidates
without replacing the tie policy. A street estimate cannot supply a vote.
The intersection is linear in the number of retrieved candidates and
requires no extra SDB keys. An incorrect list scope can still bias
answers, particularly for short lists. The default path never shares
evidence between rows.


### Verifying exceptions

When the first pass fails and every input is bare, count exact candidate
support once per row per municipality. Test only the unique leader with
strict majority support. A tie or an evenly split list supplies no basis
to choose one area. Require a local exact match or a street reference
within two numbers for every row. A failed proposal must never restrict
the individual fallback to that hypothetical municipality. A bad list
assumption can still produce a false positive.

On bare misses look up the five numeric stems within two of the request.
Reuse h/ for plain numbers and n/ for all lettered variants grouped by
street and stem. Skip a plain key already read. The address range is
1 through 999, so a miss adds at most ten keys regardless of how many
postal districts share the street. Issue these keys together with any
postal street references in a single second round. A surviving list
hypothesis filters the reference candidates by municipality. A rejected
one leaves the entire candidate set available to ordinary ranking.
This replaces the postal membership lookup. The number of returned sites
per key can still be large for common streets. Test the fan-out on a
national index before deployment.

A four-digit token can be the last word of a street name. Treat it
as part of the name if the preceding words end in a letter without
a house number and only a house number follows. Preserve explicit DK
postal markers. This lets numbered streets use the same keys with and
without postal information.

## Floor and door evidence

The h/ value can end with a sorted list of registered unit labels. The
other keys omit it. Compare the normalized floor and optional door as a
pair when an exact entrance is available. Preserve the spelling, locality
and numeric priorities, then prefer explicit unit support before the
registration count. This preference never breaks a tie for rejection
purposes and has no role in nearby street estimates. Numeric doors can
have four digits. After a comma and dotted floor, a terminal four-digit
token is treated as a door. An explicit postal marker or a distinct
trailing postal group avoids that ambiguity. Unsupported labels retain
ordinary ranking. Switch the index with the Worker to enable the new
evidence. Old values have no unit list.

## Postal abbreviation recovery

When an exact lookup fails with a supplied postcode, the existing
second lookup requests the direct postal street. In that same lookup
also request h/ keys for a standalone initial Skt or Sct (Sankt), Nr
(Nørre), Gl (Gammel), Ll (Lille) or Sdr (Sønder or Søndre). Preserve
the entire remaining street and house number. Do not expand a substring
or guess a postcode. If the direct r/ street exists, keep its original
behavior even if the nearby-number guard withholds the result.
Otherwise accept only one expanded entrance within the original postal
district after any explicit municipal filter. At most two additional
keys are read per eligible miss. No index or serial round is added.
The strict benchmark still compares the registered spelling literally.

For bare misses request those expansion keys alongside reference keys.
Keep the two result sets separate. A direct reference takes precedence
and the expanded house must be unique across all eligible regions.
Do not apply this fallback to a locality-only query.

The optional single_postal_code batch scope intersects all exact postal
candidate sets before ranking or limiting. If a key is missing on a bare
list, intersect only the nonempty sets and require two distinct folded
streets that independently identify the resulting postcode. Repeated
numbers on one street count once. Any incompatible exact match prevents
partial inference. Empty rows keep their ordinary references and
abbreviation recovery and report no inference. For inputs with town or
postcode any empty set still prevents inference. There is no vote or
reference-based inference in this mode. Grouping is a supplied
constraint and cannot be inferred from order alone. Both scopes reuse
the same SDB and the first lookup.

### Long registered street names

For a miss eligible for abbreviation recovery, fetch one more SDB key
in the existing second round. The l/ key contains the first folded letter
and full house number including its suffix. Only DAR names longer than
20 characters enter these groups. This avoids generating all possible
spellings. The current build adds 22,221 entries, at most 91 per key.

Keep every word in order. Treat dots as separators and allow the
contractions in the spelling guide. Only when the input name fills
the 20-character field may a word also be a prefix of its full form.
Require a unique site after geographic filters. A direct result, street
reference or eligible leading-token expansion always takes precedence.
Short-name candidates never vote on shared batch scope.

### Optional housing preference

On a bare house query, use the caller's housing hint after spelling
and explicit unit evidence and before registration count. Compare the
presence of at least one recognized DAR unit label at the entrance to
the requested preference. This reuses the unit list in the h/ value.
It costs one boolean comparison per candidate, adds no keys or reads
and does not use the evaluation building inventory at runtime.

Keep all candidates, their match and coordinate levels, and the original
ambiguity decision. A preference can reorder ties even across distant
municipalities. Ignore the hint for parsed postcodes, localities, units
and nearby street references. Never infer a type just because a user
omitted the apartment number.

### Retained separators

Keep the punctuation-free SDB lookup. For a bare house query with
several eligible entrances, compare NFC lowercased street names before
using registration counts. Apply this tie breaker only when the input
contains separators and an eligible registered name has exactly that
spelling. Require the same sequence of letters and digits and check
that every typed character occurs in order in the registered name.
With equal letters and digits the check can only skip separators.
Thus a missing dot is not negative evidence, while a supplied hyphen
can distinguish a name from its joined variant.

Explicit unit or housing evidence takes precedence. The check never
filters a candidate, changes the ambiguity flag or applies to a street
reference. It requires no new index, dictionary or storage reads.
Extra marks inserted by a user may still favor the wrong municipality.
