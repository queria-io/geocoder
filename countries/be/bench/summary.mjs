import { readFileSync } from "node:fs";
const result = {};
for (const engine of ["be", "jp"])
  for (const lag of [0, 100]) {
    const id = engine + "-" + lag;
    const all = JSON.parse(readFileSync(".cache/" + id + ".json"));
    const samples = all.slice(1, -1);
    const avg = (k) => samples.reduce((s, x) => s + x[k], 0) / samples.length;
    const q = (p) =>
      samples.map((v) => v.ms).sort((a, b) => a - b)[
        Math.ceil(samples.length * p) - 1
      ];
    result[id] = {
      n: samples.length,
      errors: all.filter((x) => x.status !== 200).length,
      cold: all[0].ms,
      second: all[1].ms,
      p50: q(0.5),
      p95: q(0.95),
      p99: q(0.99),
      cpu: avg("workerdCpuMs"),
      reads: avg("reads"),
      bytes: avg("bytes"),
      maxSampleHeapAndBacking: Math.max(...all.map((x) => x.heap + x.backing)),
      processHwmKiB: Math.max(...all.map((x) => x.processHwmKiB)),
      last: all.at(-1),
    };
  }
console.log(JSON.stringify(result, null, 2));
