import { readFileSync, writeFileSync } from "node:fs";
import { forward, reader } from "../src/match";
const panel = process.argv[2] ?? "dev";
const pilot = process.env.REGIONS?.split(",");
const root = pilot || panel === "omitted" ? "pilot" : "index";
const files = new Map<string, Buffer>();
const read = reader({
  async get(path, opt) {
    let file = files.get(path);
    if (!file) {
      file = readFileSync(".cache/" + root + "/" + path);
      files.set(path, file);
    }
    const r = opt?.range;
    const data = r ? file.subarray(r.offset, r.offset + r.length) : file;
    return {
      async arrayBuffer() {
        return Uint8Array.from(data).buffer;
      },
    };
  },
});
const inputs = JSON.parse(
  readFileSync(".cache/" + panel + ".json", "utf8"),
).filter((x: any) => !pilot || pilot.includes(x.ine_mun.slice(0, 2)));
const rows = [];
for (const { address, id } of inputs) {
  const { results } = await forward(read, address, true, 5);
  rows.push({ id, results });
}
console.log(
  panel,
  rows.length,
  rows.filter((x) => x.results.length).length,
  rows.filter((x) => x.results[0]?.match_level === "number").length,
);
if (!pilot)
  writeFileSync(".cache/" + panel + "-output.json", JSON.stringify(rows));
