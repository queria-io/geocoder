import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { distanceM } from "../../../worker/src/nearby";
import { direct } from "./direct";
import { comparison } from "./comparison";

const [panel, mode, run] = process.argv.slice(2);
assert(["mv-schools", "roofs-mv"].includes(panel));
assert(["plain", "nozip"].includes(mode));
const data = JSON.parse(readFileSync(".cache/" + panel + ".json", "utf8"));
const file = (tag: string) =>
  ".cache/" + panel + "-" + mode + "-" + tag + ".local";
type RecordHit = { id?: string; d?: number; count: number; house: boolean };
const load = (tag: string): RecordHit[] =>
  JSON.parse(readFileSync(file(tag), "utf8"));
if (run === "report") {
  const summary = (rows: RecordHit[]) => {
    const ds = rows
      .flatMap((x) => (x.d === undefined ? [] : [x.d]))
      .sort((a, b) => a - b);
    return [
      rows.length,
      ds.length,
      rows.filter((x) => x.house).length,
      ...[25, 50, 100].map((t) => ds.filter((d) => d <= t).length),
      ...[0.5, 0.9, 0.95].map((f) => ds[Math.ceil(f * ds.length) - 1] ?? null),
    ];
  };
  console.log(panel, mode, "n answered house <=25 <=50 <=100 median p90 p95");
  for (const tag of ["pre-mv", "full", "spelling", "nominatim"]) {
    const rows = load(tag);
    assert.equal(rows.length, data.length);
    console.log(tag, summary(rows).join(" "));
  }
  // Post-hoc sensitivity only. Mask by directory proximity, never by
  // either engine's output. Keep all unmasked results above.
  if (panel === "roofs-mv") {
    const directory = JSON.parse(
      readFileSync(".cache/mv-schools.json", "utf8"),
    );
    const isolated = data.map((r: any) => {
      const site = directory.find(
        (s: any) =>
          s.street === r.street &&
          s.number === r.number &&
          s.municipality === r.municipality &&
          s.plz === r.plz,
      );
      assert(site);
      return !directory.some(
        (s: any) =>
          s !== site && distanceM(site.lat, site.lon, s.lat, s.lon) <= 300,
      );
    });
    for (const tag of ["full", "spelling", "nominatim"]) {
      console.log(
        "isolated",
        tag,
        summary(load(tag).filter((_, i) => isolated[i])).join(" "),
      );
    }
  }
  for (const [left, right] of [
    ["pre-mv", "full"],
    ["full", "spelling"],
    ["spelling", "nominatim"],
  ]) {
    const a = load(left),
      b = load(right);
    const both = (_: unknown, i: number) =>
      a[i].d !== undefined && b[i].d !== undefined;
    console.log(
      left,
      right,
      "paired",
      summary(a.filter(both)).join(" "),
      "/",
      summary(b.filter(both)).join(" "),
    );
    if (right !== "nominatim") {
      const added = b.filter(
        (x, i) => x.d !== undefined && a[i].d === undefined,
      );
      console.log(
        "lost",
        a.filter((x, i) => x.id && !b[i].id).length,
        "changed",
        a.filter((x, i) => both(x, i) && (x.id !== b[i].id || x.d !== b[i].d))
          .length,
        "added",
        summary(added).join(" "),
        "single >100m",
        added.filter((x) => x.count === 1 && x.d! > 100).length,
      );
    }
  }
} else {
  assert(["pre-mv", "full", "spelling", "nominatim"].includes(run));
  process.env.PANEL = run === "pre-mv" ? run : "full";
  const compare = comparison("nominatim", panel);
  const rows: RecordHit[] = [];
  for (const r of data) {
    const address =
      r.street +
      " " +
      r.number +
      ", " +
      (mode === "plain" ? r.plz + " " : "") +
      r.municipality;
    const request = async () => {
      const res = await direct(
        "http://local/v1/forward?include=codes&limit=5&" +
          (run === "spelling" ? "fallback=spelling&" : "") +
          "address=" +
          encodeURIComponent(address),
        {},
      );
      assert.equal(res.status, 200);
      return res.json();
    };
    const { results } = await (run === "nominatim"
      ? compare(r, address)
      : request());
    const x = results[0];
    rows.push({
      id: x?.source_id,
      count: results.length,
      d: x ? distanceM(r.lat, r.lon, x.latitude, x.longitude) : undefined,
      house: x?.match_level === "house_number",
    });
  }
  writeFileSync(file(run), JSON.stringify(rows), { mode: 0o600 });
}
