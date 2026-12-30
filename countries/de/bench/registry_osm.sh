#!/usr/bin/env bash
# Comparator only. Inputs are five original BBBike city PBFs.
set -euo pipefail
src=$(realpath "$1")
hannover=$(realpath "$3")
echo "8eb308965fd744d5d7af84af635be335c0b9677fc32110a38b56869e55835098  $hannover" | sha256sum -c -
dest=$(realpath -m "$2")
mkdir -p "$dest"
cd "$dest"
clip() {
  local city=$1 extent=$2 hash=$3
  echo "$hash  $src/$city.osm.pbf" | sha256sum -c -
  osmium extract -b "$extent" -s complete_ways "$src/$city.osm.pbf" -o "$city-box.osm.pbf"
  osmium tags-filter "$city-box.osm.pbf" nwr/addr:housenumber w/addr:interpolation w/highway nwr/place r/boundary=administrative,postal_code -o "$city-sites.osm.pbf"
}
clip Karlsruhe 8.04,49.145,8.20,49.26 4661c9610be4aad86e44a45653f8eb3b6f746696ca51d3d1494ce08577d7a8cf
clip Mannheim 8.28,49.49,8.42,49.60 283c8bfc39d6244ab445089ddd0bab94bf1b4979668bc7e836235c6a7b191ba1
clip Freiburg 7.74,47.94,7.92,48.11 411667f2aec2182f43a7f394266e387cf9b625a92ca76d4b354d5fefeabda2c7
clip Stuttgart 9.24,48.62,9.45,48.79 83da3c94741b5b925ecc76fabc39480e6ff1b80f15cf503ce4d4df8b64555f1f
clip Frankfurt 8.54,50.035,8.79,50.19 22d5d17ebaa2753206772b4a904b3b1b5547f6b6e3c84b4b4ddb59f2a7efbfd0
cp "$hannover" Hannover-sites.osm.pbf
osmium merge Frankfurt-sites.osm.pbf Freiburg-sites.osm.pbf Hannover-sites.osm.pbf Karlsruhe-sites.osm.pbf Mannheim-sites.osm.pbf Stuttgart-sites.osm.pbf -o combined.osm.pbf
sha256sum combined.osm.pbf
chmod 644 combined.osm.pbf
