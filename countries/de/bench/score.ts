import { comparison } from "./comparison";
import { mapLimit } from "../../../worker/src/limit";
import { direct } from "./direct";
import { readFileSync, writeFileSync } from "node:fs";
import { distanceM } from "../../../worker/src/nearby";
import { chunks } from "../../../worker/bench/csv";
const [panel, mode = "plain", size = "50000"] = process.argv.slice(2);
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
  if (mode === "district")
    return street + " " + r.number + ", " + r.municipality + "-" + r.district;
  if (mode === "first") return r.number + " " + street + ", " + r.municipality;
  return [
    street,
    r.number + ",",
    zip,
    mode === "postal-town" ? r.locality : r.municipality,
    mode === "unit" ? ", Wohnung 7" : "",
  ]
    .filter(Boolean)
    .join(" ");
}
let stateAmbiguous = 0,
  wrongFlagged = 0;
const ids = [];
const close: number[] = [];
const near = [0, 0, 0];
const system = process.env.COMPARE;
const school = panel === "schools-ni" || panel === "roofs-ni";
let cityOnly = 0,
  knownState = 0;
const replay =
  school &&
  (panel === "roofs-ni" || process.env.REPLAY === "1") &&
  system === "nominatim";
const cacheFile = ".cache/schools-ni-" + mode + "-nominatim.local";
const saved = new Map<string, any>(
  replay ? JSON.parse(readFileSync(cacheFile, "utf8")) : [],
);
const other = system ? comparison(system, panel) : null;
async function compare(row: any) {
  const address = query(row);
  if (replay) {
    if (!saved.has(address)) throw Error("Missing comparison input");
    return saved.get(address);
  }
  const result = await other!(row, address);
  if (!replay && panel === "schools-ni" && system === "nominatim")
    saved.set(address, result);
  return result;
}
async function local(group: any[]) {
  const response = await (process.env.HTTP ? fetch : direct)(
    "http://127.0.0.1:8799/v1/forward/batch",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        addresses: group.map(query),
        ...(process.env.DE_STATE ? { state: process.env.DE_STATE } : {}),
        ...(process.env.SPELLING
          ? { fallback: "spelling" }
          : process.env.STREET
            ? { fallback: "street" }
            : process.env.AREA
              ? { fallback: "area" }
              : {}),
        include: "codes",
        limit: 5,
      }),
    },
  );
  if (!response.ok) throw Error("batch " + response.status);
  const { results } = await response.json();
  return results;
}
for (const group of chunks<any>(data, 25)) {
  const results = other
    ? await mapLimit(group, 3, compare)
    : await local(group);
  if (results.length !== group.length) throw Error("Incomplete batch");
  for (const [i, r] of group.entries()) {
    const list = results[i].results;
    for (const [j, k] of [1, 3, 5].entries()) {
      near[j] += Number(
        list
          .slice(0, k)
          .some(
            (p: any) => distanceM(r.lat, r.lon, p.latitude, p.longitude) <= 100,
          ),
      );
    }
    const hit = list[0];
    close.push(
      Number(
        !!hit && distanceM(r.lat, r.lon, hit.latitude, hit.longitude) <= 100,
      ),
    );
    ids.push(hit?.source_id ?? null);
    if (!hit) continue;
    errors.push(distanceM(r.lat, r.lon, hit.latitude, hit.longitude));
    levels[hit.coordinates_level] = (levels[hit.coordinates_level] ?? 0) + 1;
    site += Number(hit.match_level === "house_number");
    point += Number(hit.coordinates_level === "building");
    wrong += Number(Boolean(hit.codes.state) && hit.codes.state !== r.state);
    stateAmbiguous += Number(!!results[i].state_ambiguous);
    wrongFlagged += Number(
      !!results[i].state_ambiguous &&
        !!hit.codes.state &&
        hit.codes.state !== r.state,
    );
    if (school) {
      cityOnly += Number(
        hit.municipality?.replace(/, Landeshauptstadt$/, "") === r.municipality,
      );
      knownState += Number(Boolean(hit.codes.state));
    }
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
if (!replay && panel === "schools-ni" && system === "nominatim")
  writeFileSync(cacheFile, JSON.stringify([...saved]), { mode: 0o600 });
const suffix =
  !system && process.env.DE_STATE ? "-" + process.env.DE_STATE : "";
if (panel.startsWith("front-")) {
  writeFileSync(
    ".cache/" + panel + "-" + mode + "-" + (system ?? "de") + suffix + ".hits",
    JSON.stringify(close),
  );
}
if (!system)
  writeFileSync(
    ".cache/" + panel + "-" + mode + suffix + ".ids",
    JSON.stringify(ids),
  );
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
    system: system ?? "de",
    ...(!system && process.env.DE_STATE ? { state: process.env.DE_STATE } : {}),
    panel,
    mode,
    n,
    answered: a,
    coverage: a / n,
    levels,
    house: rate(site),
    building: system === "nominatim" ? null : rate(point),
    interpolation: system === "nominatim" ? null : (levels.interpolated ?? 0),
    municipalityLabel: rate(municipality),
    ...(school
      ? { cityOnly: rate(cityOnly), knownState: rate(knownState) }
      : {}),
    wrongState: rate(wrong),
    stateAmbiguous: rate(stateAmbiguous),
    wrongFlagged: rate(wrongFlagged),
    within100Top135: near.map(rate),
    top135:
      panel.startsWith("sl-") ||
      panel.startsWith("front-") ||
      panel === "schools-ni" ||
      panel === "roofs-ni" ||
      system
        ? null
        : ranks.map(rate),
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
