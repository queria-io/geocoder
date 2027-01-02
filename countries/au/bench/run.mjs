import {open,readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {setTimeout as delay} from "node:timers/promises";
import {evaluate} from "./evaluate.mjs";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
function usage(){
  if(process.platform!=="linux") return null;
  const children=execFileSync("ps",["--ppid",String(process.pid),"-o","pid=,comm="],{encoding:"utf8"}).trim().split("\n").filter(s=>s.includes("workerd")).map(s=>s.trim().split(/\s+/)[0]);
  for(const id of children){
    if(!id) continue;
    const stat=readFileSync(`/proc/${id}/stat`,"utf8").split(" ");
    if(!stat[1].includes("workerd")) continue;
    const status=readFileSync(`/proc/${id}/status`,"utf8");
    return {ticks:Number(stat[13])+Number(stat[14]),peakKiB:Number(status.match(/VmHWM:\s+(\d+)/)?.[1]??0)};
  }
  return null;
}
const hz=process.platform==="linux"?Number(execFileSync("getconf",["CLK_TCK"])):null;
const require=createRequire(import.meta.url);
const {Miniflare}=require(process.env.MINIFLARE || "miniflare");
let bytes=0,reads=0;
const wait=Number(process.env.DELAY || 0);
const mf=new Miniflare({
  modules:true,scriptPath:".cache/local.mjs",compatibilityDate:"2026-06-01",
  serviceBindings:{FILES:async request=>{
    const url=new URL(request.url);
    if(!url.pathname.startsWith("/data/") && !url.pathname.startsWith("/aliases/")) throw Error("Unexpected prefix");
    if(wait) await delay(wait);
    const f=await open("public/sdb"+url.pathname);
    try {
      const data=url.search ?
        (await f.read(Buffer.alloc(+url.searchParams.get("length")),0,
          +url.searchParams.get("length"),+url.searchParams.get("offset"))).buffer :
        await f.readFile();
      bytes+=data.length;
      reads++;
      return new Response(data);
    } finally {await f.close()}
  }}
});
async function request(path,init) {
  const response=await mf.dispatchFetch("http://localhost"+path,init);
  if(response.status!==200) throw Error("Request failed "+response.status);
  return response.json();
}
try {
  await mf.ready;
  if(["check-parent","check-sites","check-changed","check-estimates"].includes(process.argv[2])){
    const check=process.argv[2]!=="check-estimates" ? (await import("./check-parent.mjs")).checkParent :
      (await import("./check-estimates.mjs")).checkEstimates;
    const startCPU=usage(),start=performance.now();
    const {checked}=await check(request,process.argv[3],process.argv[2]==="check-sites",process.argv[2]==="check-changed");
    const elapsedMs=performance.now()-start,endCPU=usage();
    console.log(JSON.stringify({checked,wait,reads,bytes,elapsedMs,peakKiB:endCPU?.peakKiB,
      cpuMs:startCPU && endCPU ? (endCPU.ticks-startCPU.ticks)*1000/hz : null}));
  } else if(process.argv[2]) {
    console.log(JSON.stringify(await evaluate(request,process.argv[2],process.argv[3]==="omit")));
  } else {
    const samples=JSON.parse(await readFile(".cache/spelling.json","utf8"));
    const times=[];
    const query=(route,address)=>request("/v1/"+route+"?address="+encodeURIComponent(address));
    const startCPU=usage();
    const n=wait?30:200;
    for(let i=0;i<n;i++){
      const t=performance.now(),r=reads,b=bytes;
      const x=await query("forward",samples[(i*73)%samples.length].input);
      times.push([performance.now()-t,reads-r,bytes-b,x.results.length]);
    }
    const endCPU=usage();
    const a=times.map(t=>t[0]).sort((x,y)=>x-y);
    const valid=samples.find(x=>x.kind==="number" && x.input.length>32);
    const forward=await query("forward",valid.input);
    assert.ok(forward.results.length);
    const point=forward.results[0];
    const prefix=await query("autocomplete",valid.input.slice(0,-9));
    const reverse=await request("/v1/reverse?latitude="+point.latitude+"&longitude="+point.longitude);
    const batchCPU=usage();
    const start=performance.now();
    const batch=await request("/v1/forward/batch",{method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({addresses:samples.slice(0,25).map(x=>x.input)})});
    assert.equal(batch.results.length,25);
    const elapsed=performance.now()-start;
    const end=usage();
    console.log(JSON.stringify({wait,n,peakKiB:end?.peakKiB,
      cpuMs:startCPU && endCPU ? (endCPU.ticks-startCPU.ticks)*1000/hz/n : null,
      batchCpuMs:end && batchCPU ? (end.ticks-batchCPU.ticks)*1000/hz : null,first:times[0],second:times[1],
      p:[.5,.95,.99].map(q=>a[Math.ceil(n*q)-1]),mean:[1,2,3].map(i=>times.reduce((s,t)=>s+t[i],0)/n),
      prefix:prefix.results.length,reverse:reverse.results.length,batchMs:elapsed}));
  }
} finally {await mf.dispose()}
