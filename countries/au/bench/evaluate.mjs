import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {panels} from "./score.mjs";
const digest = data => createHash("sha256").update(data).digest("hex");
export async function evaluate(request, suite, omit=false) {
  const file = readFileSync(".cache/"+suite+".json");
  const rows = JSON.parse(file);
  const split=suite==="confirmation" ? "confirmation" : "dev";
  if(split==="confirmation" && digest(file)!==process.env.CONFIRMATION_SHA256)
    throw Error("Expected the digest of the sealed residential panel");
  const scored=[];
  let exact=0;
  for(let i=0;i<rows.length;i+=25) {
    const batch=rows.slice(i,i+25);
    const addresses=batch.map(row=>omit ? row.input.replace(/ \d{4}$/,"") : row.input);
    const data=await request("/v1/forward/batch",{
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({addresses,limit:5,include:"codes"})
    });
    if(data.results.length!==batch.length) throw Error("Wrong batch length");
    batch.forEach((row,j)=>{
      const results=data.results[j].results;
      if(row.suite==="spelling" && results[0]?.evidence.address_detail_pid===row.id) exact++;
      scored.push({truth:{...row,split,postcode:omit?"absent":row.postcode??"present"},results});
    });
  }
  return {sha256:digest(file),exact:rows.every(r=>r.suite==="spelling")?exact:null,metrics:panels(scored)};
}
