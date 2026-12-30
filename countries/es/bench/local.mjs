import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build } from "esbuild";
import { readFileSync, statSync, openSync, readSync, closeSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
const jp = process.argv[2] === "jp";
const lag = Number(process.argv[3] ?? 100);
const root = jp ? "../../worker/test/fixture-index" : ".cache/index";
const bundle = await build({
  nodePaths: ["node_modules"],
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
 return worker.fetch(req,{INDEX:bucket},ctx)
}}`,
  },
  conditions: ["workerd", "worker"],
  external: ["cloudflare:*", "node:*"],
  bundle: true,
  format: "esm",
  write: false,
});
let active = 0,
  waves = 0;
let reads = 0,
  bytes = 0;
const mf = new Miniflare(
  convertV4MiniflareOptions({
    inspectorPort: process.env.PROFILE ? 0 : undefined,
    host: "127.0.0.1",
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
                  versions: [
                    { revision, sourceVersion, preload: {}, percent: 100 },
                  ],
                }),
              );
            } else {
              const file = join(
                !jp && process.env.OMITTED && !path.startsWith("/ine/")
                  ? ".cache/pilot"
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
            if (active++ === 0) waves++;
            await delay(lag);
            active--;
            return new Response(buf);
          },
        },
      },
    ],
  }),
);
await mf.ready;
if (process.env.SERVE) {
  console.log("Listening on loopback", await mf.ready);
} else if (process.env.PROFILE) {
  // Linux process counters include workerd runtime and inspector overhead.
  // They do not measure billed Worker CPU or isolate memory.
  const ticks =
    process.platform === "linux"
      ? Number(execFileSync("getconf", ["CLK_TCK"]))
      : 0;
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
        readFileSync(`/proc/${child}/status`, "utf8").match(
          /VmHWM:\s+(\d+)/,
        )?.[1],
      ),
    };
  }
  const url = await mf.getInspectorURL();
  url.protocol = "http:";
  const targets = await (await fetch(new URL("/json/list", url))).json();
  const target =
    targets.find((t) => t.title.includes("local")) ?? targets.at(-1);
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
  const panel = JSON.parse(readFileSync(process.env.PROFILE, "utf8")).map(
    (x) => x.address,
  );
  const timings = [];
  const n = Number(process.env.SINGLES ?? 20);
  const inputs = Array.from(
    { length: Math.max(n, 25) },
    (_, i) => panel[Math.floor((i * panel.length) / Math.max(n, 25))],
  );
  if (!Number.isInteger(n) || n < 1 || n > panel.length || panel.length < 25)
    throw Error("Invalid profile sample");
  for (let i = 0; i < n + 2; i++) {
    reads = bytes = waves = 0;
    const start = performance.now();
    const batch = i === n + 1;
    const before = counters();
    const res = await mf.dispatchFetch(
      "http://localhost/v1/forward" +
        (batch
          ? "/batch"
          : "?" + new URLSearchParams({ address: inputs[Math.max(0, i - 1)] })),
      batch
        ? {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ addresses: inputs.slice(0, 25) }),
          }
        : undefined,
    );
    const data = await res.json();
    if (
      !jp &&
      (!Array.isArray(data.results) || (batch && data.results.length !== 25))
    )
      throw Error("Invalid response");
    const after = counters();
    timings.push({
      i,
      ms: Math.round(performance.now() - start),
      status: res.status,
      waves,
      reads,
      bytes,
      ...(await heap()),
      workerdCpuMs: child ? after.cpu - before.cpu : null,
      processHwmKiB: after.processHwmKiB,
    });
  }
  console.log(JSON.stringify(timings));
  ws.close();
  await mf.dispose();
} else {
  try {
    const schema = await (
      await mf.dispatchFetch("http://localhost/openapi.json")
    ).json();
    if (Object.keys(schema.paths).length !== 4)
      throw Error("Missing API paths");
    const query = encodeURIComponent("Plaza de Cibeles 1, 28014 Madrid");
    const post = await mf.dispatchFetch("http://localhost/v1/forward/batch", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        addresses: [decodeURIComponent(query), "Apartado de Correos 0"],
      }),
    });
    const payload = await post.json();
    if (
      !payload.results?.[0]?.results?.length ||
      payload.results[1].results.length
    )
      throw Error("Batch order or PO box");
    for (const [route, status] of [
      ["/forward?address=" + query + "&include=codes", 200],
      ["/forward/batch?address=" + query + "&address=" + query, 200],
      ["/reverse?latitude=40.4193&longitude=-3.6931", 200],
      ["/autocomplete?address=Plaza%20Cib%2028014", 200],
      ["/forward", 400],
      ["/reverse?latitude=91&longitude=0", 400],
      ["/forward?address=x&limit=0", 400],
    ]) {
      const response = await mf.dispatchFetch("http://localhost/v1" + route);
      const body = await response.json();
      console.log(route.split("?")[0], response.status, body.results?.length);
      if (
        response.status !== status ||
        (status === 200 && !body.results?.length)
      )
        throw Error("Route check failed");
    }
  } finally {
    await mf.dispose();
  }
}
