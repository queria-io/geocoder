#!/usr/bin/env bash
# Run the frozen previous search implementation with the current panel reader.
set -euo pipefail
cd "$(dirname "$0")/.."
base=0bbbca1927502f9eefec33997262e4030ea26211
for file in search points road sdb.generated; do
  git show "$base:countries/br/src/$file.ts" > ".cache/$file.ts"
done
sed -e 's#"../src/search"#"./search"#' -e 's#"./score"#"../bench/score"#' -e 's#"./local"#"../bench/local"#' bench/audit.ts > .cache/previous.ts
../../worker/node_modules/.bin/tsx .cache/previous.ts baseline
