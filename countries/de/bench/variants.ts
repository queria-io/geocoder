// Use identical points across spelling variants. Never print an input line.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { direct } from "./direct";
import { distanceM } from "../../../worker/src/nearby";
import { chunks } from "../../../worker/bench/csv";
const [panel, tag] = process.argv.slice(2);
const load = (file: string) =>
  JSON.parse(readFileSync(".cache/" + file + ".json", "utf8"));
const control = panel === "controls";
const data = control
  ? [
      "dev",
      "check",
      "bb",
      ..."NW NI RP HH HE TH MV SN BY".split(" ").map((s) => s + "-control"),
    ].flatMap((f) => load(f).slice(0, 100))
  : load("front-new-" + panel);
const modes = control
  ? ["plain", "joined", "marker", "prefix"]
  : ["plain", "joined", "marker"];
const rows = [];
for (const mode of process.env.MARKER_ONLY ? ["marker"] : modes) {
  const samples = mode === "prefix" ? data.filter((r: any) => r.plz) : data;
  const keys: string[] = [];
  const digest = createHash("sha256");
  const errors: number[] = [];
  let correct = 0,
    wrongState = 0,
    number = 0;
  for (const batch of chunks<any>(samples, 25)) {
    const addresses = batch.map(
      (r) =>
        r.street +
        (mode === "joined" ? "" : mode === "marker" ? " Nr. " : " ") +
        r.number +
        ", " +
        (r.plz ? (mode === "prefix" ? "DE-" : "") + r.plz + " " : "") +
        r.municipality,
    );
    digest.update(JSON.stringify(addresses));
    const response = await direct("http://local/v1/forward/batch", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        addresses,
        limit: 5,
        include: "codes",
        ...(!control ? { fallback: "street" } : {}),
      }),
    });
    if (!response.ok) throw Error("unexpected status " + response.status);
    const { results } = await response.json();
    if (results.length !== batch.length) throw Error("short batch");
    batch.forEach((r, i) => {
      const hit = results[i].results[0];
      keys.push(hit?.source_id ?? null);
      if (!hit) return;
      correct += Number(hit.source_id === r.state + ":" + r.oid);
      wrongState += Number(hit.codes.state !== r.state);
      number += Number(hit.match_level === "house_number");
      errors.push(distanceM(r.lat, r.lon, hit.latitude, hit.longitude));
    });
  }
  errors.sort((a, b) => a - b);
  const cleaned = JSON.stringify(keys);
  writeFileSync(
    ".cache/variant-" + [panel, tag, mode].join("-") + ".ids",
    cleaned,
  );
  rows.push({
    mode,
    n: samples.length,
    input: digest.digest("hex"),
    answers: errors.length,
    number,
    correctId: control ? correct : null,
    wrongState,
    within100: errors.filter((e) => e <= 100).length,
    over1000: errors.filter((e) => e > 1000).length,
    median: errors[Math.ceil(errors.length / 2) - 1] ?? null,
    output: createHash("sha256").update(cleaned).digest("hex"),
  });
}
console.log(JSON.stringify({ panel, tag, rows }, null, 2));
