import { readFileSync } from "node:fs";
import { distanceM } from "../../../worker/src/nearby.ts";
import { score } from "./score.mjs";
const read = path => readFileSync(path,"utf8").trim().split("\n").map(line => JSON.parse(line));
const gold = read(process.argv[2]), predictions = read(process.argv[3]);
const byId = new Map(predictions.map(p => [p.id,p.results]));
if (new Set(gold.map(g => g.id)).size !== gold.length ||
    predictions.length !== gold.length || byId.size !== gold.length)
  throw Error("Unequal or repeated IDs");
const groups = new Map();
for (const g of gold) {
  if (!g.id || !byId.has(g.id)) throw Error("Missing prediction");
  for (const key of ["all","region","type","source","settlement","postcodePresent"]) {
    if (key !== "all" && g[key] == null) throw Error("Missing stratum");
    const name = key === "all" ? key : key + "/" + g[key];
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push({gold:g, results:byId.get(g.id)});
  }
}
console.log(JSON.stringify(Object.fromEntries([...groups].map(([name,rows]) =>
  [name,score(rows,distanceM)])),null,2));
