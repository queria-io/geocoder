# Australian numbered addresses

The national pipeline uses the November 2026 Minus34 principal table. Retain OT as supplied alongside the six states, ACT and NT. State, locality, thoroughfare, civic number or range, then subunit form the search hierarchy. A postcode is a four-character constraint. Neither postcodes nor localities identify councils. Inputs with an explicit conflicting state or postcode get no match. A missing postcode keeps all otherwise matching candidates.

## Retrieval

DuckDB selects geocoded rows with a usable number, street, locality and nonnegative confidence. Separate levels, lots without numbers and unsupported unit strings are excluded. Build labels in number-first form and use the same street type dictionary as the Worker. Fold case, punctuation and spaces next to slashes and hyphens. Keep the first street word. A type word later in a locality may still collide. The Worker also accepts labelled units. A supplied type must agree when the record has a known unit type. Keep slash notation neutral. No address-specific exceptions, corrections for conflicting localities or inferred number ranges.

SDB exact lookup P stores the first twelve normalized characters (or the whole key if shorter). Both forward and autocomplete read this bucket. Forward checks the complete key, autocomplete requires at least twelve characters and verifies the requested prefix. Rank principal records first and break ties by stable ID. Report ambiguity before limiting. No inferred confidence from sorting. A compact row has PID, state, postcode, coordinates, source geocode description, display address and optional unit type. The manifest digest identifies the set of input files. The separate original GDA2020 staging path uses object rows and a different build flag.

G stores thousandth-degree cells. Search the surrounding nine cells together, reject coarse locations and gap geocodes, then rank eligible points within 50 m using local equirectangular distance. This is proximity only. A matched apartment may have a parcel centroid. GG identifies interpolation performed by the source. Preserve unknown descriptions and avoid inferring precision from the text.

## Runtime

Use one isolated Worker and the existing request, error, authorization and batch helpers. SDB caches decoded metadata by revision. A cold lookup normally reads the manifest, block directory and one compressed block in sequence. A warm lookup usually needs one range. Dense keys may cross blocks. A batch limits outstanding lookups to four. No stored queries, server database or external geocoding calls. Bind the matching distribution and Worker together. Measure the 128 MiB isolate budget separately from process RSS.

When initial parsing fails, a leading alphabetic building label may precede a numbered street address. Require both state and postcode, reject delivery and subunit markers and only accept a complete match. Return the skipped text as unmatched_prefix. It supplies no location evidence.

## Alias and endpoint retrieval

On a principal miss with an explicit state, the national Worker checks a second SDB containing P keys for source aliases. It requires the same complete key, state and supplied postcode. The response preserves the alias PID, alias flag and alias manifest digest. The two revision caches are separate. Neither autocomplete nor reverse uses aliases.

For a numeric range with no matching principal or alias, try both civic endpoints together using one SDB many call. Do not apply this to a unit, a descending range or a missing state. Require direct point evidence. A range spanning more than two numbers needs both endpoints. Reject clusters with an endpoint over 50 m from the first. Report range_endpoint and ambiguity even when there is just one candidate. Never turn an endpoint into an interpolated location or count it as a literal number hit.

A tower or building label can include a numeric identifier before the civic number. A label can also include a nonterminal apartment descriptor. The parser keeps occupancy and mailing exclusions and reports unmatched_prefix. No listed building or individual house is a special case.

## Parent lookup and street initials

A primary row carries a boolean indicating that the pinned relationship table lists that PID as a parent. This avoids opening a separate relationship block after the primary site has already been found. The evidence retains the relationship receipt digest. Missing flags, legacy records, and alias rows cannot authorize this fallback. A positive flag is meaningful only for a unique site with a point and an explicit state. Without a supplied postcode require a direct property or building point, including access points, and one recorded four-digit postcode. It does not verify an individual child.

When the exact principal and alias lookups miss, an address with an explicit state starting its street name with ST or MT can be retried as SAINT or MOUNT. Only that first word may change. Require one principal with the same complete normalized key after expansion and preserve the number, unit, state and postcode checks. Report the expanded word in evidence.street_initial_expansion. Do not retry autocomplete, trailing street types, or locality abbreviations.

## Bounded street interpolation

Only forward lookups in the national build can reach this interpolation step. Require an explicit state, a positive numeric civic number with at most six digits, and no discarded building label. Reject a unit with an existing literal principal site that failed site verification. Exclude explicit non-residential unit types. No suffix stripping, range rewriting or extrapolation is performed.

Use one SDB many call for up to eight primary prefixes. Recheck the complete normalized street and locality, state and postcode. Accept at most one primary property, property access, building or building access point per number. Shared PIDs, duplicate numbers, source interpolation and coarse points cannot form a pair. Select a lower and upper number within four numbers of the query. Prefer both within two numbers, then parity agreement and smaller numeric gaps. Require a positive span of at most 60 metres and linearly interpolate by number fraction. The span limits the distance between observations, not the possible error of the returned location. Irregular numbering, offset parcels and curved streets can still mislead. Parity is a preference and does not establish the physical side of the road.

