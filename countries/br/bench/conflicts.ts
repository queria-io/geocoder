/** Development-only audit. Emit counts, never addresses or coordinates. */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { distanceM } from "../../../worker/src/nearby";
import { bucket } from "./local";
import { open, forward, norm } from "../src/search";

const raw = readFileSync(".cache/rio/bairro-dev.jsonl", "utf8");
if (
  createHash("sha256").update(raw).digest("hex") !==
  "511e9b8b8592a826dc2eccc135c13bdfae77f6145119f8fc314051f4acc45dd2"
)
  throw Error("Split changed");
const db = open(bucket),
  groups = await db("clusters");
const summary: Record<string, { count: number; near: number; far: number; recoverable: number }> =
  {};
for (const line of raw.trim().split("\n")) {
  const ref = JSON.parse(line);
  const address = ref.address.replace(
    /, Rio de Janeiro - RJ$/,
    () => ", " + ref.district + ", Rio de Janeiro - RJ",
  );
  const response = await forward(db, address, true, 5);
  const [p, ...rest] = response.results;
  if (!p || !("formatted_address" in p) || !p.codes?.postal_code) continue;
  const check = async (candidate: typeof p) => {
    const key = "RJ|RIO DE JANEIRO|" + candidate.formatted_address.split(",")[0];
    const rows: [string | null, string][] = (await groups.entries.lookup.many([key])).flatMap(
      ({ v }) => JSON.parse(v),
    );
    const same = rows.filter((r) => r[1] === candidate.codes?.postal_code);
    const district = norm(ref.district);
    if (same.some((r) => r[0] === district)) return "consistent";
    if (rows.some((r) => r[0] === district)) return "other CEP";
    return same.some((r) => r[0]) ? "other district" : "unknown";
  };
  const category = await check(p);
  const name = category + (response.ambiguous ? " multiple" : " single");
  const g = (summary[name] ??= { count: 0, near: 0, far: 0, recoverable: 0 });
  const distance = (r: { latitude: number; longitude: number }) =>
    distanceM(r.latitude, r.longitude, ref.latitude, ref.longitude);
  g.count++;
  if (distance(p) <= 100) g.near++;
  if (distance(p) > 1000) {
    g.far++;
    for (const alt of rest) {
      if (
        "formatted_address" in alt &&
        distance(alt) <= 100 &&
        (await check(alt)) === "consistent"
      ) {
        g.recoverable++;
        break;
      }
    }
  }
}
console.log(JSON.stringify(summary, null, 2));
