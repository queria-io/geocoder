import { classify } from "./failures.mjs";
import { readFileSync } from "node:fs";
import { report, score, transitions } from "./score.mjs";
import { forward, lookup, reads, bytes } from "./local-index.mjs";
const control = process.argv.includes("--paired")
  ? (await import("../.cache/base.mjs")).forward
  : undefined;
const paired = {
  closer: 0,
  farther: 0,
  gained100: 0,
  lost100: 0,
  gained1km: 0,
  lost1km: 0,
};
const locality = {};
const baseline = [];
const scores = [],
  failures = {};
for (const r of JSON.parse(readFileSync(process.argv[2]))) {
  // The Worker sees no position for this number in any candidate street.
  const masked = async (keys) => {
    const points = await lookup(keys);
    return keys.every((k) => k.startsWith("p"))
      ? points.filter(
          (p) =>
            p.h.toLowerCase() !== r.house.toLowerCase() &&
            !(
              p.y === Math.round(r.latitude * 1e5) &&
              p.x === Math.round(r.longitude * 1e5)
            ),
        )
      : points;
  };
  const store = process.argv.includes("--mask") ? masked : lookup;
  const memo = new Map();
  const read = (keys) => {
    const k = JSON.stringify(keys);
    if (!memo.has(k)) memo.set(k, store(keys));
    return memo.get(k);
  };
  const response = await forward(read, r.address);
  const record = score(r, response.results);
  if (r.cluster && r.street_id && r.locality) {
    const stats = (locality[r.kind] ??= {
      viaAlias: 0,
      ambiguous: 0,
      wrongGroup: 0,
      missing: 0,
      exactGroup: 0,
    });
    const hit = response.results[0];
    if (response.ambiguous) stats.ambiguous++;
    if (hit?.locality_source) stats.viaAlias++;
    if (!hit) stats.missing++;
    else if (
      hit.codes.street_id !== r.street_id ||
      hit.codes.municipality_id !== r.municipality ||
      hit.codes.postcode !== r.postcode ||
      hit.codes.region_code !== r.region
    )
      stats.wrongGroup++;
    else if (hit.match_level === "house_number") stats.exactGroup++;
  }
  if (control) {
    const old = score(r, (await control(read, r.address)).results);
    baseline.push(old);
    if (record.m < old.m) paired.closer++;
    if (record.m > old.m) paired.farther++;
    if (record.m <= 100 && old.m > 100) paired.gained100++;
    if (record.m > 100 && old.m <= 100) paired.lost100++;
    if (record.m <= 1000 && old.m > 1000) paired.gained1km++;
    if (record.m > 1000 && old.m <= 1000) paired.lost1km++;
  }
  const group = classify(r, response, record);
  failures[group] = (failures[group] ?? 0) + 1;
  scores.push(record);
}
console.log(
  JSON.stringify(
    {
      reads,
      bytes,
      failures,
      ...(Object.keys(locality).length ? { locality } : {}),
      ...(control
        ? {
            paired,
            transitions: transitions(baseline, scores),
            baseline: report(baseline),
          }
        : {}),
      ...report(scores),
    },
    null,
    2,
  ),
);
