// Count coverage, not accuracy. Never save individual queries or guesses.
import { forward, lookup } from "./local-index.mjs";
import { readFileSync } from "node:fs";
const control = process.argv.includes("--paired")
  ? (await import("../.cache/base.mjs")).forward
  : undefined;
const changes = {
  gained: 0,
  lost: 0,
  moved: 0,
  changedLevel: 0,
  changedGroup: 0,
};
const counts = {};
const details = {};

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
  if (control && row.address) {
    const old = (await control(read, row.address)).results[0];
    if (!old && first) changes.gained++;
    if (old && !first) changes.lost++;
    if (old && first) {
      if (old.latitude !== first.latitude || old.longitude !== first.longitude)
        changes.moved++;
      if (
        old.coordinates_level !== first.coordinates_level ||
        old.match_level !== first.match_level
      )
        changes.changedLevel++;
      if (JSON.stringify(old.codes) !== JSON.stringify(first.codes))
        changes.changedGroup++;
    }
  }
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
  if (first?.source.anchor_postcode) {
    if (
      key !== "interpolation" ||
      first.source.anchor_postcode === row.postcode ||
      first.source.anchor_address_ids?.length !== 2 ||
      first.match_level !== "street"
    )
      throw Error("Inconsistent cross-postcode estimate");
    details.postal_pairs = (details.postal_pairs ?? 0) + 1;
  }
  if (first?.source.road_section) {
    const label = "road/" + first.source.road_section.method;
    details[label] = (details[label] || 0) + 1;
  }
  if (first?.source.coordinate_sources?.length) {
    const label = "municipal/" + key;
    details[label] = (details[label] || 0) + 1;
  }
  if (
    key === "different_group" ||
    (key === "address_point" && !first.source.coordinate_sources)
  ) {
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
  if (key === "different_group" || key === "unanswered") {
    const known =
      (
        await read([
          "p" +
            [
              row.region_code,
              row.municipality_id,
              row.street_id,
              row.postcode,
            ].join(":"),
        ])
      ).length > 0;
    const form = /^\d+[a-z+_0-9/-]*$/i.test(row.house_number)
      ? "simple"
      : "complex";
    const reason = [
      key,
      known ? "located" : "empty",
      form,
      first?.coordinates_level ?? "none",
    ].join("/");
    details[reason] = (details[reason] || 0) + 1;
  }
  group[key] = (group[key] || 0) + 1;
}
console.log(
  JSON.stringify(
    { ...counts, details, ...(control ? { changes } : {}) },
    null,
    2,
  ),
);
