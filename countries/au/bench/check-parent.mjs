// Replay partial answers in workerd, with the same batch size as the evaluator.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
export async function checkParent(request,path,partial=false,changed=false){
  const rows=readFileSync(path,"utf8").trim().split("\n").map(JSON.parse)
    .filter(r=>changed || (partial ? ["civic_site","range_site","street_vicinity"].includes(r.results[0]?.match_level) :
      r.results[0]?.match_level==="parent_site"));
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
      if (changed) {
        assert.deepEqual(r,batch[j]);
        assert.ok(hit.evidence.outer_bracket || hit.evidence.gap_corroborated || hit.evidence.road_type_crosswalk || hit.evidence.road_locality_crosswalk || hit.evidence.road_frontage_crosswalk || hit.evidence.street_form_normalized || hit.evidence.residential_centroid || hit.evidence.postcode_inferred || hit.match_level==="base_site");
        return;
      }
      if (partial) {
        assert.ok(r.ambiguous && r.results.length===1);
        assert.deepEqual(r,batch[j]);
        if (r.unmatched_unit) assert.equal(hit.evidence.unit_verified,false);
        if (hit.match_level==="civic_site") assert.equal(hit.evidence.parent_verified,false);
        else assert.equal(hit.evidence.number_verified,false);
        return;
      }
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
