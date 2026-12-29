// Replay partial answers in workerd, with the same batch size as the evaluator.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
export async function checkParent(request,path){
  const rows=readFileSync(path,"utf8").trim().split("\n").map(JSON.parse)
    .filter(r=>r.results[0]?.match_level==="parent_site");
  assert.ok(rows.length);
  for(let i=0;i<rows.length;i+=25){
    const batch=rows.slice(i,i+25);
    const {results}=await request("/v1/forward/batch",{
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({addresses:batch.map(r=>r.address),limit:5,include:"codes"})
    });
    assert.equal(results.length,batch.length);
    results.forEach((r,j)=>{
      const hit=r.results[0];
      assert.ok(r.unmatched_unit && r.ambiguous && r.address===batch[j].address);
      assert.equal(r.results.length,1);
      assert.equal(hit.match_level,"parent_site");
      assert.equal(hit.evidence.unit_verified,false);
      assert.ok(hit.evidence.address_detail_pid===batch[j].results[0].evidence.address_detail_pid);
      assert.match(hit.evidence.parent_links_sha256,/^[0-9a-f]{64}$/);
    });
  }
  return {checked:rows.length};
}
