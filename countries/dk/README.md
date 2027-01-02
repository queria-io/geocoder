# Denmark

Independent Worker entry point for ISO DK. A local build reads the March
2026 Danish register snapshot. See [research](RESEARCH.md),
[design](DESIGN.md), [evaluation](BENCHMARK.md) and [data notices](NOTICE.md).
This is an evaluation build. No hosted service is implied.

## Build

Use Node 24, Python 3.12, curl and a Linux workspace with about 16 GiB RAM.
Keep 13 GiB free before starting. From countries/dk:

```sh
pnpm --dir ../../worker install --frozen-lockfile
npm ci
uv venv --python 3.12 .venv
source .venv/bin/activate
uv pip install -r requirements.txt
bash scripts/build.sh
```

The build verifies the two archives, projects addresses, attaches historical
municipal codes in a separate file, reports coverage and runs SDB 0.22.0.
Run with PILOT and OMIT unset for national output. The Danish distribution
is one compressed file. Interrupted downloads are replaced on retry.
To reuse verified Parquet after an interrupted index build, check the row
totals in .cache/coverage.csv and run `bash scripts/index.sh`. Files under
.cache, .sdb and public are local only. Never publish evaluation inputs.
The public dataset consumes .cache/addresses.parquet directly.
Its source_row is the one-based CSV record after the header, scoped to
source_sha256. A row can be a unit sharing its location with other units.

