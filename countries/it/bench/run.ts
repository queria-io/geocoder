import {
  readFileSync,
  writeFileSync,
  openSync,
  readSync,
  closeSync,
} from "node:fs";
import { reader, forward, type Bucket } from "../src/match";
const bucket: Bucket = {
  async get(p, opts) {
    const path = ".cache/index/" + p;
    try {
      if (!opts) return new Response(readFileSync(path));
      const { length, offset } = opts.range;
      const data = Buffer.alloc(length);
      const fd = openSync(path, "r");
      try {
        if (readSync(fd, data, 0, length, offset) !== length)
          throw Error("Short read");
      } finally {
        closeSync(fd);
      }
      return new Response(data);
    } catch (e: any) {
      if (e.code === "ENOENT") return null;
      throw e;
    }
  },
};
const read = reader(bucket);
for (const name of process.argv.slice(2)) {
  const rows = JSON.parse(readFileSync(".cache/" + name + ".json", "utf8"));
  for (const r of rows)
    r.answers = (await forward(read, r.address, true, 5)).results;
  writeFileSync(".cache/it-" + name + ".json", JSON.stringify(rows));
  console.log(name, rows.length);
}
