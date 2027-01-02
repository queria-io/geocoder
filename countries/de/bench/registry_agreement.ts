// Local diagnostics only. Comparator responses never enter site preparation.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { distanceM } from "../../../worker/src/nearby";
import { direct } from "./direct";
import { norm } from "../src/index";

const [tag] = process.argv.slice(2);
const nom = tag === "nominatim";
const zips = new Set(
  "60389 60487 60488 60528 60596 60599 67227 73240 73728 73734 76829 79098 79108 79115".split(
    " ",
  ),
);
const read = (f: string) => JSON.parse(readFileSync(".cache/" + f, "utf8"));
type Site = {
  street: string;
  number: string;
  plz: string;
  municipality: string;
  lat?: number;
  lon?: number;
  group: string;
};
const sites: Site[] = [];
for (const part of ["check", "audit"]) {
  const prefix = "registry-" + part;
  const base = read(prefix + "-base.ids"),
    extended = read(prefix + "-final.ids");
  for (const [i, [, municipality, plz, street, number]] of read(
    prefix + ".json",
  ).entries()) {
    if (zips.has(plz))
      sites.push({
        street,
        number,
        municipality,
        plz,
        group: base[i] ? "original" : extended[i] ? "recovered" : "unanswered",
      });
  }
}
assert.equal(sites.filter((r) => r.group === "recovered").length, 31);
const roofs = read("roofs-ni.json");
for (const municipality of ["Hannover", "Hannvoer", "Hanover"]) {
  for (const r of roofs)
    sites.push({ ...r, municipality, group: municipality });
}
const line = (r: Site) =>
  r.street + " " + r.number + ", " + r.plz + " " + r.municipality;
const digest = createHash("sha256")
  .update(JSON.stringify(sites.map(line)))
  .digest("hex");
type Hit = {
  lat: number;
  lon: number;
  house: boolean;
  road: boolean;
  zip: boolean;
};
const fold = (s: string) => norm(s).replace(/str$/, "strasse");
async function query(r: Site): Promise<Hit[]> {
  const address = line(r);
  if (nom) {
    const params = new URLSearchParams({
      q: address,
      format: "jsonv2",
      limit: "5",
      addressdetails: "1",
      countrycodes: "de",
    });
    const res = await fetch("http://127.0.0.1:18085/search?" + params);
    assert.ok(res.ok);
    return (await res.json()).map((item: any) => {
      const a = item.address;
      return {
        lat: +item.lat,
        lon: +item.lon,
        house: a.house_number?.toLowerCase() === r.number.toLowerCase(),
        road:
          fold(a.road ?? a.pedestrian ?? a.residential ?? "") ===
          fold(r.street),
        zip: a.postcode === r.plz,
      };
    });
  }
  const res = await direct(
    "http://local/v1/forward?limit=5&include=codes&address=" +
      encodeURIComponent(address) +
      (tag === "strict" ? "" : "&fallback=locality"),
    {},
  );
  assert.ok(res.ok);
  return (await res.json()).results.map((h: any) => ({
    lat: h.latitude,
    lon: h.longitude,
    house: h.match_level === "house_number",
    road: h.match_level === "house_number",
    zip: h.codes.postal_code === r.plz,
  }));
}
function distances(d: number[]) {
  d.sort((a, b) => a - b);
  return {
    n: d.length,
    within100: d.filter((v) => v <= 100).length,
    over1000: d.filter((v) => v > 1000).length,
    median: d[Math.ceil(d.length / 2) - 1] ?? null,
    p95: d[Math.ceil(0.95 * d.length) - 1] ?? null,
  };
}
const file = "agree-" + tag + "-" + digest + ".local";
const results: Hit[][] = nom && existsSync(".cache/" + file) ? read(file) : [];
if (!results.length) {
  for (const r of sites) results.push(await query(r));
  writeFileSync(".cache/" + file, JSON.stringify(results), { mode: 0o600 });
}
assert.equal(results.length, sites.length);
const summary: Record<string, unknown> = {};
for (const group of new Set(["registry", ...sites.map((x) => x.group)])) {
  const indices = sites.flatMap((r, i) =>
    (group === "registry" ? r.lat == null : r.group === group) ? [i] : [],
  );
  const hits = indices.flatMap((i) => results[i].slice(0, 1));
  const near = indices.flatMap((i) =>
    sites[i].lat == null
      ? []
      : results[i]
          .slice(0, 1)
          .map((h) => distanceM(h.lat, h.lon, sites[i].lat!, sites[i].lon!)),
  );
  summary[group] = {
    n: indices.length,
    answered: hits.length,
    matchingNumber: hits.filter((h) => h.house).length,
    roadAndNumber: hits.filter((h) => h.house && h.road).length,
    postcode: hits.filter((h) => h.zip).length,
    roof: sites[indices[0]].lat == null ? undefined : distances(near),
  };
}
if (nom) {
  const de: Hit[][] = read("agree-locality-" + digest + ".local");
  for (const group of ["registry", "original", "recovered"]) {
    const pair = sites.flatMap((s, i) =>
      s.lat == null &&
      (group === "registry" || group === s.group) &&
      de[i][0] &&
      results[i][0]
        ? [[de[i][0], results[i][0]]]
        : [],
    );
    const diff = ([a, b]: Hit[]) => distanceM(a.lat, a.lon, b.lat, b.lon);
    summary[group + "Separation"] = {
      both: distances(pair.map(diff)),
      matchingNumbers: distances(
        pair.filter(([a, b]) => a.house && b.house).map(diff),
      ),
    };
  }
}
console.log(JSON.stringify({ tag, digest, summary }, null, 2));
