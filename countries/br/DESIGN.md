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
