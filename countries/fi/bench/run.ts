import { readFileSync, writeFileSync } from "node:fs";
import { local } from "./store";
import { forward } from "../src/forward";

import { observe, score } from "./score";
const [panel = "dev", mode = "plain", root = "public/sdb"] =
  process.argv.slice(2);
let bytes = 0,
  reads = 0;
const read = local(root, (n) => {
  reads++;
  bytes += n;
});
const data = readFileSync(".cache/" + panel + ".jsonl", "utf8")
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
const external = ["housing", "facility"].includes(panel);
const rows = [];
function summarize(group: ReturnType<typeof observe>[]) {
  const { top, ...metrics } = score(group);
  return external ? metrics : { ...metrics, top };
}
for (const t of data) {
  if (root.endsWith("pilot") && !/^(00|22)/.test(t.postal)) continue;
  const address = [
    mode === "sv" ? t.sv || t.street : t.street,
    t.house,
    mode === "unit" ? "A 12" : "",
    mode === "bare" || mode === "locality" ? "" : t.postal,
    mode === "bare" ? "" : t.locality,
  ]
    .filter(Boolean)
    .join(" ");
  const lookup =
    mode === "omit"
      ? async (keys: string[]) =>
          (await read(keys)).filter((r) => r[6] !== t.region)
      : read;
  const results = (await forward(lookup, address, true, 5, mode === "estimate"))
    .results;
  const observation = observe(t, results);
  if (process.env.AREA_DIAGNOSTIC)
    Object.assign(observation, {
      location: results.length
        ? [results[0].longitude, results[0].latitude]
        : null,
    });
  rows.push({ ...observation, kind: t.kind || "address" });
}
const groups = Object.groupBy(rows, (x) => x.region);
writeFileSync(
  ".cache/" + panel + "-" + mode + ".json",
  JSON.stringify({
    rows,
    regions: Object.fromEntries(
      Object.entries(groups).map(([k, v]) => [k, summarize(v!)]),
    ),
  }),
);
const kinds = Object.groupBy(rows, (x) => x.kind);
console.log(
  JSON.stringify({
    panel,
    mode,
    reads,
    bytes,
    ...summarize(rows),
    ...(external
      ? {
          types: Object.fromEntries(
            Object.entries(kinds).map(([k, g]) => [k, summarize(g!)]),
          ),
        }
      : {}),
  }),
);
