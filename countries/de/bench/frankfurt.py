"""Local comparator only. Clip the BBBike extract before the address import."""

import hashlib
import sys
from pathlib import Path

import osmium

source = Path(sys.argv[1])
with source.open("rb") as f:
    assert (
        hashlib.file_digest(f, "sha256").hexdigest()
        == "22d5d17ebaa2753206772b4a904b3b1b5547f6b6e3c84b4b4ddb59f2a7efbfd0"
    )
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
        if point.valid() and 8.647 < point.lon < 8.72 and 50.095 < point.lat < 50.135:
            out.add(feature)
