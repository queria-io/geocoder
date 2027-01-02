import {appendFileSync} from "node:fs";
import {open} from "node:fs/promises";
import app from "../.cache/worker.mjs";
import {evaluate} from "./evaluate.mjs";
const handles=new Map();
const INDEX={
  async get(key,opts){
    if(!key.startsWith("data/") && !key.startsWith("aliases/")) throw Error("Bad key");
    if(!handles.has(key)) handles.set(key,open("public/sdb/"+key));
    const file=await handles.get(key);
    const length=opts?.range.length??(await file.stat()).size;
    const buffer=Buffer.alloc(length);
    const {bytesRead}=await file.read(buffer,0,length,opts?.range.offset??0);
    if(bytesRead!==length) throw Error("Short read");
    return {arrayBuffer:async()=>buffer.buffer};
  }
};
const request=async(path,options)=>{
  const response=await app.fetch(new Request("http://localhost"+path,options),{INDEX});
  if(!response.ok) throw Error("Unexpected HTTP status "+response.status);
  const data=await response.json();
  if (process.env.PAIR_LOG && process.argv[2]!=="confirmation")
    appendFileSync(process.env.PAIR_LOG,data.results.map(x=>JSON.stringify(x)+"\n").join(""),{mode:0o600});
  return data;
};
try {
  console.log(JSON.stringify(await evaluate(request,process.argv[2],process.argv[3]==="omit")));
} finally {
  for(const handle of handles.values()) await (await handle).close();
}
