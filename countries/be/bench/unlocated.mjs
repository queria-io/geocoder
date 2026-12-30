// Count coverage, not accuracy. Never save individual queries or guesses.
import { forward, lookup } from "./local-index.mjs";
import { readFileSync } from "node:fs";
const counts = {};
const memo = new Map();
const read = async (keys) => {
  const k = JSON.stringify(keys);
  if (!memo.has(k)) {
    if (memo.size >= 16) memo.delete(memo.keys().next().value);
    memo.set(k, await lookup(keys));
  }
  return memo.get(k);
};
for (const row of JSON.parse(readFileSync(".cache/unlocated.json"))) {
  const { results, ambiguous } = row.address
    ? await forward(read, row.address)
    : { results: [] };
  const first = results[0];
  const group = (counts[row.region_code] ??= { n: 0 });
  group.n++;
  const key = !first
    ? "unanswered"
    : ambiguous
      ? "ambiguous"
      : ["region_code", "municipality_id", "postcode", "street_id"].some(
            (k) => row[k] !== first.codes[k],
          )
        ? "different_group"
        : first.coordinates_level;
  if (key === "different_group" || key === "address_point") {
    const issue =
      key === "different_group"
        ? ["region_code", "municipality_id", "postcode", "street_id"].find(
            (k) => row[k] !== first.codes[k],
          )
        : first.formatted_address
              .toLowerCase()
              .includes(
                " " + row.house_number.toLowerCase() + " " + row.postcode + " ",
              )
          ? "case_equivalent"
          : /\s/.test(row.house_number)
            ? /\s+(?:bus|bo[iî]te|bte|box)\s+.+$/iu.test(row.house_number)
              ? "explicit_unit"
              : "split_number"
            : "other_number";
    const flags = (group.review ??= {});
    flags[issue] = (flags[issue] || 0) + 1;
  }
  group[key] = (group[key] || 0) + 1;
}
console.log(JSON.stringify(counts, null, 2));
