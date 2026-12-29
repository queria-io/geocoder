import { readFileSync, writeFileSync } from "node:fs";
import { distanceM } from "../../../worker/src/nearby";
import { chunks } from "../../../worker/bench/csv";
const [panel, mode = "plain", size = "20000"] = process.argv.slice(2);
const data = JSON.parse(
  readFileSync(".cache/" + panel + ".json", "utf8"),
).slice(0, Number(size));
const errors: number[] = [];
let site = 0,
  wrong = 0,
  point = 0,
  municipality = 0;
const ranks = [0, 0, 0],
  levels: Record<string, number> = {};
function query(r: any) {
  const street =
    mode === "abbr" ? r.street.replace(/straße$/i, "str.") : r.street;
  const zip = mode === "nozip" ? "" : (r.plz ?? "");
  return [
    street,
    r.number + ",",
    zip,
    r.municipality,
    mode === "unit" ? ", Wohnung 7" : "",
  ]
    .filter(Boolean)
    .join(" ");
}
const ids = [];
for (const group of chunks<any>(data, 25)) {
  const response = await fetch("http://127.0.0.1:8799/v1/forward/batch", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      addresses: group.map(query),
      ...(process.env.AREA ? { fallback: "area" } : {}),
      include: "codes",
      limit: 5,
    }),
  });
  if (!response.ok) throw Error("batch " + response.status);
  const { results } = await response.json();
  if (results.length !== group.length) throw Error("Incomplete batch");
  for (const [i, r] of group.entries()) {
    const list = results[i].results;
    const hit = list[0];
    ids.push(hit?.source_id ?? null);
    if (!hit) continue;
    errors.push(distanceM(r.lat, r.lon, hit.latitude, hit.longitude));
    levels[hit.coordinates_level] = (levels[hit.coordinates_level] ?? 0) + 1;
    site += Number(hit.match_level === "house_number");
    point += Number(hit.coordinates_level === "building");
    wrong += Number(hit.codes.state !== r.state);
    municipality += Number(
      hit.municipality === r.municipality && hit.codes.state === r.state,
    );
    for (const [j, k] of [1, 3, 5].entries())
      ranks[j] += Number(
        list
          .slice(0, k)
          .some((p: any) => p.source_id === r.state + ":" + r.oid),
      );
  }
}
writeFileSync(".cache/" + panel + "-" + mode + ".ids", JSON.stringify(ids));
errors.sort((a, b) => a - b);
const n = data.length,
  a = errors.length;
const rate = (m: number) => ({
  count: m,
  all: m / n,
  answered: a ? m / a : null,
});
console.log(
  JSON.stringify({
    panel,
    mode,
    n,
    answered: a,
    coverage: a / n,
    levels,
    house: rate(site),
    building: rate(point),
    interpolation: 0,
    municipalityLabel: rate(municipality),
    wrongState: rate(wrong),
    top135: ranks.map(rate),
    p509095: [0.5, 0.9, 0.95].map((f) => errors[Math.ceil(f * a) - 1] ?? null),
    within: Object.fromEntries(
      [10, 25, 50, 100, 250].map((d) => [
        d,
        rate(errors.filter((e) => e <= d).length),
      ]),
    ),
    over1000: rate(errors.filter((e) => e > 1000).length),
  }),
);
