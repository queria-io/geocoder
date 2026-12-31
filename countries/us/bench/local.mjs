import { rangeProfile } from "./ranges.mjs";
import { roadBands } from "./bands.mjs";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build } from "esbuild";
import {
  readFileSync,
  statSync,
  openSync,
  readSync,
  closeSync,
  readdirSync,
  existsSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
const jp = process.argv[2] === "jp";
const lag = Number(process.argv[3] ?? 100);
const root = jp ? "../../worker/test/fixture-index" : "public/sdb";
const override = jp ? undefined : (process.env.RURAL_REGION ?? process.env.HOLDOUT);
const overrideRoot = process.env.RURAL_REGION ? (process.env.RURAL_ROOT ?? "public/rural") : "public/withheld";
const bands = jp ? undefined : roadBands(root);
const selected = jp
  ? undefined
  : (process.env.REGIONS ??
    readdirSync(root)
      .filter(
        (r) =>
          /^R?[A-Z]{2}$/.test(r) &&
          existsSync(join(root, r, "data/manifest.json")) &&
          r !== "R" + override,
      )
      .join(","));
const regions = bands && !selected.split(",").includes(bands.region)
  ? [selected, bands.region].filter(Boolean).join(",")
  : selected;
const bundle = await build({
  nodePaths: ["../../worker/node_modules"],
  stdin: {
    resolveDir: process.cwd(),
    contents: `
import worker from "./${jp ? "bench/japan.ts" : "src/index.ts"}"
let bucket
export default {fetch(req,env,ctx){
 bucket??={get:async(path,options)=>{
 const range=options?.range
 const res=await env.STORE.fetch("https://local/"+path,{headers:range?{offset:String(range.offset),length:String(range.length)}:{}})
 return res.status===404?null:res
 }}
 return worker.fetch(req,{INDEX:bucket,REGIONS:${JSON.stringify(regions)},DEFER_ROAD_JSON:${JSON.stringify(!jp && process.env.DEFER_ROAD_JSON === "1" ? "1" : undefined)}},ctx)
}}`,
  },
  conditions: ["workerd", "worker"],
  external: ["cloudflare:*", "node:*"],
  bundle: true,
  format: "esm",
  write: false,
});
let reads = 0,
  bytes = 0;
const breakdown = !jp && process.env.PROFILE_REGIONS === "1";
const measureRanges = !jp && process.env.PROFILE_RANGES === "1";
let ranges;
let regional = Object.create(null);
const mf = new Miniflare(
  convertV4MiniflareOptions({
    inspectorPort: process.env.PROFILE ? 0 : undefined,
    port: Number(process.env.PORT ?? 8799),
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
            if (path.includes("..") || path.includes("\\"))
              return new Response(null, { status: 400 });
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
              const file = join(
                override && path.startsWith("/" + override + "/")
                  ? overrideRoot
                  : bands && path.startsWith("/" + bands.region + "/")
                    ? bands.base
                    : !jp && process.env.CATALOG && path.startsWith("/US/")
                      ? process.env.CATALOG
                      : root,
                jp ? path.replace(/^.*\/builds\/[^/]+\//, "") : path,
              );
              let size;
              try {
                size = statSync(file).size;
              } catch {
                return new Response(null, { status: 404 });
              }
              const offset = Number(req.headers.get("offset") ?? 0);
              buf = Buffer.alloc(Number(req.headers.get("length") ?? size));
              const fd = openSync(file, "r");
              try {
                if (readSync(fd, buf, 0, buf.length, offset) !== buf.length)
                  throw Error("Short read");
              } finally {
                closeSync(fd);
              }
            }
            reads++;
            bytes += buf.length;
            ranges?.add(path, Number(req.headers.get("offset") ?? 0), buf.length);
            if (breakdown) {
              const region = path.split("/")[1];
              const total = regional[region] ??= { reads: 0, bytes: 0 };
              total.reads++;
              total.bytes += buf.length;
            }
            await delay(lag);
            return new Response(buf);
          },
        },
      },
    ],
  }),
);
await mf.ready;
if (process.env.PROFILE) {
  // Linux process counters include workerd runtime and inspector overhead.
  // They do not measure billed Worker CPU or isolate memory.
  const ticks = process.platform === "linux" ? Number(execFileSync("getconf", ["CLK_TCK"])) : 0;
  const child =
    ticks &&
    execFileSync("ps", ["--ppid", String(process.pid), "-o", "pid=,comm="], {
      encoding: "utf8",
    }).match(/(\d+)\s+workerd\b/)?.[1];
  function counters() {
    if (!child) return {};
    const fields = readFileSync(`/proc/${child}/stat`, "utf8").split(" ");
    return {
      cpu: ((Number(fields[13]) + Number(fields[14])) * 1000) / ticks,
      processHwmKiB: Number(
        readFileSync(`/proc/${child}/status`, "utf8").match(/VmHWM:\s+(\d+)/)?.[1],
      ),
    };
  }
  const url = await mf.getInspectorURL();
  url.protocol = "http:";
  const targets = await (await fetch(new URL("/json/list", url))).json();
  const target = targets.find((t) => t.title.includes("local")) ?? targets.at(-1);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let id = 0;
  const heap = () =>
    new Promise((resolve) => {
      ws.onmessage = (e) => {
        const msg = JSON.parse(e.data);
        if (msg.id === id)
          resolve({
            heap: msg.result?.usedSize ?? null,
            backing: msg.result?.backingStorageSize ?? null,
          });
      };
      ws.send(JSON.stringify({ method: "Runtime.getHeapUsage", id: ++id }));
    });
  const inputs = JSON.parse(readFileSync(process.env.PROFILE, "utf8")).map((x) => x.address);
  const timings = [];
  const n = Number(process.env.SINGLES ?? 20);
  if (!Number.isInteger(n) || n < 1 || n > inputs.length || inputs.length < 25)
    throw Error("Invalid profile sample");
  for (let i = 0; i < n + 2; i++) {
    reads = bytes = 0;
    if (measureRanges) ranges = rangeProfile();
    if (breakdown) regional = Object.create(null);
    const start = performance.now();
    const batch = i === n + 1;
    const before = counters();
    const res = await mf.dispatchFetch(
      "http://localhost/v1/forward" +
        (batch ? "/batch" : "?" + new URLSearchParams({ address: inputs[Math.max(0, i - 1)] })),
      batch
        ? {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ addresses: inputs.slice(0, 25) }),
          }
        : undefined,
    );
    await res.arrayBuffer();
    const after = counters();
    timings.push({
      i,
      ms: Math.round(performance.now() - start),
      status: res.status,
      reads,
      bytes,
      ...(ranges ? ranges.summary() : {}),
      ...(breakdown ? { regional } : {}),
      ...(await heap()),
      workerdCpuMs: child ? after.cpu - before.cpu : null,
      processHwmKiB: after.processHwmKiB,
    });
  }
  console.log(JSON.stringify(timings));
  ws.close();
  await mf.dispose();
} else
  for (let i = 0; i < 21; i++) {
    reads = bytes = 0;
    const start = performance.now();
    const res = await mf.dispatchFetch("http://localhost/v1/forward?address=Washington%2C%20DC");
    const body = await res.json();
    if (!res.ok || !(jp ? body.n === 2 : body.results.length))
      throw Error("Probe failed " + res.status);
    console.log(i, Math.round(performance.now() - start), reads, bytes);
  }
if (jp || process.env.ONCE) await mf.dispose();
