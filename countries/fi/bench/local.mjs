import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build } from "esbuild";
import { readFileSync, statSync, openSync, readSync, closeSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
const jp = process.argv[2] === "jp";
const lag = Number(process.argv[3] ?? 100);
const root = jp
  ? "../../worker/test/fixture-index"
  : process.env.ROOT ||
    (process.env.RYHTI_DIRECT === "1" ? "public/ryhti-direct" : "public/sdb");
const version = process.env.RYHTI_DIRECT === "1" ? "2026-12-30" : "2026-09-30";
const inspect = process.env.NO_INSPECTOR !== "1";
const bundle = await build({
  nodePaths: ["../../worker/node_modules"],
  stdin: {
    resolveDir: process.cwd(),
    contents: `
import worker from "./${jp ? "bench/japan.ts" : "src/index.ts"}"
let bucket, cities
function binding(env,prefix){return {get:async(path,options)=>{
 const range=options?.range
 const res=await env.STORE.fetch("https://local/"+prefix+path,{headers:range?{offset:String(range.offset),length:String(range.length)}:{}})
 return res.status===404?null:res
 }}}
export default {fetch(req,env,ctx){
 bucket??=binding(env,"")
 if (${!jp && process.env.FI_DIRECTORIES === "1"}) cities??=binding(env,"city/")
 return worker.fetch(req,{INDEX:bucket,DIRECTORIES:cities},ctx)
}}`,
  },
  conditions: ["workerd", "worker"],
  external: ["cloudflare:*", "node:*"],
  bundle: true,
  format: "esm",
  write: false,
});
let last = 0,
  stages = 0,
  reads = 0,
  bytes = 0;
const mf = new Miniflare(
  convertV4MiniflareOptions({
    host: "127.0.0.1",
    inspectorPort: process.env.SERVE || !inspect ? undefined : 0,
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
            let path = new URL(req.url).pathname;
            const city = !jp && path.startsWith("/city/");
            if (city) path = path.slice(5);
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
                city
                  ? process.env.FI_NAMED === "1"
                    ? "public/supplement"
                    : "public/directories"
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
            if (performance.now() - last >= lag * 0.8) stages++;
            last = performance.now();
            reads++;
            bytes += buf.length;
            await delay(lag);
            return new Response(buf);
          },
        },
      },
    ],
  }),
);
await mf.ready;
if (process.env.SERVE) {
  console.log(String(await mf.ready));
  await new Promise((resolve) => {
    process.once("SIGINT", resolve);
    process.once("SIGTERM", resolve);
  });
  await mf.dispose();
} else {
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
  let ws;
  let heap = async () => ({ heap: null, backing: null });
  if (inspect) {
    const url = await mf.getInspectorURL();
    url.protocol = "http:";
    const targets = await (await fetch(new URL("/json/list", url))).json();
    const target =
      targets.find((t) => t.title.includes("local")) ?? targets.at(-1);
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });
    let id = 0;
    heap = () =>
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
  }
  const inputs = readFileSync(".cache/dev.jsonl", "utf8")
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s))
    .map((t) => [t.street, t.house, t.postal, t.locality].join(" "));
  const timings = [];
  const n = Number(process.env.SINGLES ?? 20);
  if (!Number.isInteger(n) || n < 1 || n > inputs.length || inputs.length < 25)
    throw Error("Invalid profile sample");
  for (let i = 0; i < n + 2; i++) {
    last = -Infinity;
    stages = reads = bytes = 0;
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
      !res.ok ||
      (jp
        ? data.n !== 2
        : batch
          ? data.results?.length !== 25 ||
            data.results.some((x) => !x.results?.length)
          : !data.results?.length)
    )
      throw Error("Request failed " + res.status);
    if (!jp && data.source?.version !== version)
      throw Error("Unexpected source version");
    const after = counters();
    if (!jp) {
      for (const item of batch ? data.results : [data]) {
        if (
          !Number.isInteger(item.candidate_count) ||
          item.candidate_count < item.results.length ||
          item.ambiguous !== item.candidate_count > 1 ||
          !Number.isInteger(item.farthest_candidate_distance) ||
          item.farthest_candidate_distance < 0 ||
          (item.candidate_count === 1 && item.farthest_candidate_distance !== 0)
        )
          throw Error("Invalid candidate summary");
      }
    }
    timings.push({
      i,
      ms: Math.round(performance.now() - start),
      status: res.status,
      reads,
      stages,
      bytes,
      ...(await heap()),
      workerdCpuMs: child ? after.cpu - before.cpu : null,
      processHwmKiB: after.processHwmKiB,
    });
  }
  if (!jp) {
    const t = JSON.parse(
      readFileSync(".cache/dev.jsonl", "utf8").split("\n")[0],
    );
    async function check(path, params, expected = 200) {
      const r = await mf.dispatchFetch(
        "http://localhost/v1/" + path + "?" + new URLSearchParams(params),
      );
      if (r.status !== expected)
        throw Error("Unexpected status " + path + " " + r.status);
      if (expected === 200) {
        const data = await r.json();
        if (!data.results.length || data.source?.version !== version)
          throw Error("Invalid result or source " + path);
      }
    }
    await check("forward", { address: inputs[0], include: "codes" });
    await check("forward", { address: inputs[0], fallback: "locality" });
    const floor = [t.street, t.house, "2. krs", t.postal, t.locality].join(" ");
    await check("forward", { address: floor, fallback: "unit" });
    const units = await mf.dispatchFetch("http://localhost/v1/forward/batch", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ addresses: [floor, inputs[0]], fallback: "unit" }),
    });
    const unitPair = (await units.json()).results;
    if (
      !units.ok ||
      !unitPair[0].results[0]?.ignored_floor ||
      unitPair[0].results[0].source_id !== unitPair[1].results[0]?.source_id
    )
      throw Error("Incorrect labelled floor handling");
    await check("forward", { address: inputs[0], fallback: "unknown" }, 400);
    if (process.env.FI_DIRECTORIES === "1") {
      await check("forward", { address: floor, fallback: "directory_unit" });
      const panel = readFileSync(".cache/entrances.jsonl", "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
      if (process.env.FI_NAMED === "1") {
        let found = false;
        for (const t of panel.filter((t) => !/[0-9]/.test(t.street))) {
          const address = [t.street, t.postal, t.locality].join(" ");
          const r = await mf.dispatchFetch(
            "http://localhost/v1/forward?" +
              new URLSearchParams({
                address,
                include: "codes",
                fallback: "extended",
              }),
          );
          if (!r.ok) throw Error("Unexpected named site status");
          const data = await r.json(),
            hit = data.results[0];
          if (hit?.match_level !== "address_name") continue;
          if (
            hit.coordinates_level !== "building" ||
            hit.codes.postal_code !== t.postal ||
            data.source.dataset !== "Syke Ryhti"
          )
            throw Error("Incorrect named site provenance");
          found = true;
          break;
        }
        if (!found) throw Error("No named site checked");
      }
      if (["1", "extended"].includes(process.env.PROFILE_DIRECTORIES)) {
        const samples = [];
        for (let i = 0; i < panel.length; i += 25) {
          last = -Infinity;
          stages = reads = bytes = 0;
          const addresses = panel
            .slice(i, i + 25)
            .map((t) => [t.street, t.postal, t.locality].join(" "));
          const before = counters(),
            start = performance.now();
          const res = await mf.dispatchFetch(
            "http://localhost/v1/forward/batch",
            {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                addresses,
                fallback:
                  process.env.PROFILE_DIRECTORIES === "extended"
                    ? "extended"
                    : "directory_unit",
                limit: 5,
              }),
            },
          );
          const { results } = await res.json();
          const after = counters();
          if (!res.ok || results.length !== addresses.length)
            throw Error("Failed directory batch");
          samples.push({
            ms: Math.round(performance.now() - start),
            reads,
            stages,
            bytes,
            workerdCpuMs: child ? after.cpu - before.cpu : null,
            processHwmKiB: after.processHwmKiB,
            answered: results.filter((r) => r.results.length).length,
            district: results.filter((r) => r.results[0]?.postal_area).length,
            visiting: results.filter((r) => r.results[0]?.used_visiting_address)
              .length,
            endpoints: results.filter(
              (r) => r.results[0]?.evidence?.method === "listed_range_endpoint",
            ).length,
            city: results.filter((r) => r.results[0]?.source).length,
            ...(await heap()),
          });
        }
        console.error(JSON.stringify(samples));
      }
      let verified = false;
      for (const { street, locality } of panel
        .filter((x) => /^(espoo|vantaa)$/i.test(x.locality))
        .slice(0, 25)) {
        const address = [street, "99998", locality].join(" ");
        const r = await mf.dispatchFetch(
          "http://localhost/v1/forward?" +
            new URLSearchParams({
              address,
              include: "codes",
              fallback: "directory",
            }),
        );
        if (!r.ok) throw Error("Directory HTTP " + r.status);
        const data = await r.json();
        const hit = data.results[0];
        if (!hit) continue;
        if (
          hit.coordinates_level !== "address_point" ||
          hit.postal_code_match !== null ||
          !hit.codes.municipality ||
          hit.source.url !== data.source.url
        )
          throw Error("Incorrect city provenance");
        const batch = await mf.dispatchFetch(
          "http://localhost/v1/forward/batch",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              addresses: [inputs[0], address],
              fallback: "directory_unit",
            }),
          },
        );
        const pair = (await batch.json()).results;
        if (
          !pair[0].results.length ||
          pair[1].results[0].source_id !== hit.source_id ||
          pair[1].results[0].source.url !== hit.source.url
        )
          throw Error("Incorrect mixed response");
        verified = true;
        break;
      }
      if (!verified) throw Error("No tested city address");
    } else
      await check(
        "forward",
        { address: inputs[0], fallback: "directory" },
        400,
      );
    const altered = [t.street, t.house, "99998", t.locality].join(" ");
    const retried = await mf.dispatchFetch(
      "http://localhost/v1/forward/batch",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          addresses: [altered, inputs[0]],
          include: "codes",
          fallback: "locality",
        }),
      },
    );
    const pair = (await retried.json()).results;
    if (
      !retried.ok ||
      pair?.[0]?.results?.[0]?.postal_code_match !== false ||
      pair[0].results[0].codes.postal_code !== t.postal ||
      pair[1].results[0].postal_code_match !== undefined
    )
      throw Error("Unexpected postcode fallback");
    await check("reverse", { latitude: t.lat, longitude: t.lng });
    await check("autocomplete", { address: t.street.slice(0, 5) });
    await check("forward", { address: "" }, 400);
    await check("reverse", { latitude: 100, longitude: 0 }, 400);
    const q = new URLSearchParams();
    q.append("address", inputs[0]);
    q.append("address", "PL 42");
    const response = await mf.dispatchFetch(
      "http://localhost/v1/forward/batch?" + q,
    );
    const { results } = await response.json();
    if (
      !response.ok ||
      results.length !== 2 ||
      results[0].candidate_count < 1 ||
      results[1].candidate_count !== 0 ||
      results[1].farthest_candidate_distance !== null ||
      results[1].ambiguous
    )
      throw Error("Invalid mixed batch");
  }
  console.log(JSON.stringify(timings));
  ws?.close();
  await mf.dispose();
}