The score excludes estimates from numbered and direct-point counts. The old estimate-free behavior is preserved for suggestions and reverse lookup. No new index format or data source is required.

## Partial site evidence

In the national forward lookup a unique literal primary site without a parent receipt may supply a civic_site for an unmatched residential unit. It uses the already loaded primary row. Only property, property access, building and building access points qualify. Keep the relationship unverified.

After interpolation fails, a positive numeric input can match the lower or upper endpoint of a recorded range spanning one or two numbers. Probe up to four ranges in one additional many call. Require the same state, postcode and normalized street and locality, a unique principal among those candidates and the same direct point types as civic_site. Reject interior numbers. Preserve any unmatched unit. Existing hits, ambiguous literal sites, skipped prefixes and explicit non-residential units bypass this step.

## Vicinity after a miss

Reuse the primary point lookup for interpolation. After existing matches fail, require two or more distinct direct sites at offsets within four numbers. At least one must be within two numbers. Reject duplicate, indirect or coincident anchors. With anchors on one side of the requested number, cap the diameter at 60 m for two sites or 80 m for three or more. When the numbers bracket the target, a pair needs an immediate neighbour (offset one) and a diameter of at most 100 m. Three or more bracketing sites can span at most 120 m. For any span over 80 m, every point must be within 65 m of the reported centre. Include every matched primary number in the window when applying these checks. An eligible short range retains priority and even ambiguous matching primary ranges veto a vicinity. Use the mean coordinate inside the group without extrapolation. The thresholds limit anchor separation only. The unknown target can be far from the group. This fallback adds no index reads and always requires the input postcode, even if interpolation could infer it.

## Postcode evidence and suffixes

On national forward lookups, preserve all supplied postcode checks. When a postcode is absent, allow expansion of ST or MT only for a unique principal with a postcode, and a linked parent only for a unique literal site in the state with direct evidence. Interpolation requires a single valid postcode across all matching primary numbers in the eight-number window. Reuse the existing bracket and span checks. No one-sided estimates, civic_site, range_site or base_site are authorised by inferred codes. Mark each new path with postcode_inferred.

For an unresolved positive numeric civic number followed by one letter, try the unsuffixed key once when the full state and postcode are supplied. Require one direct principal. Return its own source label and PID at base_site level. Do not assert that the lettered address or unit exists. This rule never applies to ranges or autocomplete.

## Additional evidence for sparse sequences

If the regular vicinity window finds sites in just one direction and has only one site or the closest is more than two numbers away, check up to four extra prefix keys in that direction (offsets five through eight). Require a supplied postcode, at least three unique direct sites spaced by exactly two numbers and a maximum pairwise distance of 60 m. Preserve every conflict in the group. Mark the mean as an ambiguous street_vicinity with extended_group and number_verified false.

## Local large-parcel experiment

The injected object has manifest and receipt digests and records keyed by address detail PID. The trusted preparation step checks single non-strata parcel and address, unique contained residential footprint with an interior centroid, and a property point inside the plot within 10 m of its centroid. Sheds are allowed. Reject other uses, overlapping homes and uncertain shapes. Require at least one hectare and a shift of at least 50 m. The Worker checks the release, PID, original [latitude, longitude], exact primary label, input key, state and postcode. Only an unambiguous property centroid can move. The source geometry comes from theLIST © State of Tasmania (Land Tasmania), CC BY 3.0 AU. Keep the source receipt and transformation record with each local build.

## Street separator fallback

After all existing answers, split a two-part alphabetic street token before a recognised road type. The token can follow MT, ST or OLD. For MT also try MOUNT. Allow OLD MT to expand before a name and road type, and join PARK WAY after a one-word name. Read distinct primary prefixes in one batch, require a single direct principal across all forms and retain the exact locality, state, postcode, civic number and unit comparisons. Reject skipped prefixes. Never split a number range or change the road type based on edit distance.

## Brisbane road type correspondence

Generate the table without reading evaluation queries or reference coordinates. Group all city street names and QLD primary streets by name and locality. Require one unsuffixed type on each side, one G-NAF street ID and one postcode. Check operational current segments on either side of the locality boundary. Require one state road ID, no suffix and agreement with the indexed type. Measure distances to the union of its centreline segments in MGA zone 56. Require three or more distinct principal locations to avoid a single site deciding the mapping. A median within 50 m requires typical sites near the street and a maximum of 100 m excludes dispersed clusters. These checks support a correspondence, without proving street identity.

Only a complete miss can trigger one additional primary lookup. Reject an unexpected release, competing principals, non-direct points and skipped prefixes. Preserve all supplied address components except the registered street type. No crosswalk applies to autocomplete, reverse, interpolation or missing postcodes. Rebuild the table on release changes.

## Additional support after a street miss

A pair that brackets the requested number without an immediate neighbour cannot produce a vicinity on its own. After normal interpolation fails, require the pair to be within 100 m and check offsets five and six in both directions. Retain all observed conflicts. Require at least three distinct direct points and apply the usual bracket diameter and centre-radius checks. These lookups require an explicit postcode.

