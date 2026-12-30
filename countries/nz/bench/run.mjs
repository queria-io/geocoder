import { readdirSync, readFileSync, writeFileSync, openSync, readSync, closeSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
const [input, out, mode = "node", delay = "0"] = process.argv.slice(2);
const serve = input === "--serve";
const truth = serve ? [] : JSON.parse(readFileSync(input));
const root = resolve(process.env.INDEX_ROOT ?? "public");
const moduleName = resolve(process.env.BUNDLE ?? ".cache/worker.mjs");
let reads = 0,
  bytes = 0,
  active = 0,
  waves = 0;
async function get(path, { range } = {}) {
  let pointer;
  if (process.env.JAPAN) {
    if (path.includes("/current/")) {
      const { revision, sourceVersion } = JSON.parse(readFileSync(root + "/data/manifest.json"));
      pointer = Buffer.from(
        JSON.stringify({
          format: 1,
          versions: [{ revision, sourceVersion, preload: {}, percent: 100 }],
        }),
      );
    }
    path = path.replace(/^v2\/builds\/[^/]+\//, "");
  }
  const file = resolve(root, path);
  if (!file.startsWith(root + "/")) throw Error("Unexpected path");
  reads++;
  if (!active++) waves++;
  try {
    const buf = pointer ?? (range ? Buffer.alloc(range.length) : readFileSync(file));
    if (range) {
      const fd = openSync(file, "r");
      try {
        if (readSync(fd, buf, 0, buf.length, range.offset) !== buf.length)
          throw Error("Short read");
      } finally {
        closeSync(fd);
      }
    }
    bytes += buf.length;
    if (+delay) await wait(+delay);
    return new Response(buf);
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  } finally {
    active--;
  }
}
let call, mf, inspector;
async function inspectHeap(mf) {
  const base = await mf.getInspectorURL();
  base.protocol = "http:";
  const targets = await (await fetch(new URL("/json/list", base))).json();
  const target = targets.find((t) => t.title.includes("local"));
  if (!target) throw Error("Local isolate unavailable");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, fail) => {
    socket.onopen = ok;
    socket.onerror = fail;
  });
  let id = 0;
  return {
    close: () => socket.close(),
    sample: () =>
      new Promise((ok, fail) => {
        const timeout = setTimeout(() => fail(Error("No heap reading")), 5000);
        socket.onmessage = (e) => {
          const data = JSON.parse(e.data);
          if (data.id !== id) return;
          clearTimeout(timeout);
          if (!data.result) return fail(Error("Heap unavailable"));
          ok({ used: data.result.usedSize, backing: data.result.backingStorageSize });
        };
        socket.send(JSON.stringify({ id: ++id, method: "Runtime.getHeapUsage" }));
      }),
  };
}
if (mode === "workerd" || serve) {
  const { Miniflare, convertV4MiniflareOptions } = await import("miniflare");
  const source = readFileSync(moduleName, "utf8");
  const wrapped = source.replace(/export\s*\{\s*(\w+) as default\s*\};/, "const handler=$1;");
  if (source === wrapped) throw Error("Unexpected bundle format");
  mf = new Miniflare(
    convertV4MiniflareOptions({
      inspectorPort: process.env.HEAP ? 0 : undefined,
      ...(serve ? { host: "127.0.0.1", port: Number(process.env.PORT ?? 8787) } : {}),
      workers: [
        {
          name: "local",
          modules: true,
          compatibilityDate: "2026-10-01",
          compatibilityFlags: ["nodejs_compat"],
          script:
            wrapped +
            `\nlet bucket;export default {fetch(req,env,ctx){return handler.fetch(req,{INDEX:bucket??={get:async(key,options)=>{
  const r=await env.STORE.fetch("https://local/"+key,{headers:{opts:JSON.stringify(options??{})}});
  return r.status===404?null:r;
  }}},ctx)}}`,
          serviceBindings: {
            STORE: async (req) =>
              (await get(
                new URL(req.url).pathname.slice(1),
                JSON.parse(req.headers.get("opts")),
              )) ?? new Response(null, { status: 404 }),
          },
        },
      ],
    }),
  );
  const address = await mf.ready;
  if (serve) {
    console.log(address.href);
    await new Promise((done) => {
      process.once("SIGINT", done);
      process.once("SIGTERM", done);
    });
    await mf.dispose();
    process.exit(0);
  }
  if (process.env.HEAP) inspector = await inspectHeap(mf);
  call = (url, options) => mf.dispatchFetch(url, options);
} else {
  const worker = (await import(pathToFileURL(moduleName))).default;
  call = (url, options) => worker.fetch(new Request(url, options), { INDEX: { get } });
}
// Linux child process counters include workerd runtime overhead.
let pid;
function runtime() {
  try {
    pid ??= readdirSync("/proc")
      .filter((id) => /^\d+$/.test(id))
      .find((id) => {
        try {
          return (
            readFileSync("/proc/" + id + "/comm", "utf8").trim() === "workerd" &&
            Number(readFileSync("/proc/" + id + "/status", "utf8").match(/PPid:\s+(\d+)/)[1]) ===
              process.pid
          );
        } catch {
          return false;
        }
      });
    const stat = readFileSync("/proc/" + pid + "/stat", "utf8").split(" ");
    const peak = Number(
      readFileSync("/proc/" + pid + "/status", "utf8").match(/VmHWM:\s+(\d+)/)[1],
    );
    return { ticks: Number(stat[13]) + Number(stat[14]), peak };
  } catch {
    return null;
  }
}
const stats = [],
  output = [];
async function request(path, opts) {
  const before = mf ? runtime() : null;
  const start = performance.now(),
    cpu = process.cpuUsage();
  reads = bytes = waves = 0;
  const response = await call("https://local/v1/" + path, opts);
  const data = await response.json();
  const usage = process.cpuUsage(cpu);
  const after = mf ? runtime() : null;
  stats.push({
    ticks: before && after ? after.ticks - before.ticks : null,
    workerdPeakKiB: after?.peak,
    ms: performance.now() - start,
    reads,
    bytes,
    waves,
    processMs: (usage.user + usage.system) / 1000,
    rss: process.memoryUsage().rss,
    status: response.status,
  });
  if (inspector) stats.at(-1).heap = await inspector.sample();
  if (response.status !== 200) throw Error("Unexpected status " + response.status);
  return data.results;
}
try {
  const size = Number(process.env.BATCH ?? 25);
  for (let i = 0; i < truth.length; i += size) {
    const addresses = truth.slice(i, i + size).map((t) => t.address);
    if (size === 1)
      output.push(await request("forward?limit=5&address=" + encodeURIComponent(addresses[0])));
    else
      output.push(
        ...(
          await request("forward/batch", {
            method: "POST",
            body: JSON.stringify({ addresses, limit: 5 }),
            headers: { "content-type": "application/json" },
          })
        ).map((x) => x.results),
      );
  }
  writeFileSync(out, JSON.stringify(output));
  writeFileSync(out + ".stats", JSON.stringify(stats));
  const { lat, lon, address } = truth[0];
  console.log({
    n: output.length,
    answered: output.filter((a) => a.length).length,
    first: stats[0],
    reverse: (await request("reverse?latitude=" + lat + "&longitude=" + lon)).length,
    autocomplete: (
      await request("autocomplete?address=" + encodeURIComponent(address.split(",")[0]))
    ).length,
  });
} finally {
  inspector?.close();
  await mf?.dispose();
}
