import { performance } from "node:perf_hooks";
import { readFileSync } from "node:fs";
const base = "http://127.0.0.1:" + (process.env.PORT ?? 8799) + "/v1/";
const cases = JSON.parse(readFileSync(process.argv[2], "utf8"));
const times = [];
let errors = 0;
for (const { address } of cases.slice(0, 20)) {
  const start = performance.now();
  const res = await fetch(base + "forward?" + new URLSearchParams({ address }));
  await res.arrayBuffer();
  times.push(performance.now() - start);
  if (!res.ok) errors++;
}
const start = performance.now();
const res = await fetch(base + "forward/batch", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ addresses: cases.slice(0, 25).map((x) => x.address) }),
});
await res.arrayBuffer();
times.sort((a, b) => a - b);
console.log({
  n: times.length,
  errors,
  median: times[9],
  p95: times[18],
  batch: performance.now() - start,
  status: res.status,
});
