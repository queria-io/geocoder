// General address coverage only. Do not score distances from conceptual outlines.
import { readFileSync } from "node:fs";
import { forward, store, type Lookup } from "../src/search";
import { bucket } from "./local";
const rows = readFileSync(".cache/kingston.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
const lookup = store(bucket);
const summary: Record<string, Record<string, number>> = {};
const modes: Record<string, Lookup> = {
  full: lookup,
  withoutODA: async (region, keys) =>
    (await lookup(region, keys)).filter(({ key, data }) =>
      key.startsWith("p|")
        ? data[8] === "StatCan NAR 202612"
        : !key.startsWith("a|"),
    ),
  roadsOnly: async (region, keys) =>
    lookup(
      region,
      keys.filter((k) => k.startsWith("r|") || k.startsWith("s|")),
    ),
};
for (const [mode, read] of Object.entries(modes)) {
  for (const row of rows) {
    const { results, ambiguous } = await forward(
      read,
      row.address,
      5,
      false,
      true,
      Number(process.env.RECOVERY ?? 13),
    );
    const result = results[0];
    const key = mode + "/" + row.kind;
    const stats = (summary[key] ??= {
      n: 0,
      answered: 0,
      number: 0,
      cityAndNumber: 0,
      ambiguous: 0,
    });
    stats.n++;
    if (!result) continue;
    stats.answered++;
    if (ambiguous) stats.ambiguous++;
    if (
      result.match_level === "address" &&
      result.matched_address.split(" ")[0] === row.address.split(" ")[0]
    ) {
      stats.number++;
      if (result.city.toLowerCase() === "kingston") stats.cityAndNumber++;
    }
  }
}
console.log(JSON.stringify(summary, null, 2));
