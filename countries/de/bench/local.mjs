import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build } from "esbuild";
import { readFileSync, openSync, readSync, closeSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
const [panel = "full", wait = "0", runs = "0"] = process.argv.slice(2);
const jp = panel === "jp";
const root = jp ? "../../worker/test/fixture-index" : "public/" + panel;
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
import app from './${jp ? "bench/japan.ts" : "src/index.ts"}'
let bucket
export default {fetch(req,env,ctx){
 bucket??={get:async(path,o)=>{
 const r=o?.range
 const response=await env.STORE.fetch("https://local/"+path,{headers:r?{offset:String(r.offset),length:String(r.length)}:{}})
 return response.ok?response:null
 }}
 return app.fetch(req,{INDEX:bucket},ctx)
}}`,
  },
  nodePaths: ["../../worker/node_modules"],
  bundle: true,
  conditions: ["worker", "workerd"],
  external: ["cloudflare:*", "node:*"],
  format: "esm",
  write: false,
});
let reads = 0,
  bytes = 0;
function store(req) {
  const path = new URL(req.url).pathname;
  if (jp && path.includes("/current/")) {
    const { revision, sourceVersion } = JSON.parse(
      readFileSync(root + "/data/manifest.json"),
    );
    return Buffer.from(
      JSON.stringify({
        format: 1,
        versions: [{ revision, sourceVersion, preload: {}, percent: 100 }],
      }),
    );
  }
  const file = root + (jp ? path.replace(/^.*\/builds\/[^/]+\//, "/") : path);
  const buf = Buffer.alloc(
    Number(req.headers.get("length") ?? statSync(file).size),
  );
  const fd = openSync(file, "r");
  try {
    if (
      readSync(
        fd,
        buf,
        0,
        buf.length,
        Number(req.headers.get("offset") ?? 0),
      ) !== buf.length
    )
      throw Error("Short read");
  } finally {
    closeSync(fd);
  }
  return buf;
}
const mf = new Miniflare(
  convertV4MiniflareOptions({
    inspectorPort: process.env.HEAP ? 0 : undefined,
    host: "127.0.0.1",
    port: 8799,
    workers: [
      {
        name: "local",
        modules: true,
        script: bundle.outputFiles[0].text,
        compatibilityDate: "2026-10-01",
        compatibilityFlags: ["nodejs_compat"],
        serviceBindings: {
          STORE: async (req) => {
            try {
              const buf = store(req);
              reads++;
              bytes += buf.length;
              if (+wait) await delay(+wait);
              return new Response(buf);
            } catch (e) {
              if (e.code === "ENOENT")
                return new Response(null, { status: 404 });
              throw e;
            }
          },
        },
      },
    ],
  }),
);
await mf.ready;
console.log("ready");
if (+runs) {
  const child = execFileSync(
    "ps",
    ["--ppid", String(process.pid), "-o", "pid=,comm="],
    { encoding: "utf8" },
  ).match(/(\d+)\s+workerd\b/)?.[1];
  function cpu() {
    const r = readFileSync("/proc/" + child + "/stat", "utf8").split(" ");
    return (
      ((+r[13] + +r[14]) * 1000) / Number(execFileSync("getconf", ["CLK_TCK"]))
    );
  }
  let ws, heap;
  if (process.env.HEAP) {
    const url = await mf.getInspectorURL();
    url.protocol = "http:";
    const targets = await (await fetch(new URL("/json/list", url))).json();
    const target =
      targets.find((t) => t.title.includes("local")) ?? targets.at(-1);
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((ok, fail) => {
      ws.onopen = ok;
      ws.onerror = fail;
    });
    let id = 0;
    heap = () =>
      new Promise((ok, fail) => {
        ws.onmessage = (e) => {
          const msg = JSON.parse(e.data);
          if (msg.id !== id) return;
          if (!msg.result) return fail(Error("Heap unavailable"));
          const { usedSize, backingStorageSize } = msg.result;
          ok({ usedSize, backingStorageSize });
        };
        ws.send(JSON.stringify({ method: "Runtime.getHeapUsage", id: ++id }));
      });
  }
  const heapSamples = [],
    requests = [];
  const separator =
    process.env.VARIANT === "marker"
      ? " Nr. "
      : process.env.VARIANT === "joined"
        ? ""
        : " ";
  const registry = !jp && process.env.VARIANT === "registry";
  const recover = registry && process.env.LOCALITY === "1";
  const selected = registry && process.env.RECOVERED === "1";
  const baseline =
    selected && JSON.parse(readFileSync(".cache/registry-dev-base.ids"));
  const found =
    selected && JSON.parse(readFileSync(".cache/registry-dev-final.ids"));
  const mv =
    !jp && ["control-town", "control-both"].includes(process.env.VARIANT);
  const sample = mv
    ? JSON.parse(readFileSync(".cache/mv-cases.json"))
        .filter(([kind]) => kind === process.env.VARIANT)
        .map(([, , , , place, , street, n]) => street + " " + n + ", " + place)
    : jp
      ? []
      : registry
        ? JSON.parse(readFileSync(".cache/registry-dev.json"))
            .filter((_, i) => !selected || (!baseline[i] && found[i]))
            .map(
              ([, city, zip, street, n]) =>
                street + " " + n + ", " + zip + " " + city,
            )
        : JSON.parse(readFileSync(".cache/dev.json")).map(
            (r) => r.street + separator + r.number + ", " + r.municipality,
          );
  const batch = process.env.BATCH;
  const start = cpu(),
    times = [];
  let failed = 0;
  for (let i = 0; i < +runs; i++) {
    const prev = reads,
      volume = bytes;
    const t = performance.now();
    const r = batch
      ? await mf.dispatchFetch("http://localhost/v1/forward/batch", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            ...(recover ? { fallback: "locality" } : {}),
            addresses: sample.slice(i * 25, i * 25 + 25),
          }),
        })
      : await mf.dispatchFetch(
          "http://localhost/v1/forward?address=" +
            encodeURIComponent(sample[Math.max(0, i - 1)] ?? "Berlin") +
            (recover ? "&fallback=locality" : ""),
        );
    const body = await r.json();
    if (!r.ok || (jp ? body.n !== 2 : !body.results?.length)) failed++;
    times.push(performance.now() - t);
    requests.push([reads - prev, bytes - volume]);
    if (heap) heapSamples.push(await heap());
  }
  console.log(
    JSON.stringify({
      panel,
      wait,
      batch,
      failed,
      reads,
      bytes,
      cpu: cpu() - start,
      hwm: readFileSync("/proc/" + child + "/status", "utf8").match(
        /VmHWM:\s+(\d+)/,
      )[1],
      times,
      requests,
      heapSamples,
    }),
  );
  ws?.close();
  await mf.dispose();
}
