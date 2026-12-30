import { readFileSync, writeFileSync } from "node:fs";
import { score } from "./score";
const read = (key: string) => JSON.parse(readFileSync(".cache/" + key + ".json", "utf8"));
for (const key of process.argv.slice(2)) {
  const stats = score(read(key), read("photon-" + key));
  writeFileSync(".cache/photon-" + key + "-metrics.json", JSON.stringify({ stats }));
  console.log(key, stats.all.n, stats.all.answered);
}
