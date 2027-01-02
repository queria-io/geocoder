import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { readFileSync, readdirSync, statSync } from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
const mf = new Miniflare(
  convertV4MiniflareOptions({
    workers: [
      {
        name: "gb",
        modules: true,
        compatibilityDate: "2025-09-01",
        script: readFileSync(process.argv[2] ?? ".cache/worker.mjs", "utf8"),
        r2Buckets: ["INDEX"],
      },
    ],
  }),
);
try {
  const bucket = await mf.getR2Bucket("INDEX");
  for (const path of readdirSync("public/data", { recursive: true })) {
    const file = "public/data/" + path;
    if (statSync(file).isFile()) await bucket.put("gb/data/" + path, readFileSync(file));
  }
  // Optional private performance panel. Do not print queries or responses.
  const privatePanel = process.env.GB_DEV_PANEL;
  const panel = privatePanel
    ? readFileSync(privatePanel, "utf8").trim().split("\n").slice(0, 3000)
        .map((line) => ({ pc: JSON.parse(line).address }))
    : JSON.parse(readFileSync(".cache/panel.json", "utf8"));
  assert(panel.length === 3000);
  const child = execFileSync("ps", ["--ppid", String(process.pid), "-o", "pid=,comm="], {
    encoding: "utf8",
  }).match(/(\d+)\s+workerd\b/)[1];
  const tick = Number(execFileSync("getconf", ["CLK_TCK"]));
  function cpu() {
    const f = readFileSync("/proc/" + child + "/stat", "utf8").split(" ");
    return ((Number(f[13]) + Number(f[14])) * 1000) / tick;
  }
  for (const size of [1, 25]) {
    const t = [],
      before = cpu(),
      n = size === 1 ? 300 : 120;
    for (let i = 0; i < n; i++) {
      const gold = Array.from({ length: size }, (_, j) => panel[((size * i + j) * 1009) % 3000]);
      const start = performance.now();
      const r = await mf.dispatchFetch(
        "http://localhost/v1/forward" + (size === 1 ? "?address=" + encodeURIComponent(gold[0].pc) : "/batch"),
        size === 1
          ? {}
          : {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ addresses: gold.map((x) => x.pc) }),
            },
      );
      assert.equal(r.status, 200);
      const data = await r.json();
      const rows = size === 1 ? [data] : data.results;
      t.push(performance.now() - start);
      assert.equal(rows.length, size);
      for (const [j, row] of rows.entries()) {
        if (privatePanel) {
          assert(row.address === gold[j].pc && Array.isArray(row.results));
          continue;
        }
        const point = row.results[0];
        assert.equal(point.source.record, gold[j].record);
        assert.equal(point.longitude, gold[j].longitude);
        assert.equal(point.latitude, gold[j].latitude);
      }
    }
    const [first, second] = t;
    t.sort((a, b) => a - b);
    console.log(
      JSON.stringify({
        size,
        n,
        first,
        second,
        percentiles: [0.5, 0.95, 0.99].map((p) => t[Math.ceil(n * p) - 1]),
        processCpuMs: (cpu() - before) / n,
      }),
    );
  }
} finally {
  await mf.dispose();
}
