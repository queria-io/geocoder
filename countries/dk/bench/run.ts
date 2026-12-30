import { open, readFile } from "node:fs/promises";
import { readFileSync, writeFileSync } from "node:fs";
import { chunks } from "../../../worker/bench/csv";
import { forward, type Bucket } from "../src/index";
import { score, type Label } from "./score";
const panel = process.argv[2] ?? "dev";
let rows: Label[] = JSON.parse(readFileSync(".cache/" + panel + ".json", "utf8"));
if (process.env.PILOT)
  rows = rows.filter((x) => ["0101", "0825"].includes(x.local_government_code));
if (process.env.ONLY) rows = rows.filter((x) => x.local_government_code === process.env.ONLY);
const mode = process.env.MODE;
if (mode === "municipality")
  rows.sort((a, b) => a.local_government_code.localeCompare(b.local_government_code));
const files = new Map<string, ReturnType<typeof open>>();
let reads = 0,
  bytes = 0;
const bucket: Bucket = {
  async get(path, opts) {
    const file = "public/sdb/" + path;
    const r = opts?.range;
    const b = r ? new Uint8Array(r.length) : new Uint8Array(await readFile(file));
    if (r) {
      if (!files.has(file)) files.set(file, open(file));
      const n = await (await files.get(file))?.read(b, 0, r.length, r.offset);
      if (n?.bytesRead !== r.length) throw Error("Short range");
    }
    reads++;
    bytes += b.length;
    return {
      async arrayBuffer() {
        return b.buffer;
      },
    };
  },
};
const answers = [];
let inferred = 0;
if (mode === "mixed") rows.sort((a, b) => (a.street < b.street ? -1 : a.street > b.street ? 1 : 0));
const residential = mode === "housing-full" || mode === "housing-base";
if (residential) {
  if (!rows.every((r) => ["detached", "terraced", "farmhouse", "multifamily"].includes(r.pattern)))
    throw Error("Missing housing type");
  rows = rows
    .map((r) => ({ ...r, address: r.street + " " + r.house_number }))
    .sort((a, b) => a.pattern.localeCompare(b.pattern));
}
const groups = residential
  ? [...new Set(rows.map((r) => r.pattern))].map((kind) => rows.filter((r) => r.pattern === kind))
  : mode === "municipality"
    ? [...new Set(rows.map((r) => r.local_government_code))].map((code) =>
        rows.filter((r) => r.local_government_code === code),
      )
    : [rows];
for (const group of groups)
  for (const batch of chunks(group, 25)) {
    const results = await forward(
      bucket,
      batch.map((x) => x.address),
      true,
      5,
      mode === "housing-full"
        ? { housing: batch[0].pattern === "multifamily" ? "multi_family" : "single_family" }
        : mode === "municipality"
          ? { local_government_code: batch[0].local_government_code }
          : mode === "joint" || mode === "mixed"
            ? { scope: "single_municipality" }
            : mode === "reject"
              ? { ambiguity: "reject" }
              : {},
    );
    inferred += results.filter(
      (x) => "municipality_inferred" in x && x.municipality_inferred,
    ).length;
    answers.push(...results.map((x) => x.results));
  }
for (const f of files.values()) await (await f).close();
const stats = score(rows, answers);
writeFileSync(
  ".cache/" + (mode ? mode + "-" : "") + panel + "-metrics.json",
  JSON.stringify({
    reads,
    bytes,
    stats,
    ...(mode === "joint" || mode === "mixed" ? { inferred } : {}),
  }),
);
console.log(reads, bytes, stats.all);
