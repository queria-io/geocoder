// Adapted from the US local workerd fixture harness (geocoder PR 362).
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build } from "esbuild";
import { readFileSync, statSync, openSync, readSync, closeSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
const jp = process.argv[2] === "jp";
const lag = Number(process.argv[3] ?? 0);
const root = jp ? "../../worker/test/fixture-index" : "public/sdb";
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
 return worker.fetch(req,{INDEX:bucket},ctx)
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
const mf = new Miniflare(
  convertV4MiniflareOptions({
    inspectorPort: process.env.PROFILE ? 0 : undefined,
    port: 0,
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
              const file = join(root, jp ? path.replace(/^.*\/builds\/[^/]+\//, "") : path);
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
            times.push(performance.now());
            bytes += buf.length;
            if (lag) await delay(lag);
            return new Response(buf);
          },
        },
      },
    ],
  }),
);
await mf.ready;
let times = [];
const inputs = JSON.parse(readFileSync(".cache/dev.json")).filter((x) => x.pattern === "standard");
const ticks = Number(execFileSync("getconf", ["CLK_TCK"]));
const pid = execFileSync("ps", ["--ppid", String(process.pid), "-o", "pid=,comm="], {
  encoding: "utf8",
}).match(/(\d+)\s+workerd\b/)?.[1];
function counters() {
  if (!pid) return {};
  const stat = readFileSync("/proc/" + pid + "/stat", "utf8").split(" ");
  return {
    cpu: ((Number(stat[13]) + Number(stat[14])) * 1000) / ticks,
    hwm_kib: Number(readFileSync("/proc/" + pid + "/status", "utf8").match(/VmHWM:\s+(\d+)/)?.[1]),
  };
}
const output = [];
let profiling;
async function probe(path, init, check) {
  reads = bytes = 0;
  times = [];
  const before = counters(),
    start = performance.now();
  const response = await mf.dispatchFetch("http://localhost/v1/" + path, init);
  const body = await response.json();
  const ms = performance.now() - start,
    after = counters();
  const valid = response.ok && (jp ? body.n === 2 : check(body));
  output.push({
    ms,
    reads,
    bytes,
    cpu: pid ? after.cpu - before.cpu : null,
    hwm_kib: after.hwm_kib,
    status: response.status,
    valid,
    ...(profiling ? { heap: await profiling.sample() } : {}),
    starts: times.map((t) => Math.round(t - start)),
  });
  if (!valid) throw Error("Probe failed " + response.status + " at " + output.length);
}
try {
  if (process.env.PROFILE) profiling = await (await import("./heap.mjs")).sampler(mf);
  const one = (x) =>
    probe(
      "forward?" + new URLSearchParams({ address: x.address, include: "codes" }),
      undefined,
      (b) => b.results.length > 0,
    );
  await one(inputs[0]);
  for (const x of inputs.slice(0, Number(process.env.COUNT ?? 30))) await one(x);
  if (!jp && !process.env.SINGLE) {
    await probe(
      "forward/batch",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ addresses: inputs.slice(0, 25).map((x) => x.address) }),
      },
      (b) => b.results.length === 25 && b.results.every((x) => x.results.length),
    );
    const a = inputs[0];
    await probe(
      "reverse?latitude=" + a.latitude + "&longitude=" + a.longitude,
      undefined,
      (b) => b.results[0].distance === 0,
    );
    await probe(
      "autocomplete?address=" + encodeURIComponent(a.street),
      undefined,
      (b) => b.results.length > 0,
    );
  }
  if (!jp && process.env.CONTEXT_TEST) {
    const a = inputs[0];
    await probe(
      "forward?" +
        new URLSearchParams({
          address: a.street + " " + a.house_number,
          local_government_code: a.local_government_code,
          include: "codes",
        }),
      undefined,
      (b) => b.results[0]?.codes.local_government_code === a.local_government_code,
    );
    const misses = inputs
      .slice(0, 25)
      .map(
        (x) =>
          x.street +
          " " +
          parseInt(x.house_number, 10) +
          "Z, " +
          x.postal_code +
          " " +
          x.postal_town,
      );
    await probe(
      "forward/batch",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ addresses: misses, limit: 1 }),
      },
      (b) =>
        b.results.length === 25 &&
        b.results.every(
          (x) => x.results[0]?.match_level === "street" && !x.results[0].house_number,
        ),
    );
  }
  if (!jp && process.env.BARE_TEST) {
    const group = JSON.parse(readFileSync(".cache/save-dev-bare.json")).slice(0, 25);
    const send = async (addresses) =>
      probe(
        "forward/batch",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ addresses, scope: "single_municipality", limit: 1 }),
        },
        (b) =>
          b.results.length === 25 &&
          b.results.every(
            (x) =>
              typeof x.municipality_inferred === "boolean" &&
              (!x.results.length ||
                x.results[0].match_level === "house_number" ||
                x.results[0].coordinates_level === "street_reference"),
          ),
      );
    await send(group.map((x) => x.address));
    await send(group.map((x) => x.street + " " + parseInt(x.house_number, 10) + "Z"));
  }
  if (!jp && process.env.LIST_TEST) {
    const group = JSON.parse(readFileSync(".cache/lists-dev.json")).slice(0, 25);
    const addresses = group.map((x) => x.address);
    const params = new URLSearchParams({
      scope: "single_municipality",
      include: "codes",
      limit: "1",
    });
    for (const address of addresses) params.append("address", address);
    const verify = (b) =>
      b.results.length === 25 &&
      b.results.every(
        (row, i) =>
          row.municipality_inferred &&
          row.results[0].codes.local_government_code === group[i].local_government_code,
      );
    await probe("forward/batch?" + params, undefined, verify);
    await probe(
      "forward/batch",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          scope: "single_municipality",
          addresses,
          include: "codes",
          limit: 1,
        }),
      },
      verify,
    );
  }
  if (!jp && process.env.POSTAL_TEST) {
    const rows = JSON.parse(readFileSync(".cache/geofa-dev.json"));
    const group = rows.filter((r) => r.postal_code === rows[0].postal_code).slice(0, 25);
    const addresses = group.map((r) => r.street + " " + r.house_number);
    const params = new URLSearchParams({
      scope: "single_postal_code",
      include: "codes",
      limit: "1",
    });
    for (const address of addresses) params.append("address", address);
    const check = (b) =>
      b.results.length === addresses.length &&
      b.results.every(
        (r) => r.postal_code_inferred && r.results[0].codes.postal_code === group[0].postal_code,
      );
    await probe("forward/batch?" + params, undefined, check);
    await probe(
      "forward/batch",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          addresses,
          scope: "single_postal_code",
          include: "codes",
          limit: 1,
        }),
      },
      check,
    );
    if (process.env.GAP_TEST) {
      const absent = "Ikkeeksisterendeprøvestræde 987";
      const verifyMixed = (body) =>
        body.results.length === addresses.length + 1 &&
        check({ results: body.results.slice(0, -1) }) &&
        body.results.at(-1).postal_code_inferred === false &&
        !body.results.at(-1).results.length;
      params.append("address", absent);
      await probe("forward/batch?" + params, undefined, verifyMixed);
      await probe(
        "forward/batch",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            addresses: [...addresses, absent],
            scope: "single_postal_code",
            include: "codes",
            limit: 1,
          }),
        },
        verifyMixed,
      );
    }
  }
  if (!jp && process.env.UNIT_TEST) {
    const units = JSON.parse(readFileSync(".cache/units-dev.json"))
      .filter((row) => row.pattern === "unit")
      .slice(0, 25);
    await probe(
      "forward/batch",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ addresses: units.map((row) => row.address), limit: 1 }),
      },
      (b) =>
        b.results.length === 25 &&
        b.results.every((row) => {
          const hit = row.results[0];
          return (
            hit?.match_level === "house_number" &&
            hit.coordinates_level === "address_point" &&
            typeof hit.unit_matched === "boolean" &&
            !("units" in hit)
          );
        }),
    );
  }
  if (!jp && process.env.ALIAS_TEST) {
    const sample = JSON.parse(readFileSync(".cache/geofa-dev.json"))
      .filter((row) => /^(skt|sct|nr|gl|sdr|ll)\.?\s/i.test(row.address))
      .slice(0, 25);
    await probe(
      "forward/batch",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          addresses: sample.map((row) => row.address),
          include: "codes",
          limit: 1,
        }),
      },
      (b) =>
        b.results.length === 25 &&
        b.results.some((row) => row.results[0]?.street_expanded) &&
        b.results.every((row, i) => {
          const hit = row.results[0];
          return (
            !hit?.street_expanded ||
            (hit.match_level === "house_number" &&
              hit.house_number === sample[i].house_number &&
              hit.codes.postal_code === sample[i].postal_code)
          );
        }),
    );
  }
  if (!jp && process.env.SHORT_TEST) {
    const sample = JSON.parse(readFileSync(".cache/short-dev.json"))
      .filter((r) => r.street.length === 20)
      .slice(0, 25);
    for (const postal of [false, true]) {
      await probe(
        "forward/batch",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            addresses: sample.map((r) => (postal ? r.address : r.street + " " + r.house_number)),
            include: "codes",
            limit: 1,
          }),
        },
        (b) =>
          b.results.length === 25 &&
          b.results.some(
            (row) => row.results[0]?.street_expanded && row.results[0].street.length > 20,
          ) &&
          b.results.every((row, i) => {
            const hit = row.results[0];
            return (
              !hit?.street_expanded ||
              (hit.match_level === "house_number" &&
                hit.house_number === sample[i].house_number &&
                (!postal || hit.codes.postal_code === sample[i].postal_code))
            );
          }),
      );
    }
  }
  if (!jp && process.env.HOUSING_TEST) {
    const data = JSON.parse(readFileSync(".cache/housing-geofa-dev.json"))
      .filter((r) => r.pattern === "detached")
      .slice(0, 25);
    const addresses = data.map((r) => r.street + " " + r.house_number);
    const params = new URLSearchParams({ housing: "single_family", limit: "1" });
    const check = (row) =>
      row.ambiguous &&
      row.results[0]?.housing_preferred === true &&
      row.results[0]?.match_level === "house_number";
    await probe(
      "forward?" +
        new URLSearchParams({ address: addresses[0], housing: "single_family", limit: "1" }),
      undefined,
      check,
    );
    for (const address of addresses) params.append("address", address);
    const checkBatch = (b) => b.results.length === 25 && b.results.every(check);
    await probe("forward/batch?" + params, undefined, checkBatch);
    await probe(
      "forward/batch",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ addresses, housing: "multi_family", limit: 1 }),
      },
      checkBatch,
    );
  }
  if (!jp && process.env.SPELLING_TEST) {
    const sample = JSON.parse(readFileSync(".cache/spelling-geofa-dev.json"))
      .filter((r) => /[^\p{L}\d]/u.test(r.street))
      .slice(0, 25);
    const addresses = sample.map((r) => r.street + " " + r.house_number);
    await probe(
      "forward/batch",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ addresses, limit: 1 }),
      },
      (b) =>
        b.results.length === 25 &&
        b.results.every((r) => r.ambiguous && r.candidate_count > 1 && r.results.length === 1),
    );
    await probe(
      "forward?" + new URLSearchParams({ address: addresses[0], ambiguity: "reject" }),
      undefined,
      (b) => b.ambiguous && b.withheld && !b.results.length,
    );
  }
  console.log(JSON.stringify(output));
} finally {
  profiling?.close();
  await mf.dispose();
}
