import { build } from "esbuild";
import { readFileSync, openSync, readSync, closeSync } from "node:fs";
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
export { forward, lookup, reads, bytes };
