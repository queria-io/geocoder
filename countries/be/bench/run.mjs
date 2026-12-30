import { classify } from "./failures.mjs";
import { build } from "esbuild";
import { readFileSync, openSync, readSync, closeSync } from "node:fs";
import { report, score } from "./score.mjs";
await build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: ".cache/worker.mjs",
});
const { forward, open } = await import("../.cache/worker.mjs");
let reads = 0,
  bytes = 0;
const lookup = await open({
  async get(path, opt) {
    const file = "public/" + path;
    let b;
    if (opt) {
      const { offset, length } = opt.range;
      b = Buffer.alloc(length);
      const fd = openSync(file, "r");
      try {
        if (readSync(fd, b, 0, length, offset) !== length)
          throw Error("Short read");
      } finally {
        closeSync(fd);
      }
    } else b = readFileSync(file);
    bytes += b.length;
    reads++;
    return { arrayBuffer: async () => Uint8Array.from(b).buffer };
  },
});
const scores = [],
  failures = {};
for (const r of JSON.parse(readFileSync(process.argv[2]))) {
  // The Worker sees no position for this number in any candidate street.
  const masked = async (keys) => {
    const points = await lookup(keys);
    return keys.every((k) => k.startsWith("p"))
      ? points.filter(
          (p) =>
            p.h.toLowerCase() !== r.house.toLowerCase() &&
            !(
              p.y === Math.round(r.latitude * 1e5) &&
              p.x === Math.round(r.longitude * 1e5)
            ),
        )
      : points;
  };
  const response = await forward(
    process.argv.includes("--mask") ? masked : lookup,
    r.address,
  );
  const record = score(r, response.results);
  const group = classify(r, response, record);
  failures[group] = (failures[group] ?? 0) + 1;
  scores.push(record);
}
console.log(
  JSON.stringify({ reads, bytes, failures, ...report(scores) }, null, 2),
);
