# Address resolution in Italy

Country IT → region → province/metropolitan unit → comune → optional località → circulation area → civic and qualifier. The lookup unit is an external access. See RESEARCH.md for exceptions. Use national ISTAT units for scope, municipal records for finer evidence, and no residential inference from facility lists. Keep source IDs in every result. Preserve historical codes in the source tables.

One SDB SSTable exact index over tagged keys. A city-name suffix (also each official slash-separated form) selects a municipality. Province constraints disambiguate. Exact normalized address outranks street, then locality, then municipality. Separate missing coordinates from match resolution. Use a real access closest to the street's coordinate mean as a street proxy. No extrapolation or interpolation without validated ranges. A guessed civic must never be reported as observed. CAP is optional. Keep five digits as text. No PO box geocoding.

Strip combining marks, lowercase, tokenize punctuation and retain words and numbers. Strip a trailing country and marked unit. Expand abbreviated road types only at road boundaries. Preserve distinct suffixes. Never choose a regional special case by address. Request up to five alternatives for ties.

Build from shared Parquet. Batch candidate keys using many(). Limit geographic and prefix buckets before serving. Target about 1 million entries at 200 bytes before compression and a manifest plus two block lookups for a typical forward call. Aim for under 10 ms of computation and under 128 MiB including the isolate. Measure uncached and cached behavior separately. The national directory does not imply national street coverage.

## National build

Replace the interior point with the 2021 census seat where a region and municipality code agree. This assumes stable identifiers between 2021 and 2026. Do not attach older locality codes across region changes. The returned coordinate level for this match is locality. A named frazione may likewise supply a locality point. The source ID for a street is the representative observed civic. The proxy can be far away on long roads.

The Parquet input contains text keys and JSON row values. SDB alone sorts and serves the index. City keys use c: followed by the official name or a bilingual component. Scoped keys start with a: (civic), s: (street), or l: (locality), then municipality code and label. Exact suffixes are kept including the Tuscan r. Municipality prefixes use p: plus the first three normalized characters. Spatial buckets use floor of degrees times 1000 for civic points (r:) or times 10 for municipal proxies (g:). These are candidate sets, without boundary containment semantics. A separate point source is required for a precise access outside the five imported regions.

CAP is returned where supplied. It does not override municipal evidence. Ambiguous road names and multiple equal keys are exposed through the response. Numeric slash qualifiers need their separator. Concatenating a numeric suffix to a civic can collide with an unrelated number and must be tested.

### Qualifiers and units

Convert only the civic field whose source exports integers with a decimal zero. Normalize leading separator slashes before concatenation. Check the numeric stem again after a compact-key hit so 12/3 cannot collide with 123. Remove marked internal units only following a number. A bare Scala or Piano may be a place name.

A postal lookup (z:) can supply a municipality scope only when observed CAP records exist. Without a named municipality require a full civic hit in the requested CAP. Within a named municipality prefer CAP agreement and permit fallback on mismatch. Street prefixes (t:) include the six-digit municipality code and the first six normalized street characters. The generated region list skips reads in regions without civic data.

## Runtime

The standalone Worker imports the shared Hono API, batch concurrency limit and distance function. Each request uses a fresh SDB reader with the version cache keyed by bucket. One batch shares the reader with four lanes and a maximum of 25 inputs. Bind INDEX to an immutable release with data/manifest.json and its matching revision directory. No live database or outbound address service is involved.

Reverse asks SDB for the query cell and eight neighbours at both scales. Within Italy even the shortest east-west cell span exceeds 70 m at the finer scale. Discard more distant civic candidates and apply 7 km at the coarser scale. Read one additional b: key in the same request for the 0.05 degree cell. It contains ISTAT polygons clipped to this cell in WGS84, with exterior and interior rings rounded to seven decimal places. An observed civic within 70 m takes precedence because generalized boundaries can clip actual accesses. It may lie across a boundary. In the absence of such a civic, use ray crossing with hole and edge handling to select containing municipalities. Deduplicate clipped faces by municipality code, return an ISTAT interior point and measure distance to that point. Shared boundary hits may be ambiguous. Retain the nearest proxy within 7 km only when no polygon matches, including for older indexes. These boundaries do not establish legal jurisdiction. Autocomplete supports municipality prefixes from three characters or a six-character street prefix followed by a comma and the municipality.

### Sardinia

