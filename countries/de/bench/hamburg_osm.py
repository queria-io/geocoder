"""Local comparator only. Retain boundary relations and back references."""

import hashlib
import sys
from pathlib import Path

import osmium

source = Path(sys.argv[1])
area = sys.argv[3] if len(sys.argv) > 3 else "HH"
sha, west, east, south, north = {
    "HH": (
        "14ad2055abe4b3779b7244c18eccf7634e877d6bf983c9a3aae306f6bcee63ce",
        9.72,
        10.34,
        53.41,
        53.75,
    ),
    "NI": (
        "6ddfe393e0044d24f50dbd9e87ffa81bbb0d25db371074642705e337116c3dcd",
        9.675,
        9.775,
        52.325,
        52.425,
    ),
}[area]
with source.open("rb") as f:
    assert hashlib.file_digest(f, "sha256").hexdigest() == sha
# Keep the entire city boundary and postal relations, and retain nearby ways.
with osmium.BackReferenceWriter(sys.argv[2], source, relation_depth=1) as out:
    features = (
        osmium.FileProcessor(source)
        .with_locations()
        .with_filter(
            osmium.filter.KeyFilter(
                "addr:housenumber",
                "addr:interpolation",
                "highway",
                "place",
                "boundary",
                "building",
                "railway",
                "amenity",
                "shop",
            )
        )
    )
    for feature in features:
        if feature.is_relation():
            if feature.tags.get("boundary") in ("administrative", "postal_code"):
                out.add(feature)
            continue
        if feature.is_way() and not len(feature.nodes):
            continue
        point = feature.location if feature.is_node() else feature.nodes[0].location
        if point.valid() and west < point.lon < east and south < point.lat < north:
            out.add(feature)
