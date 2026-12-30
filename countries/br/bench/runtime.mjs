import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build } from "esbuild";
import { openSync, closeSync, readSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { sampleHeap } from "./heap.mjs";
import { createHash } from "node:crypto";
const measure = process.env.BR_HEAP === "1";
const mode = process.argv[2],
  jp = mode === "jp",
  lag = Number(process.argv[3]),
  n = Number(process.argv[4] ?? 30);
const root = jp
  ? "../../worker/test/fixture-index"
  : process.env.BR_PREVIOUS === "1"
    ? ".cache/base/original"
    : "public";
const bundle = await build({
  nodePaths: ["../../worker/node_modules"],
  stdin: {
    resolveDir: process.cwd(),
    contents: `
import app from "./${jp ? "bench/japan.ts" : "src/index.ts"}"
let bucket
export default {fetch(req,env,ctx){
 bucket??={get:(file,options)=>env.STORE.fetch("https://local/"+file,{headers:options?.range?{start:String(options.range.offset),size:String(options.range.length)}:{}})}
 return app.fetch(req,{INDEX:bucket},ctx)
}}`,
  },
  conditions: ["workerd", "worker"],
  external: ["cloudflare:*", "node:*"],
  bundle: true,
  format: "esm",
  write: false,
});
let reads = 0,
  bytes = 0,
  active = 0,
  waves = 0;
const mf = new Miniflare(
  convertV4MiniflareOptions({
    port: 0,
    ...(measure ? { inspectorPort: 0 } : {}),
    workers: [
      {
        name: "local",
        modules: true,
        script: bundle.outputFiles[0].text,
        compatibilityDate: "2026-10-01",
        compatibilityFlags: ["nodejs_compat"],
        serviceBindings: {
          STORE: async (req) => {
            const path = new URL(req.url).pathname;
            let buf;
            if (jp && path.includes("/current/")) {
              const { revision, sourceVersion } = JSON.parse(
                readFileSync(root + "/data/manifest.json"),
              );
              buf = Buffer.from(
                JSON.stringify({
                  format: 1,
                  versions: [{ revision, sourceVersion, preload: {}, percent: 100 }],
                }),
              );
            } else {
              const file = jp
                ? path.replace(/^.*\/builds\/[^/]+\//, "/").replace(/^\/v2\//, "/")
                : path;
              const start = Number(req.headers.get("start"));
              if (req.headers.has("size")) {
                const fd = openSync(root + file, "r");
                try {
                  buf = Buffer.alloc(Number(req.headers.get("size")));
                  if (readSync(fd, buf, 0, buf.length, start) !== buf.length)
                    throw Error("Short read");
                } finally {
                  closeSync(fd);
                }
              } else buf = readFileSync(root + file);
            }
            reads++;
            bytes += buf.length;
            if (!active++) waves++;
            if (lag) await wait(lag);
            active--;
            return new Response(buf);
          },
        },
      },
    ],
  }),
);
try {
  await mf.ready;
  if (mode === "discovery") {
    for (const route of [
      "autocomplete?address=Sao%20Pau",
      "reverse?latitude=-23.627&longitude=-46.635",
    ]) {
      const response = await mf.dispatchFetch("http://local/v1/" + route);
      if (!response.ok || !(await response.json()).results.length) throw Error("Discovery failed");
    }
    console.log("Discovery passed");
    process.exitCode = 0;
  }
  const pid = execFileSync("ps", ["--ppid", String(process.pid), "-o", "pid=,comm="], {
    encoding: "utf8",
  }).match(/(\d+)\s+workerd\b/)?.[1];
  const ticks = Number(execFileSync("getconf", ["CLK_TCK"]));
  function cpu() {
    if (!pid) return NaN;
    const stat = readFileSync("/proc/" + pid + "/stat", "utf8").split(" ");
    return ((Number(stat[13]) + Number(stat[14])) * 1000) / ticks;
  }
  const finish = measure ? await sampleHeap(mf) : null;
  const digest = createHash("sha256");
  const before = cpu(),
    times = [];
  let errors = 0,
    misses = 0;
  const cluster = mode.startsWith("cluster");
  const mixed = mode === "mixed-batch";
  const batch = mode === "batch" || mode.endsWith("-batch");
  const inputs = readFileSync(
    mode.startsWith("interval")
      ? ".cache/intervals.jsonl"
      : mode.startsWith("variant")
        ? ".cache/variants.jsonl"
        : cluster
          ? ".cache/cluster-test.jsonl"
          : mixed
            ? ".cache/national.jsonl"
            : mode.startsWith("district")
              ? ".cache/sp/dev.jsonl"
              : mode.startsWith("point")
                ? ".cache/rio/dev.jsonl"
                : ".cache/dev.jsonl",
    "utf8",
  )
    .trim()
    .split("\n")
    .map((x) => JSON.parse(x))
    .filter((x) => !mode.startsWith("district") || x.district)
    .map((x) =>
      cluster
        ? [
            x.k.split("|")[2],
            "S/N",
            x.locality,
            x.k.split("|")[1] + " - " + x.state,
            x.postal,
          ].join(", ")
        : mixed
          ? [x.logradouro, x.numero, x.municipio + " - " + x.state, x.cep].join(", ")
          : mode.startsWith("district")
            ? x.address.replace(
                /, São Paulo - SP$/,
                () =>
                  (mode.startsWith("district-unit") ? ", Apto 25" : "") +
                  ", " +
                  x.district +
                  ", São Paulo - SP",
              )
            : x.address,
    );
  for (let i = 0; i < n; i++) {
    const start = performance.now(),
      j = i < 2 ? 0 : (i * 37) % inputs.length;
    const resp = batch
      ? await mf.dispatchFetch("http://local/v1/forward/batch", {
          method: "POST",
          body: JSON.stringify({
            addresses: Array.from(
              { length: 25 },
              (_, k) => inputs[(j + k * (mixed ? 223 : 1)) % inputs.length],
            ),
          }),
        })
      : await mf.dispatchFetch("http://local/v1/forward?address=" + encodeURIComponent(inputs[j]));
    const body = await resp.json();
    if (!resp.ok || !(jp ? body.n : Array.isArray(body.results))) errors++;
    else if (batch) {
      if (body.results.length !== 25) errors++;
      misses += body.results.filter((row) => !row.results.length).length;
    } else if (!jp && !body.results.length) misses++;
    digest.update(JSON.stringify(jp ? body.n : body.results));
    times.push(performance.now() - start);
  }
  const ms = (cpu() - before) / n;
  const sorted = times.toSorted((a, b) => a - b),
    q = (x) => sorted[Math.ceil(n * x) - 1];
  console.log(
    JSON.stringify({
      mode,
      heap: finish?.(),
      response_hash: digest.digest("hex"),
      n,
      lag,
      errors,
      misses,
      first: times[0],
      second: times[1],
      p50: q(0.5),
      p95: q(0.95),
      p99: q(0.99),
      reads: reads / n,
      bytes: bytes / n,
      waves: waves / n,
      process_cpu_ms: ms,
      process_hwm_kib: pid
        ? Number(readFileSync("/proc/" + pid + "/status", "utf8").match(/VmHWM:\s+(\d+)/)[1])
        : null,
    }),
  );
} finally {
  await mf.dispose();
}
