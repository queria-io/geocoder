# Brazil search contract

Use the postal layer as an explicit coarse answer. The provider assigns one
estimated position per major CEP. Matching a code does not verify a house,
street, municipal boundary or a unit. Never round an unknown CEP to -000.
Require an exact locality, optionally followed by a UF, or an exact CEP.
Reject conflicting explicit UF evidence. Keep homonyms in postal code order
and expose ambiguity even when limiting the response. See RESEARCH.md for
unsupported address patterns.

Materialize only SDB SSTables. One exact key per CEP and normalized name,
plus prefixes and half-degree cells for discovery. Fold accents, punctuation,
case and spaces. Use one lookup per forward request after opening the manifest.
Budget tens of MB on disk for about 100k short entries, one range per
uncached block plus directory metadata. Share the client within a batch.
No interpolation without ranges. Reverse returns nearby postal reference
points only, never containment. Measure resource costs before deployment.

## Municipal road layer

[Porto Alegre](https://dadosabertos.poa.br/dataset/eixos-de-logradouros),
USIG/CGIU/SMAMS, Prefeitura Municipal de Porto Alegre, CC BY.
Transform TM-POA SIRGAS 2000 to longitude and latitude with the supplied
projection and retain OBJECTID. The 2021 file contains 17 empty geometries.
Index named lines by official class, preposition, street and thousand-number
band. The band bounds the candidate list for long corridors. Match explicit
Porto Alegre with optional RS. A trailing 90 or 91 prefix CEP is only a broad
filter and never verified. Treat street numbers as ranges on the odd or even
side. Reject extrapolation. Walk the line by distance from the first vertex,
using the midpoint for a singleton. Prefer narrower valid ranges and break
ties by record identifier. Direction is an assumption checked on adjacent
intervals by bench/ranges.py. Return all alternatives up to the limit.
These are estimates on a photogrammetric centerline. A building may lie
well away from it. Neither parcel nor dwelling identity is implied.

## Read budget

Use a per-bucket WeakMap for completed SDB metadata and a per-request
client for block reads. Reusing metadata reduced the average from 3 to
1.07 reads on the postal fixture. There is no in-flight request cache across
Worker invocations. The 0.5 degree cell and its eight neighbors cover a 40 km
search within Brazilian latitudes. Filter by distance before truncation.
Prefix entries start at three characters. Neither operation searches roads.

## National number lookup

scripts/points.py verifies the pinned Ipea v0.5.0 file and audits every UF.
The same Parquet feeds the public table and the search build. Keep UTF-8
folding and number bands on the search side. One SDB per UF bounds directory
size. A key joins municipality, street and floor(number / 500) with pipes.
The band groups nearby numbers for a single exact read. Values preserve
number, CEP, latitude and longitude in millionths, observation count,
rounded dispersion in metres, release row and IBGE municipality code.
Use SIRGAS 2000 coordinates as an approximation to WGS84 at building scale.
The initial baseline used explicit CEP, larger support, lower dispersion and source order.
Return multiple candidates for homonyms. Municipal roads remain the fallback
in Porto Alegre. Reverse and autocomplete still operate at postal granularity.
Clients share up to five recently used directories per bucket between calls.
A missing state index is an operational error. Deploy all UFs together.

Full build on the development machine used 698,585,038 manifest bytes across
27 state indexes and 3,155,170 keys. Largest encoded list was 144,628 bytes.
State timers totalled 279.05 s excluding acquisition and initial validation.
Resume by running the same command. Completed files are digest checked.

## Ranking revision

The national matcher accepts a municipality and explicit UF after the
number. Skip unit tokens, an explicitly separated district and trailing
Brasil. Keep street numerals. Reject a highway kilometre without a separate
number and PO boxes. Route explicit S/N separately. Check the neighbouring band within 50 numbers
of a boundary to avoid truncating short brackets. A supplied CEP must agree.
Try a limited second lookup only for empty street bands, using Portuguese
particles, title abbreviations and spelling variants. Mark these matches
with street_variant. Different streets can share a variant.

This revision supersedes the initial count-first ordering. For exact numbers
prefer smaller dispersion, then more numbers in the same CEP within the
retrieved bands, then observation count and stable source row. This reduces
the tendency to choose large residential complexes for homonyms. Check
ambiguous even with limit=1. Request a CEP to distinguish distant ties.

For absent numbers, bracket within each CEP and prefer equal parity.
Interpolate linearly between locations within 200 m of each other to bound
the segment to twice the evaluation radius. Prefer narrower number ranges.
When there is no bracket, use the nearest number only if the retrieved
rows share a CEP, the nearest two are within 100 m of each other and the
number gap to the nearest is at most 25 (a conservative local window).
Report this as street / nearby_number. Both methods identify both anchors.
These are approximations. The constraints do not bound real-world error.

## Street directory

The second pass runs only after the existing national search returns no
candidate. Preserve municipal road precedence in Porto Alegre. The directory
is one additional SDB compiled from the same Ipea file by
scripts/streets/build.py. There are 1,749,807 keys, at most 721 bytes per
encoded list, and 23,894,321 manifest bytes. A build took 40.8 seconds.
The directory contains names, never reference features or coordinates.

Separate UF and municipality. Remove the initial type and common connectors,
apply the shared spelling substitutions, then drop vowels and H to generate
a candidate key. Ignore groups larger than 64. Skip short stems and unnamed
streets. An existing spelling blocks redirection to another street.
Require the same stem for changes in type and at least two words in this
case. For inexact stems, keep type fixed and require seven characters,
no numerals and at most one edit after folding. These constraints reduce
collisions on short or numbered streets. Reject more than four alternatives
to bound reads. Retrieve the original number band, requiring an actual
number and respecting an explicit CEP. Never interpolate this second pass.
Prefer matching type, lower source dispersion and more observations.
Only the final point rows supply coordinates and source IDs.

Computing the farthest alternative takes linear time in the candidate count
and no additional reads. The distance is a warning about disagreement,
not an error estimate. It does not affect ranking.

## Explicit districts

The parser accepts street, number, locality, municipality - UF with optional
CEP. A dash can replace the comma before the locality. Single apartment,
block and floor complements skip the extra lookup. With no separate locality
the existing state path is unchanged.

The same Ipea release includes municipio_logradouro_numero_cep_localidade.parquet.
Its 50,225,509 groups represent the same 80,509,607 observations grouped
more finely. Do not add counts across the two releases of the same survey.
Build the supplementary SDB by UF, keeping repeated numbers within a
municipality and street and excluding empty locality values. Use UF, folded
municipality, folded street and number as a single exact key. The directory
contains 907,106 keys and uses 38,123,296 manifest bytes. A build from the
cached release took 31.3 seconds. Digest checks allow restart per state.

Read the district and state indexes concurrently. Prefer an exact normalized
locality. Only if absent, ignore a leading Bairro on either side. Require
any supplied CEP to agree. Rank by dispersion, count and release row. Use
the selected group's own coordinate and one-based source row. If the
locality fails, preserve the previous result without reporting a locality.
An administrative district may cover several census localities, and the
same locality can span several streets. No spatial join with reference
polygons is used.

## SDB block sizing

Use the same 8,192-byte maxReadBytes setting in the base, state, district
and street configurations including clusters. In static-db-builder 0.22.0 the SSTable writer
bisects oversized compressed multi-row blocks. A large single value,
directory file or combined range can still exceed the threshold. This
controls wasted decoding on random lookups, with a cost in metadata and
sometimes read count. Publish regenerated clients and all prefixes together.
Retain directory metadata for 31 prefixes across calls. Each request has its own
clients until it completes. All 31 compressed directories total 1,689,771 bytes before decoding.

## Omitted state in a numbered address

Use the verified nationwide Ipea points file before building the base
index. Collect distinct municipality codes for each normalized name,
including states outside a partial build. Emit `u:<city>` only when
there is a single code. For homonyms emit `u:<city>:<CEP>` only where
the pair identifies one code. The value is the UF used to select the
existing state index. The same source provides both keys and coordinates.

Require a comma-delimited street, positive number and municipality.
Look up the applicable keys together. Accept one state only, then use
the usual numbered lookup with the original postal constraint. Never
retry a failed explicit UF as an omitted one. Do not guess between
homonyms without a unique key. Uniqueness applies to the pinned census
vintage, so municipal changes require a refreshed nationwide directory.
The additional keys cost 202,190 manifest bytes and one lookup for the
eligible missing-state path.

## Corroborating a street variant

The national street directory includes two additional SDB key families,
the first and last four characters of the normalized street stem. They
are generated from the same Ipea file, separately by municipality and state.
Long alphabetic stems (at least seven characters, no digits) can survive
one spelling error on one side while retaining four characters on the
other side. Groups larger than 64 entries are omitted. Retrieve both keys
together with the consonant key on the fallback path only.

Retain the existing consonant candidates first. If there are none, require
the same street type and one spelling edit or a single inserted or omitted
word with at least two words preserved in order. Never substitute for a
known exact street. Keep the four-street cap. A supplementary candidate
must produce exactly one observed row for the requested house number
and satisfy any supplied CEP. No interpolation is allowed for this path.
The street_variant flag identifies the spelling adjustment.

A single observation can have zero dispersion without providing independent
confirmation. For exact numbers within a 25 m dispersion band, rank by the
number of rows sharing that CEP in the retrieved number bands, breaking
ties with dispersion then observation count. Beyond 25 m retain the
dispersion ordering. This can favor longer roads when multiple streets
have the same name. Preserve alternatives and report their separation.

## District fields and complements

Split numbered fields before removing punctuation. A state can follow a
comma, slash or hyphen. Prefer commas between fields, otherwise accept
spaced hyphens. Keep embedded hyphens in place names until normalization.
Discard separate unit fields bearing recognized labels, keeping at most
one remaining district. If the state is absent, use the municipality
directory with the same CEP constraints as for an address without a district.
An explicit unknown state does not trigger this inference.

Prefer a literal district, then the existing BAIRRO prefix comparison.
Only after both fail, expand a leading JD, VL, PQ, RES, CONJ, STA or STO
followed by a name. A postal conflict cannot be resolved by expanding
another prefix. A missing district match still allows the ordinary
street path. No municipal evaluation labels are available to the Worker.

## Street evidence for missing numbers

The additional Ipea table aggregates the 2022 census by municipality,
street, postal code and locality. Keep these records at their original
grain. A group representative is not a road segment, building or entrance.
A separate exact SDB maps UF, folded municipality and folded street to a
list of candidate groups. Preserve the postal code as text. Use only
groups of at least two observations to avoid treating a singleton's zero
dispersion as confirmation. The maximum dispersion of 50 m is half the
100 m evaluation distance, a conservative screening choice and not a
guarantee of coverage. Exclude streets with more than 64 groups to bound decoding
work. Retain diffuse rows for checking locality and postal conflicts,
even on streets that cannot return street-level coordinates.

For an explicit S/N, require the UF and at least one of district or CEP.
Reject PO boxes, anonymous streets and kilometre markers. For numbered
addresses, keep existing results and the Porto Alegre road path intact.
After the ordinary point and spelling paths abstain, an explicit district
or CEP permits the same street search. Require all supplied constraints
and one remaining group before checking precision. The added lookup is
serial on fallback. No additional request is needed for a successful
numbered match. Thirty-one prefixes now share directory metadata.

### Corroborating a street variant

When direct and existing spelling searches yield no candidate streets,
use an explicit district to check an additional spelling. Reuse the
existing prefix, suffix and consonant hits. Require the same street type,
no digits, the same number of words after folding, one differing word and
at least one unchanged word of four or more characters. Two-word names
must also preserve both initials. Reject more than four street candidates.

Read the numbered rows and street groups concurrently. Require one exact
number across the candidates. Every group for its street and CEP must
agree with the supplied district, including when the user omitted the
CEP. Exclude candidates without corroborating rows. Use only the point
for coordinates. Return its source row and the corroborating group row.
Two distinct names can still satisfy these conditions in a single district.

### Ranking across postal codes

For a numbered input with a district and no CEP, first use the existing
number-specific locality match. If that fails and the exact street yields
multiple candidates, look up its street groups in one additional SDB
query. Prefer candidates whose CEP occurs with the supplied district on
this street. Preserve the previous order within each group. Keep every
candidate because municipal districts and census localities can differ.
This rule cannot create an answer or change its coordinate source. Attach
the supporting street group row as `locality_evidence`. Apply the ranking
before limiting results and before removing unrequested codes.

### Distant same-number conflicts

A house number can exist on a different street of the same name in the
same municipality. Without an input CEP, an exact number previously
suppressed all interpolation, even when it belonged to a different
district. Reuse the already fetched number bands to test other postal
codes. Keep only two-sided estimates using the existing 200 m segment
limit. The estimate must be more than 1 km from the first point, the
threshold for a large error in the benchmark.

Use the same street-group lookup as postal ranking. A single exact point
needs this lookup only when a distant interval exists. Prefer the estimate
only if no exact candidate has district support, the supplied district has
one group on this street and that group's CEP belongs to no other group
on the street. This is street-specific evidence. It does not imply that
postal codes and district boundaries generally coincide.

Retain all displaced points as alternatives. The first result then reports
interpolation, both source rows, the number range and the district evidence
row. The number-specific locality match still has precedence. Explicit CEP,
missing district and alias-only queries skip this step. The additional
work requires no new source data or indexes.
