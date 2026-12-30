import {
  readFileSync,
  writeFileSync,
  openSync,
  readSync,
  closeSync,
} from "node:fs";
import { reader, forward, reverse, type Bucket } from "../src/match";
const handles = new Map<string, number>();
const bucket: Bucket = {
  async get(p, opts) {
    const path = (process.env.INDEX_PATH ?? ".cache/index") + "/" + p;
    try {
      if (!opts)
        return {
          async arrayBuffer() {
            return Uint8Array.from(readFileSync(path)).buffer;
          },
        };
      const { length, offset } = opts.range;
      const data = new Uint8Array(length);
      const fd = handles.get(path) ?? openSync(path, "r");
      handles.set(path, fd);
      if (readSync(fd, data, 0, length, offset) !== length)
        throw Error("Short read");
      return {
        async arrayBuffer() {
          return data.buffer;
        },
      };
    } catch (e: any) {
      if (e.code === "ENOENT") return null;
      throw e;
    }
  },
};
const read = reader(bucket);
try {
  for (const name of process.argv.slice(2)) {
    const rows = JSON.parse(readFileSync(".cache/" + name + ".json", "utf8"));
    for (const r of rows) {
      const reply =
        process.env.REVERSE === "1"
          ? await reverse(read, r.lat, r.lon, true, 5)
          : await forward(read, r.address, true, 5);
      r.answers = reply.results;
    }
    writeFileSync(
      ".cache/" +
        (process.env.REVERSE === "1" ? "rev-" : "it-") +
        name +
        ".json",
      JSON.stringify(rows),
    );
    console.log(name, rows.length);
  }
} finally {
  for (const fd of handles.values()) closeSync(fd);
}
