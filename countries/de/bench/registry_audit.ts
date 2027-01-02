// Postal geometry is shared lookup evidence and cannot measure building accuracy.
import { readFileSync } from "node:fs";
import { direct } from "./direct";
import { distanceM } from "../../../worker/src/nearby";
import assert from "node:assert/strict";

async function search(address: string, recover = false) {
  const res = await direct(
    "http://local/v1/forward?limit=20&include=codes&address=" +
      encodeURIComponent(address) +
      (recover ? "&fallback=locality" : ""),
    {},
  );
  assert.equal(res.status, 200);
  return (await res.json()).results;
}
const gaps: number[] = [];
let noCode = 0;
for (const split of ["check", "audit"]) {
  const file = ".cache/registry-" + split;
  const load = (ext: string) => JSON.parse(readFileSync(file + ext, "utf8"));
  const before = load("-base.ids"),
    after = load("-final.ids");
  const data = load(".json");
  for (const [i, [state, city, zip, street, n]] of data.entries()) {
    if (before[i] || !after[i]) continue;
    const addr = street + " " + n + ", " + zip + " " + city;
    assert.equal((await search(addr)).length, 0);
    const hits = await search(addr, true);
    assert.equal(hits.length, 1);
    const hit = hits[0];
    assert.ok(hit.locality_variant && !hit.locality_matched);
    assert.ok(hit.source_id === after[i] && hit.codes.state === state);
    if (!hit.codes.postal_code) noCode++;
    else assert.equal(hit.codes.postal_code, zip);
    const postal = hit.postal_evidence;
    const center = (await search(zip + " " + postal.locality)).find(
      (x: any) => x.source_id === postal.source_id,
    );
    assert.ok(center && center.codes.state === state);
    gaps.push(
      distanceM(hit.latitude, hit.longitude, center.latitude, center.longitude),
    );
  }
}
gaps.sort((a, b) => a - b);
console.log(
  JSON.stringify({
    n: gaps.length,
    noCode,
    above10km: gaps.filter((d) => d > 10000).length,
    above20km: gaps.filter((d) => d > 20000).length,
    postalDistanceM: [0.5, 0.9, 0.95, 1].map(
      (p) => gaps[Math.ceil(gaps.length * p) - 1],
    ),
  }),
);
