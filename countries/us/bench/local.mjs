import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build } from "esbuild";
import { readFileSync, statSync, openSync, readSync, closeSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
const jp = process.argv[2] === "jp";
const lag = Number(process.argv[3] ?? 100);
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
                process.env.HOLDOUT && path.startsWith("/" + process.env.HOLDOUT + "/")
                  ? "public/withheld"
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
            await delay(lag);
            return new Response(buf);
          },
        },
      },
    ],
  }),
);
await mf.ready;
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
