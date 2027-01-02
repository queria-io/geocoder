import { readFileSync } from "node:fs";
import { forward as before } from "../.cache/v1";
import { forward } from "../src/index";
import { distanceM } from "../../../worker/src/nearby";
function bucket(dir: string) {
  const buffer = new Map<string, Buffer>();
  return {
    async get(k: string, o?: any) {
      if (!buffer.has(k)) buffer.set(k, readFileSync(dir + "/" + k));
      const b = buffer.get(k)!;
      const r = o?.range;
      return {
        async arrayBuffer() {
          return new Uint8Array(r ? b.subarray(r.offset, r.offset + r.length) : b).buffer;
        },
      };
    },
  };
}
const v1 = bucket(".cache/sdb-v1"),
  v2 = bucket("public/sdb");
for (const panel of process.argv.slice(2)) {
  const rows = JSON.parse(readFileSync(".cache/" + panel + ".json", "utf8"));
  const counts: Record<string, number> = {};
  for (let i = 0; i < rows.length; i += 25) {
    const batch = rows.slice(i, i + 25),
      q = batch.map((x: any) => x.address);
    const a = await before(v1, q, true),
      b = await forward(v2, q, true);
    batch.forEach((r: any, j: number) => {
      const bin = (x: any) => {
        if (!x) return "missing";
        const d = distanceM(r.latitude, r.longitude, x.latitude, x.longitude);
        return d <= 100 ? "near" : d > 1000 ? "far" : "middle";
      };
      const k = r.pattern + "/" + bin(a[j].results[0]) + "-" + bin(b[j].results[0]);
      counts[k] = (counts[k] ?? 0) + 1;
    });
  }
  console.log(panel, JSON.stringify(counts));
}
