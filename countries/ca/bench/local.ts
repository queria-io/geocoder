import {
  openSync,
  readSync,
  closeSync,
  statSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { forward, store, regions, type Bucket } from "../src/search";
import { row, report } from "./score";
export const stats = { reads: 0, bytes: 0 };
export const bucket: Bucket = {
  async get(path, opts) {
    if (!/^[A-Za-z0-9./_-]+$/.test(path) || path.includes(".."))
      throw Error("Unsafe path");
    const name =
      (process.argv[4] === "JP"
        ? "../../worker/test/fixture-index/"
        : "public/") + path;
    const size = opts?.range.length ?? statSync(name).size;
    const buffer = new ArrayBuffer(size);
    const fd = openSync(name, "r");
    try {
      if (
        readSync(
          fd,
          new Uint8Array(buffer),
          0,
          size,
          opts?.range.offset ?? 0,
        ) !== size
      )
        throw Error("Short read");
    } finally {
      closeSync(fd);
    }
    stats.reads++;
    stats.bytes += size;
    return { arrayBuffer: async () => buffer };
  },
};
if (process.argv[1].endsWith("/local.ts")) {
  const [name = "dev", n = "1000", filter = regions.join(","), tag = name] =
    process.argv.slice(2);
  const inputs = readFileSync(".cache/" + name + ".jsonl", "utf8")
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s))
    .filter((t) => filter.split(",").includes(t.region))
    .slice(0, Number(n));
  const results = [];
  const start = performance.now(),
    cpu = process.cpuUsage();
  let read = store(bucket, process.env.REGISTER !== "0");
  for (const t of inputs) {
    if (results.length % 250 === 0)
      read = store(bucket, process.env.REGISTER !== "0");
    const { results: hits } = await forward(
      process.env.ROADS_ONLY === "1"
        ? (region, keys) =>
            read(
              region,
              keys.filter((k) => k.startsWith("r|") || k.startsWith("s|")),
            )
        : read,
      t.address,
      5,
      false,
      process.env.ORDINAL !== "0",
      Number(process.env.RECOVERY ?? 15),
    );
    results.push(row(t, hits));
  }
  const summary = {
    ...report(results),
    stats: {
      ...stats,
      ms: performance.now() - start,
      cpu: process.cpuUsage(cpu),
      rss: process.resourceUsage().maxRSS,
    },
  };
  writeFileSync(".cache/" + tag + ".json", JSON.stringify(summary, null, 2));
  writeFileSync(
    ".cache/" + tag + ".rows",
    results.map((r) => JSON.stringify(r)).join("\n"),
  );
  console.log(summary.all, summary.stats);
}
