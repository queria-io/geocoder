import {
  openSync,
  closeSync,
  readSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { forward } from "../src/forward";
import { store } from "../src/store";
import { observe, score } from "./score";
const [panel = "dev", mode = "plain", root = "public/sdb"] =
  process.argv.slice(2);
let bytes = 0,
  reads = 0;
const read = store({
  async get(path, options) {
    const file = root + "/" + path;
    const range = options?.range;
    const buf = range ? Buffer.alloc(range.length) : readFileSync(file);
    if (range) {
      const f = openSync(file, "r");
      try {
        if (readSync(f, buf, 0, range.length, range.offset) !== range.length)
          throw Error("Short range");
      } finally {
        closeSync(f);
      }
    }
    reads++;
    bytes += buf.length;
    return {
      async arrayBuffer() {
        return Uint8Array.from(buf).buffer;
      },
    };
  },
});
const data = readFileSync(".cache/" + panel + ".jsonl", "utf8")
  .trim()
  .split("\n")
  .map((s) => JSON.parse(s));
const rows = [];
for (const t of data) {
  if (root.endsWith("pilot") && !/^(00|22)/.test(t.postal)) continue;
  const address = [
    mode === "sv" ? t.sv || t.street : t.street,
    t.house,
    mode === "unit" ? "A 12" : "",
    mode === "bare" ? "" : t.postal,
    mode === "bare" ? "" : t.locality,
  ]
    .filter(Boolean)
    .join(" ");
  rows.push(observe(t, (await forward(read, address, true, 5)).results));
}
const groups = Object.groupBy(rows, (x) => x.region);
writeFileSync(
  ".cache/" + panel + "-" + mode + ".json",
  JSON.stringify({
    rows,
    regions: Object.fromEntries(
      Object.entries(groups).map(([k, v]) => [k, score(v!)]),
    ),
  }),
);
console.log(JSON.stringify({ panel, mode, reads, bytes, ...score(rows) }));
