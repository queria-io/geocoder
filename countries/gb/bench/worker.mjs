import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build } from "esbuild";
import { open } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";

const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
    import app from "./src/index.ts";
    export default {fetch(request, env, ctx) {
      const INDEX = {async get(key, options) {
        const r = await env.FILES.fetch("http://files/" + key, {headers: options?.range});
        if (!r.ok) throw Error("Index read failed: " + key);
        return r;
      }};
      return app.fetch(request, {INDEX}, ctx);
    }};
  `,
  },
  bundle: true,
  format: "esm",
  write: false,
  platform: "browser",
});
let delay = 0,
  calls = 0,
  bytes = 0,
  stages = 0,
  active = 0;
const mf = new Miniflare(
  convertV4MiniflareOptions({
    workers: [
      {
        name: "gb",
        modules: true,
        script: bundle.outputFiles[0].text,
        compatibilityDate: "2025-09-01",
        serviceBindings: {
          FILES: async (req) => {
            if (!active++) stages++;
            calls++;
            const path = new URL(req.url).pathname;
            assert(path.startsWith("/gb/data/"), path);
            const fd = await open("public/" + path.slice(4));
            try {
              if (delay) await sleep(delay);
              const data = req.headers.has("length")
                ? Buffer.alloc(Number(req.headers.get("length")))
                : await fd.readFile();
              if (req.headers.has("length")) {
                const { bytesRead } = await fd.read(
                  data,
                  0,
                  data.length,
                  Number(req.headers.get("offset")),
                );
                assert.equal(bytesRead, data.length);
              }
              bytes += data.length;
              return new Response(data);
            } finally {
              await fd.close();
              active--;
            }
          },
        },
      },
    ],
  }),
);
async function request(path, body, status = 200) {
  const r = await mf.dispatchFetch(
    "http://localhost/v1/" + path,
    body
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const data = await r.json();
  assert.equal(r.status, status, JSON.stringify(data.error));
  return data.results;
}
try {
  await mf.ready;
  const child = execFileSync("ps", ["--ppid", String(process.pid), "-o", "pid=,comm="], {
    encoding: "utf8",
  }).match(/(\d+)\s+workerd\b/)?.[1];
  const ticks = Number(execFileSync("getconf", ["CLK_TCK"]));
  function cpu() {
    if (!child) return null;
    const fields = readFileSync("/proc/" + child + "/stat", "utf8").split(" ");
    return ((Number(fields[13]) + Number(fields[14])) * 1000) / ticks;
  }
  const samples = ["SW1A2AA", "CF991SN", "EH991SP"];
  for (delay of [0, 100]) {
    const times = [],
      before = cpu();
    const n = delay ? 12 : 90;
    calls = bytes = stages = 0;
    for (let i = 0; i < n; i++) {
      const code = samples[i % samples.length],
        start = performance.now();
      const [result] = await request("forward?include=codes&address=" + code);
      assert.equal(result?.codes.postcode.replace(" ", ""), code);
      assert.equal(result.coordinates_level, "postcode");
      times.push(performance.now() - start);
    }
    const [first, second] = times;
    times.sort((a, b) => a - b);
    const q = (p) => times[Math.ceil(n * p) - 1];
    console.log({
      delay,
      cpuMs: child ? (cpu() - before) / n : null,
      n,
      first,
      second,
      p50: q(0.5),
      p95: q(0.95),
      p99: q(0.99),
      calls: calls / n,
      bytes: bytes / n,
      stages: stages / n,
    });
  }
  delay = 0;
  const [unit] = await request("forward?address=SW1A2AA");
  const near = await request("reverse?latitude=" + unit.latitude + "&longitude=" + unit.longitude);
  assert.equal(near[0].distance, 0);
  for (const center of JSON.parse(readFileSync(".cache/dense.json", "utf8"))) {
    const dense = await request(
      "reverse?latitude=" + center.latitude + "&longitude=" + center.longitude,
    );
    assert.equal(dense.length, 5);
    assert(dense.every((r, i) => r.distance <= 500 && (!i || dense[i - 1].distance <= r.distance)));
  }
  assert.equal((await request("autocomplete?address=SW1&limit=3")).length, 3);
  const addresses = Array.from({ length: 25 }, (_, i) => samples[i % 3]);
  const start = performance.now();
  const batch = await request("forward/batch", { addresses });
  assert.deepEqual(
    batch.map((x) => x.address),
    addresses,
  );
  assert(batch.every((x) => x.results.length === 1));
  console.log({ batch25ms: performance.now() - start });
  const before = cpu();
  for (let i = 0; i < 10; i++) await request("forward/batch", { addresses });
  if (child)
    console.log({
      batchCpuMs: (cpu() - before) / 10,
      processPeakKiB: Number(
        readFileSync("/proc/" + child + "/status", "utf8").match(/VmHWM:\s+(\d+)/)[1],
      ),
    });
  assert.equal((await request("forward?address=CF991SN,Cymru")).length, 1);
  assert.deepEqual(await request("forward?address=CF991SN,Scotland"), []);
  await request("forward/batch", { addresses: [] }, 400);
  await request("forward?address=X&extra=1", null, 400);
  assert.deepEqual(await request("forward?address=BT11AA"), []);
} finally {
  await mf.dispose();
}