For a missing residential unit at a unique civic gap geocode without a parent link, calculate a street position from direct neighbours. Keep it only within 50 m of the gap geocode, matching the reverse lookup radius. A gap geocode never serves as an anchor or proof of a unit. Skip this path on a removed prefix or missing postcode.

## Compact groups with both numbering parities

Reuse the extended one-direction lookup with a supplied postcode. Keep the existing step-two sequence rule and its 60 m limit. For a mixed sequence require at least two odd and two even sites. Within each parity allow one missing step between consecutive observations, so the number difference cannot exceed four. Retain all sites and enforce the existing 80 m diameter for compact groups of three or more. Reject indirect, duplicate and coincident observations. No extra index lookup or extrapolation is involved. Parity alone cannot establish the physical side of a road.

## Opposite-direction support

When a one-direction extension contains fewer than three sites, reject conflicting records and look for offsets five and six on the opposite side of the requested number. Reuse the symmetric six-number bracket window. Offsets seven and eight are outside this window and cannot supply a missing third site. Require a direct point in each direction, a nearest bracket of at most 100 m and three distinct sites. Apply the existing 120 m diameter and 65 m centre-radius checks to the complete window. A recorded short range retains priority. This rule costs up to two more prefix lookups for a sparse miss and never extrapolates a number outside the observed group.

## Primary block size

Most forward hits read one block after loading the lookup index. Smaller compressed blocks reduce repeated decompression at the cost of a larger lookup index on the first request. Limit primary reads to 12 KiB with the builder and retain the alias configuration. The limit applies to compressed data blocks, not to metadata or total request traffic.

## Parent sites reached through synonyms

On a national residential unit miss with state and postcode, try one extra alias prefix read after existing fallbacks. A principal site at the supplied address blocks this step. Require exactly one matching bare alias before inspecting its evidence. Only property and building centroids qualify.

During the alias build, verify all four source receipts. Attach the principal PID only for a unique SYNONYM link to a bare principal with a distinct child, matching state and postcode, and a property or building centroid within 30 m. The radius limits disagreement between points on a site. It cannot establish a unit location. Preserve the alias coordinates and distinguish its PID from the principal PID in the response. Older aliases without the optional field cannot activate this fallback.

Run `python bench/test_synonyms.py` for synthetic join checks and `npm test` for matching and response checks.

## Supplementary Brisbane street correspondence

Build from the complete municipal register and Queensland principal streets, independently of evaluation rows. Within a locality and unsuffixed type, consider a missing city spelling of at least six letters. Remove spaces and hyphens for comparison and allow one insertion or deletion. Require one candidate spelling absent from the city list, with one national street ID and postcode. Also reconsider the original type conflicts with exactly two distinct principal locations. Retain full type words where the parser has no abbreviation.

Require a single operational current road ID, matching national name and type, and no suffix on the relevant Queensland segments. Require at least two distinct principal points, all inside the official locality polygon, with median distance at most 50 m and maximum at most 100 m from the road centreline. The boundary check adds evidence for smaller groups. A pair of points still gives limited evidence of road identity.

Use the existing release, direct point, uniqueness and complete address checks at lookup time. Only stored street correspondences can be applied. The Worker never searches by edit distance, changes the locality or uses the translated street to interpolate.

## Road frontage on large lots

Revisit municipal and national road type disagreements where at least one principal site is over 100 m from the road centreline. Require a single current operational state road ID, agreement with the national type, no suffix, and all principal sites inside the official locality. Use the same complete registers as above. This step reads no evaluation addresses.

Intersect the state centreline with named road parcels in MGA zone 56. Require at least 10 m of line inside a road parcel bearing either registered label. Count a site only if exactly one base lot covers it and shares at least 5 m of boundary with such a road parcel. Require three distinct supporting lots, support for a strict majority of distinct site locations, and support for every site over 100 m from the centreline. Reject a road if a distant point lacks support. These thresholds exclude corner contacts but cannot establish legal access.

Apply the stored type change once after literal misses, using the same release, locality, postcode, number, unit and direct point checks as the existing register. There is no runtime parcel query.

## Ordered groups with one indirect point

Keep the existing 60 m interpolation limit. After interpolation fails, consider numeric inputs without units and with a supplied postcode. Require at least three observed numbers within four, both lower and higher labels, and exactly one gap or street-locality observation. Extend to six on both sides. Reject duplicates, additional indirect points, and any direct site other than a property centroid. Only the direct sites may bracket the number and contribute to the centroid.

For each parity present, require at least three direct sites, at least one step of two and no gap over eight. In local metres, project the sites onto the line from the first to the last number. Projections must increase strictly, stay within 15 m of that line and progress in compatible directions across parities. Retain the 120 m diameter limit. Require every direct point within 65 m of the mean and the excluded observation within 50 m. A recorded short range still takes priority. Point order cannot establish connectivity at a fork.
