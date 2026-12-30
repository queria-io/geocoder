import { readFileSync, writeFileSync } from "node:fs";
import { direct } from "./direct";
import { chunks } from "../../../worker/bench/csv";
const [panel, tag] = process.argv.slice(2);
const file = ".cache/registry-" + panel;
const data = JSON.parse(readFileSync(file + ".json", "utf8"));
const methods: Record<string, number> = {};
const ids: (string | null)[] = [];
const byState: Record<string, number[]> = {};
for (const batch of chunks<string[]>(data, 25)) {
  const addresses = batch.map(
    ([, city, z, s, n]) => s + " " + n + ", " + z + " " + city,
  );
  const res = await direct("http://local/v1/forward/batch", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      addresses,
      ...(tag === "base" ? {} : { fallback: "locality" }),
      include: "codes",
      limit: 5,
    }),
  });
  if (!res.ok) throw Error("Batch " + res.status);
  const { results } = await res.json();
  if (results.length !== batch.length) throw Error("short batch");
  batch.forEach(([st], i) => {
    const x = results[i],
      h = x.results[0];
    if (h?.locality_variant)
      methods[h.locality_variant] = (methods[h.locality_variant] ?? 0) + 1;
    ids.push(h?.source_id ?? null);
    for (const key of [st, "total"]) {
      const a = (byState[key] ??= [0, 0, 0, 0, 0, 0]);
      a[0]++;
      if (!h) continue;
      a[1] += Number(h.match_level === "house_number");
      a[2] += Number(h.codes.state !== st);
      a[3] += Number(x.ambiguous);
      a[4] += Number(!!h.codes.postal_code);
      a[5] += Number(!!h.locality_variant);
    }
  });
}
writeFileSync(file + "-" + tag + ".ids", JSON.stringify(ids));
console.log(JSON.stringify({ panel, tag, byState, methods }, null, 2));