Use the [ISTAT concordance effective 1 January 2026](https://www.istat.it/classificazione/codici-dei-comuni-delle-province-e-delle-regioni/) within region 20 before joining census localities. Require a bijection between all 377 distinct census codes and all 377 current codes. Keep the original LOC_ID in results. The public census table still uses the original geography. Mergers elsewhere require separate evidence.

### Former municipal codes and municipal feeds

Keep the published municipality in the ASCOT projection. For an absent municipality code, consider a current municipality in the same region only when its official name starts with the former name as a full component and its generalized polygon contains the access. Require exactly one such candidate. This conservatively recovers Fiumicello inside Fiumicello Villa Vicentina. A general boundary can exclude true addresses near the edge. Queries still require the current municipality. The API retains the original access ID.

Ferrara and Bologna share a region. Keep coverage by source distinct and deduplicate the region switch used by the Worker. The Ferrara transformation uses the CRS and datum transformation embedded in the published shapefile. No new query stage is required.

### Repeatability

Use decimal sums (15 fractional digits) before dividing by the number of accesses to find each street center. A parallel sum in binary floating point can change the selected nearest access across builds. Break distance ties by publisher and source ID. Compare logical key/value multisets, since neither Parquet physical row order nor compressed bytes are part of the lookup contract.

For slash or hyphen qualifiers containing a letter followed by bis, ter or quater, remove the internal space before looking up the compact civic key. Restrict this to a complete qualifier token.

### Municipal civic rows in Lombardy

Use the publisher's street type with the street name or DESCRIZION.
DENOMINAZI in the access exports can refer to a settlement. Keep the
qualifier when present. Omit invalid CAP values. The row key combines
the view ID and one-based record position in a SHA-256 pinned CSV sorted
by Socrata ID. It is snapshot-specific. Preserve zero numbers and missing
coordinate pairs in the dataset. Require a point for geographic coverage
and a nonzero number for civic indexing. No coordinate is inferred from
an adjacent building or another source.

### Valle Sabbia precedence

Resolve the publisher's municipality names with the reviewed ISTAT code
crosswalk in valle.json. Filter out each municipality already provided by
a dedicated release before writing the shared table. Count records before
filtering, across both ordered CSV pages, to retain original source IDs.
The coverage audit compares projected positions with the generalized
municipal boundaries without moving near-border points.

### Street registers without line geometry

For Brescia, use the existing SDB street and prefix keys with the locality
seat from ISTAT. The source ID combines CODICE_TOPONIMO and the ISTAT
locality key, separated by a colon. Return street match precision and
locality coordinate precision, even when a number is supplied. Leave
civic and reverse point keys empty for these streets. Do not infer a
street midpoint from the municipal seat.

### Source checks for repeated numbers

In the pinned Lodi view, 93 occurs 3,897 times, compared with 35 records
for 92 and 37 for 94. Up to 59 different positions share a street and
number. There is no confirmed publisher definition of a missing-value code.
Withhold 93 from serving only where it is a modal civic number in that
view and municipality. Keep these records in the open table and the full
control panel. Reassess at refresh time. Genuine 93s can lose precision.

### Streets ending in numbers

Write a second SDB key for numeric-ending street names under the existing
civic prefix. This lets one request retrieve both interpretations of a
final numeric token. Prefer a matching civic. Otherwise prefer the full
street name when its normalized tokens match, so a compact subcivic key
cannot supply a different numeric street.

### Mutable WFS exports

GeoServer regenerates archive metadata on download. For the two Romagna
unions, record the raw digest and pin the selected CSV in sources.json.
Use ogr2ogr with the supplied projection and an explicit column list.
Sort by publisher identifier and normalize integral DBF values without
floating point conversion. Collapse repeated IDs only if all retained
fields agree. Conflicts and missing municipalities stop the build.
This preserves different IDs at the same address. Archive checksums can
change while the selected records stay identical. GDAL 3.10.3 produced
the reference projections. Review any changes after a projection upgrade.

### Abbreviated locality types

For a street starting with the explicit component prefix `Loc. `, request
both the literal and expanded `Località` street and civic keys in the same
SDB call. Some registers use the abbreviation themselves. Rank literal
hits first at equal level and postal compatibility, retaining alternatives
for ambiguity reporting. Do not expand words inside a street name.

### Municipality coverage

The SDB municipality rows returned for a name or observed CAP carry optional
coverage information in slot 13. Slot 12 remains reserved for boundary rings.
The builder derives street coverage from the final street set, including
street-only registers. Both literal and expanded locality spellings can occur
in one municipality. For an explicit abbreviated component, skip a spelling
only when absent from that municipality. A civic number can complete an
official locality name only where some locality name contains a digit.

The hints only suppress impossible lookups. They do not add candidates or
change scoring. The reader falls back to regional probes on older rows and
old readers ignore the appended field. Run the key audit after changing
street generation, normalization or municipality codes.

### Block sizing

The Italy configuration uses an 8 KiB maxReadBytes setting. SDB 0.22.0
recursively splits oversized compressed blocks. Adjacent blocks can share
a range and initial metadata can exceed this setting. The smaller blocks
reduce warm transfer and typical decoding CPU at the expense of a larger
cold directory and more range requests on some workloads. Recheck these
tradeoffs after upgrading SDB or adding a large source.

### Municipal civic projections

The Palermo and Parma Parquet tables retain municipal identifiers and
source-specific attributes. The shared point projection uses NomeANNCSU
for Parma. Join NOMEVIA by source and CIVID only after applying all point
filters. A distinct normalized spelling contributes a street, its prefix
and a forward civic key. Both spellings link to the same ID. Only primary
accesses contribute to the reverse grid and point counts.

The municipal coverage export counts eligible observations, groups by
normalized street and civic for the distinct count and uses ISTAT 2021
dwellings and buildings as denominators. Apply the Sardinia crosswalk
before joining on municipality codes. Keep unmatched census or boundary
rows visible. Missing denominators stay null. Ratios are proxies.

### Five-digit civics

Keep a non-zero-leading five-digit token as a civic when it is the only
number in the initial component, follows a word and immediately precedes
a comma. A separate five-digit CAP can still scope the municipality.
Without the separator, prefer the postal reading. Inputs with a missing
civic and a postal code placed before the comma remain ambiguous.

### Explicit locality on an access

When the publisher provides a locality for an access, store an additional
SDB key `d:<municipality>:<road and civic>:<locality>`. Preserve the
boundary between civic and locality. Only probe this key for an explicit
intermediate comma component after a numbered access and before a town.
The ordinary address and reverse rows remain unchanged. The district
key retains the same source ID, coordinates and level as the base civic.
A caller omitting the locality can still receive several possible accesses.
Do not infer a missing district or pick one from the street name.

## Municipal access and street-only data

The three point registers share a projection and feed the existing civic, street and reverse keys. Only Reggio supplies CAP in this group. Its civic display splits at the first slash before indexing. A city-name key for the municipality's own short spelling points to the same ISTAT code and coverage flags. No runtime expansion of other city names is implied.

Genova street keys collapse the range table to unique street identifiers before joining the ISTAT seat. The source ID contains CODVIA followed by the locality ID. A street match returns locality coordinates. Range endpoints never generate a civic key with address precision, a reverse point or an interpolated position.

With an explicit multiword municipality field after a numbered access, a two-letter ending alone cannot identify a town. The same letters are still eligible as a stand-alone town or with their own province. This prevents a failed town lookup from silently promoting a province abbreviation to a distant municipality.

An ordinal sign or a compound number can be part of a commemorative street name. For those forms, send the complete street key in the existing request and preserve the token boundaries of a slash-separated date. An exact civic match still comes first.

## Entrance selection

Preserve the original Trento entrance role in the shared table. Verify
the civic label against its separate number and qualifier, and require
exactly one main door per street and civic label. The main door alone
enters forward, reverse and street calculations. This keeps a property
with many side doors from dominating street positions or candidate lists.
The source feature ordinal is meaningful only within the locked payload.
Messina supplies survey UUIDs without an entrance hierarchy, so preserve
every ID even for repeated labels. The API limit can exclude a candidate
in groups larger than five.

Read district labels from Palermo's localita and Trento's sobborgo.
Only main doors outside the eponymous Trento district get extra keys.
The input must explicitly supply the district between commas. This
preserves the original result for an unqualified number.

The query parser expands P.ZZA to Piazza. Index the expanded form
alongside the publisher's literal street name wherever the prefix occurs.
Use the existing alternate-name path for both the street and the civic
number. Every form retains the same record ID, and the reverse grid
continues to contain one point per access.

## Piemonte locality fallback

For a numbered input with a unique named municipality in Piemonte, consult existing ISTAT locality keys only when the coverage metadata shows localities but no streets. Rural designators such as Cascina or Cantone may form part of a census name. Look up the full name and the name without its designator in the same SDB request. Keep an exact numbered locality ahead of these alternatives.

A Strada can be named after a settlement it leads to. A single matching settlement in the same municipality supplies a candidate position. Report only a municipality match and locality coordinates, retain the original municipal position as an alternative and expose ambiguity even when the caller requests one result. Multiple census hits do not select a destination. Do not infer a destination from Via. This lookup cannot identify a road segment or civic number.
