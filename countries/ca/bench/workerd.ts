import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build } from "esbuild";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { bucket, stats } from "./local";
import { setTimeout as wait } from "node:timers/promises";
const [count = "25", latency = "0", region = "MB", dataset = "variants"] =
  process.argv.slice(2);
const jp = region === "JP";
const inputs = jp
  ? Array(200).fill("fixture")
  : readFileSync(".cache/" + dataset + ".jsonl", "utf8")
      .trim()
      .split("\n")
      .map((s) => JSON.parse(s))
      .filter((t) => t.region === region)
      .map((t) => t.address);
if (inputs.length < 25) throw Error("Need 25 inputs");
await build({
  nodePaths: ["../../worker/node_modules"],
  entryPoints: [jp ? "bench/japan.ts" : "bench/bridge.ts"],
  format: "esm",
  conditions: ["workerd", "worker"],
  external: ["cloudflare:*", "node:*"],
  bundle: true,
  outfile: ".cache/bridge.mjs",
});
let active = 0,
  stages = 0;
const mf = new Miniflare(
  convertV4MiniflareOptions({
    inspectorPort: 0,
    workers: [
      {
        name: "ca",
        modules: true,
        scriptPath: ".cache/bridge.mjs",
        compatibilityFlags: ["nodejs_compat"],
        compatibilityDate: "2026-01-01",
        serviceBindings: {
          FILES: async (req) => {
            const url = new URL(req.url);
            if (!active++) stages++;
            if (jp && url.pathname.includes("/current/")) {
              const { revision, sourceVersion } = JSON.parse(
                readFileSync(
                  "../../worker/test/fixture-index/data/manifest.json",
                  "utf8",
                ),
              );
              const value = JSON.stringify({
                format: 1,
                versions: [
                  { revision, sourceVersion, preload: {}, percent: 100 },
                ],
              });
              stats.reads++;
              stats.bytes += value.length;
              if (+latency) await wait(+latency);
              active--;
              return new Response(value);
            }
            if (jp)
              url.pathname = url.pathname.replace(/^.*?\/builds\/[^/]+\//, "/");
            const result = await bucket.get(
              url.pathname.slice(1),
              url.search
                ? {
                    range: {
                      offset: Number(url.searchParams.get("o")),
                      length: Number(url.searchParams.get("n")),
                    },
                  }
                : undefined,
            );
            if (+latency) await wait(+latency);
            active--;
            return new Response(await result!.arrayBuffer());
          },
        },
      },
    ],
  }),
);
function usage() {
  const children = readdirSync("/proc").filter((id) => /^\d+$/.test(id));
  for (const id of children) {
    try {
      const stat = readFileSync("/proc/" + id + "/stat", "utf8").split(" ");
      if (+stat[3] !== process.pid || stat[1] !== "(workerd)") continue;
      const kb = Number(
        readFileSync("/proc/" + id + "/status", "utf8").match(
          /VmHWM:\s+(\d+)/,
        )?.[1],
      );
      return { ms: (+stat[13] + +stat[14]) * 10, kb };
    } catch {}
  }
  return { ms: NaN, kb: NaN };
}
const times = [];
try {
  await mf.ready;
  const inspector = await mf.getInspectorURL();
  inspector.protocol = "http:";
  const targets = await (await fetch(new URL("/json/list", inspector))).json();
  const target =
    targets.find((t: { title: string }) => t.title.endsWith(":ca")) ??
    targets.at(-1);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  const heap = (id: number) =>
    new Promise<{ heap: number; backing: number }>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(Error("Inspector timeout")),
        5000,
      );
      ws.onmessage = (event) => {
        const msg = JSON.parse(String(event.data));
        if (msg.id !== id) return;
        clearTimeout(timeout);
        resolve({
          heap: msg.result.usedSize,
          backing: msg.result.backingStorageSize ?? 0,
        });
      };
      ws.send(JSON.stringify({ id, method: "Runtime.getHeapUsage" }));
    });
  for (let i = 0; i <= +count; i++) {
    const batch = i === +count;
    if (jp && batch) break;
    stats.reads = stats.bytes = stages = 0;
    const before = usage(),
      start = performance.now();
    const response = batch
      ? await mf.dispatchFetch("https://local/v1/forward/batch", {
          method: "POST",
          body: JSON.stringify({ addresses: inputs.slice(0, 25) }),
          headers: { "content-type": "application/json" },
        })
      : await mf.dispatchFetch(
          "https://local/v1/forward?address=" +
            encodeURIComponent(inputs[Math.max(0, i - 1)]),
        );
    const body = (await response.json()) as { results: unknown[] };
    const elapsed = performance.now() - start,
      after = usage();
    times.push({
      ...(await heap(i + 1)),
      batch,
      elapsed,
      cpu: after.ms - before.ms,
      peakKB: after.kb,
      stages,
      ...stats,
      status: response.status,
      results: body.results?.length,
    });
  }
  ws.close();
  writeFileSync(
    ".cache/perf-" + region + "-" + latency + ".json",
    JSON.stringify(times, null, 2),
  );
  console.log(times[0], times[1], times.at(-1));
  if (times.some((t) => t.status !== 200)) throw Error("Request failed");
} finally {
  await mf.dispose();
}
