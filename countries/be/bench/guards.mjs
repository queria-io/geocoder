// Counterfactual inputs are diagnostics, never new reference coordinates.
import { readFileSync } from "node:fs";
import { forward, lookup } from "./local-index.mjs";
const rows = JSON.parse(readFileSync(".cache/variants-dev.json", "utf8"));
const counts = {};
for (const row of rows) {
  if (!row.kind.startsWith("combined_")) continue;
  const suffix = ", " + row.postcode + " " + row.locality;
  if (!row.address.endsWith(suffix)) throw Error("Unexpected input layout");
  const street = row.address.slice(0, -suffix.length);
  // Explicitly change the first postal digit. The new code may be valid
  // elsewhere, so distinguish other groups from policy violations.
  const other = (Number(row.postcode[0]) % 9) + 1 + row.postcode.slice(1);
  for (const [test, locality] of [
    ["missing", row.locality],
    ["different", "B-" + other + " " + row.locality],
  ]) {
    const stats = (counts[test] ??= {
      n: 0,
      answered: 0,
      otherGroup: 0,
      blockedRuleViolations: 0,
    });
    stats.n++;
    const { results } = await forward(lookup, street + ", " + locality);
    const first = results[0];
    if (first) {
      stats.answered++;
      if (
        first.codes.street_id !== row.street_id ||
        first.codes.municipality_id !== row.municipality ||
        first.codes.postcode !== row.postcode
      )
        stats.otherGroup++;
    }
    if (
      results.some((x) =>
        test === "missing"
          ? x.spelling?.municipality_transposition
          : x.codes.postcode !== other,
      )
    )
      stats.blockedRuleViolations++;
  }
}
console.log(JSON.stringify(counts, null, 2));
if (
  !counts.missing ||
  Object.values(counts).some((x) => x.blockedRuleViolations)
)
  process.exitCode = 1;
