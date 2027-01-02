import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { comparison } from "./comparison";
import { direct } from "./direct";
import { mapLimit } from "../../../worker/src/limit";
import { chunks } from "../../../worker/bench/csv";
import { createHash } from "node:crypto";
const [panel, mode, system] = process.argv.slice(2);
assert(["homes-mv", "mv-schools"].includes(panel));
assert(["plain", "nozip", "short"].includes(mode));
assert(["de", "nominatim", "spelling"].includes(system));
const data = JSON.parse(readFileSync(".cache/" + panel + ".json", "utf8"));
const input = data.map(
  (r: any) =>
    r.street +
    " " +
    r.number +
    ", " +
    (mode === "nozip" ? "" : r.plz + " ") +
    (mode === "short" ? r.municipality.split("/")[0] : r.municipality),
);
const compare = comparison("nominatim", panel);
const points = [];
let i = 0;
for (const addresses of chunks<string>(input, 25)) {
  const offset = i;
  const query = async () => {
    const res = await direct("http://local/v1/forward/batch", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        addresses,
        limit: 5,
        include: "codes",
        ...(system === "spelling" ? { fallback: "spelling" } : {}),
      }),
    });
    assert.equal(res.status, 200);
    return (await res.json()).results;
  };
  const batch =
    system === "nominatim"
      ? await mapLimit(
          addresses.map((q, j) => ({ q, j })),
          3,
          ({ q, j }) => compare(data[offset + j], q),
        )
      : await query();
  assert.equal(batch.length, addresses.length);
  for (const r of batch) {
    const h = r.results[0];
    points.push(
      h ? [h.longitude, h.latitude, h.match_level === "house_number"] : null,
    );
    i++;
  }
}
const digest = createHash("sha256").update(JSON.stringify(input)).digest("hex");
writeFileSync(
  ".cache/" + [panel, mode, system].join("-") + ".points",
  JSON.stringify({ digest, points }),
  { mode: 0o600 },
);
