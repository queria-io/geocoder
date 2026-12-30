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