For a new snapshot, inspect the [source recipe](https://github.com/openaddresses/openaddresses/blob/master/sources/dk/countrywide.json)
and provider terms first. Review the schema, coordinate reference system,
archive digest, expected counts and data notices. Change the pins and
version strings together. Rebuild in a clean working directory. Compare
coverage, review null codes and duplicates, run the tests and evaluate
against fresh holdout properties before replacing a deployed version.

## Local API

The entry point is src/index.ts. Bind INDEX to a bucket exposing the
contents of public/sdb at its root (data/manifest.json and its revision
files). Bind KEYS to the shared key service when authorization is required.
Without it the local harness runs unchecked. No external geocoder runs.
`node bench/local.mjs dk 0` runs a finite workerd smoke test after
`python bench/sample.py`. Use 100 for simulated per-read latency in ms.

|Method|Route|Arguments|
|---|---|---|
|GET|/v1/forward|address, optional include=codes and limit=1..5|
|GET or POST|/v1/forward/batch|1–25 repeated address fields or JSON addresses array. POST options belong in JSON|
|GET|/v1/reverse|latitude and longitude in WGS84, up to 200 m|
|GET|/v1/autocomplete|address with at least two normalized characters, street suggestions only|

For example, the address of the public agency in Copenhagen is
`Sankt Kjelds Plads 11, 2100 København Ø`. Each forward response has
results, candidate_count, ambiguous and postal_code_relaxed. A tie is
ordered deterministically. Review alternatives before accepting a bare
street and number. A house_number match returns address_point coordinates,
at the registered entrance. A parsed floor and door can break otherwise equal
house candidates. When present, `unit_matched` reports whether that exact label
was listed at the entrance. The service never returns the list of units.
Neither a match nor a mismatch establishes occupancy or a separate unit position.
The ambiguity flag and rejection policy still apply to the original tie. An empty list
means no supported match or a withheld tie. Codes include postal_code and local_government_code
from the 2022 overlay, which can be null. A reverse distance is in metres.
Batch results follow the input order. See [limitations](BENCHMARK.md).

Both forward routes accept `ambiguity=reject` to withhold a tied
answer. Check `withheld` and `candidate_count` even with limit=1.
The default `ambiguity=rank` lists tied alternatives. A four-digit
`local_government_code` is a hard filter for the entire request. Use
it only when the municipality is known, including for every batch row.

If a supplied postal code and street match but the number is missing
from that street, a street estimate may be returned. Expect
`match_level=street`, `coordinates_level=street_reference`, an empty
house_number and a reference_house_number identifying the nearby
registered number. Only numeric differences up to two qualify. Require house_number matches for entrance-level work.
Without a town or postal code, an absent number can return references
from several postal districts. Check `ambiguous` and alternative candidates.
Use `ambiguity=reject` to withhold ties. Numeric proximity does not
guarantee geographic proximity. A unique nearby number can also be wrong.
Build a fresh index with the n/ keys and switch it together with the Worker.

Optional private staging requires boto3 plus R2_ENDPOINT, R2_ACCESS_KEY_ID
and R2_SECRET_ACCESS_KEY. Run `python scripts/stage.py` after a validated
build. It first tests a random small object, then verifies a private copy
in geocoder-work/dk/builds under the SDB revision. It does not configure
the Worker or deploy anything. Never bind the private staging bucket to
a public service.

## Attribution

Klimadatastyrelsen, [DAR](https://datafordeler.dk/dataoversigt/danmarks-adresseregister-dar/dar-graphql/)
via OpenAddresses, reprojected and grouped, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Indeholder data fra Styrelsen for Dataforsyning og Effektivisering,
DAGI Kommuneinddeling, 18. marts 2022. Keep the [notices](NOTICE.md).

## Verification

Run `../../worker/node_modules/.bin/tsc -p .` and
`node_modules/.bin/tsx --test bench/*.test.ts`.
Run `bash bench/rebuild.sh` with the national inputs to repeat the
full build from cached archives in a separate directory and compare
coverage and order-independent row fingerprints. It leaves the rebuild
under .cache for inspection. SDB revisions and physical file hashes may
change with parallel row ordering. See [benchmark details](BENCHMARK.md)
for the evaluation commands.

## Lists from one municipality

On GET or POST `/v1/forward/batch`, set `scope=single_municipality`
only if you know that **all** rows belong to one municipality. This is
useful when you do not know its code. Use 2–25 rows, and omit
`local_government_code`. POST accepts the same scope value in JSON.

The service first intersects exact candidate municipalities across all rows.
If one common code remains, each row reports `municipality_inferred=true`
and results are ranked within that municipality. Use `include=codes`
to see the code. On a bare list with no unique intersection, it can test a single
municipality supported by more than half of all rows and strictly more
rows than any other. Every exception must be verified by a registered
reference within two numbers on the same street and in that municipality.
Such a result is still a street estimate. When evidence remains
inconclusive, the flag is false and ordinary independent lookup runs. Supply
`ambiguity=reject` to withhold unresolved ties. A mixed list can share
a spurious common code. Leave scope unset for mixed or unknown lists.

A pair can agree on the wrong municipality even for a local list.
Prefer a verified municipality code when available. On the SAVE stress
panel, one result within 100 m moved over 1 km away in pair mode.

## External building checks

GeoFA building assessments are separate from all search data. From the
DK directory run `python bench/geofa_fetch.py && python bench/geofa.py`
with requests, DuckDB, Shapely 2 and pyproj. This also prepares
`.cache/geofa/assessments.parquet` for a building dataset. Do not serve,
commit or stage the raw files, individual predictions or evaluation rows
as Worker assets. The live source is mutable. A rerun verifies the saved
municipal responses before reuse. For a fresh snapshot preserve the
original .cache/geofa directory separately first. See BENCHMARK.md for
the scope of the check.

Credit [@geodanmark](https://www.geodanmark.dk/home/vejledninger/vilkaar-for-data-anvendelse/)
under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The projection selects fields and rounds EPSG 25832 geometry to two
decimals. No GeoFA data is required at request time.

### Lists from one postal district

For 2–25 addresses known to share a postcode, use batch
`scope=single_postal_code` without `local_government_code`. The postcode
itself can be unknown. Filtering requires one shared code among all
nonempty exact candidate sets. If a row lacks an exact match, filtering
is possible only on lists without town or postcode and requires two
different streets that each uniquely identify that code. Rows without
exact matches keep ordinary ranking. Check `postal_code_inferred` on
each row. A postal district may span
municipalities. A mixed list may produce a confident wrong answer.
Leave scope unset unless you know the list meets this condition.

### Street abbreviations

A result with `street_expanded=true` uses a registered street name
after expanding a leading abbreviation. The exact number including any
letter must match one entrance in the supplied postcode or, for a bare
address, across the entire search area. A direct match, postal street
or nearby street reference takes precedence. Review the expanded name
before use, especially when searching without a postcode.

The same expansion flag covers shortened forms of registered names
longer than 20 characters. These are inferred spellings. Review the
returned full street name. Rebuild the index to enable this fallback.

### Known housing type

For a street and house number without postcode, locality or unit,
optionally pass `housing=single_family` or `housing=multi_family` to
`/v1/forward`. On `/v1/forward/batch` the same option applies to every
row, as a query parameter on GET or a JSON property on POST. Omit the
option if the list is mixed or the type is unknown.

Single-family requests prefer entrances with no supported floor or
door labels. Multi-family requests prefer entrances with such labels.
When present, `housing_preferred` tells you whether a candidate meets
that preference. It does not verify the building type. Missing labels
can mean incomplete data. The hint never filters candidates, clears
`ambiguous` or overrides `ambiguity=reject`. A wrong hint can select
another municipality. Use an actual postal code when available.

For example, a list known to contain only detached houses can use
`housing=single_family`. An address string without a floor is insufficient
evidence on its own. In the [sensitivity test](BENCHMARK.md#sensitivity-to-incorrect-type-information),
misclassifying apartment buildings caused particularly large losses.

### Spaces and punctuation in a street name

Preserve spaces, hyphens and abbreviation dots when available. A bare
street and number can refer to different places whose names differ
only in these marks. The service can use the supplied marks to order
otherwise tied entrances. Removing all marks leaves the prior ordering
in place. Review alternatives whenever `ambiguous` is true.
