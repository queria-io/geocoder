// Replay estimates using private offline results. Never print addresses.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";

export async function checkEstimates(request,path) {
  const records=readFileSync(path,"utf8").trim().split("\n").map(JSON.parse)
    .filter(r=>r.results[0]?.method==="interpolation");
  assert.ok(records.length);
  for(let i=0;i<records.length;i+=25){
    const group=records.slice(i,i+25);
    const {results}=await request("/v1/forward/batch",{
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({addresses:group.map(r=>r.address),limit:5,include:"codes"})
    });
    assert.equal(results.length,group.length);
    results.forEach((row,j)=>{
      assert.ok(row.ambiguous && row.address===group[j].address);
      assert.equal(row.results.length,1);
      const hit=row.results[0],expected=group[j].results[0];
      assert.equal(hit.match_level,"street_estimate");
      assert.equal(hit.method,"interpolation");
      assert.equal(hit.coordinates_level,"interpolated");
      assert.equal(hit.evidence.number_verified,false);
      assert.equal(hit.evidence.address_detail_pid,undefined);
      assert.equal(new Set(hit.evidence.anchor_pids).size,2);
      assert.ok(hit.evidence.span_m<=60);
      assert.ok(JSON.stringify(hit.evidence)===JSON.stringify(expected.evidence));
      assert.ok(hit.latitude===expected.latitude && hit.longitude===expected.longitude);
      if(row.unmatched_unit) assert.equal(hit.evidence.unit_verified,false);
    });
  }
  return {checked:records.length};
}
