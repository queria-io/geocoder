// Compare private development predictions without exporting individual inputs.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {score} from "./score.mjs";
const [panel,left,right]=process.argv.slice(2);
const rows=JSON.parse(readFileSync(panel,"utf8"));
const lines=path=>readFileSync(path,"utf8").trim().split("\n").map(JSON.parse);
const before=lines(left),after=lines(right);
assert.equal(before.length,rows.length);
assert.equal(after.length,rows.length);
const changed={gained:0,lost:0,better100:0,worse100:0,changedFirst:0,newFar:0,estimates:0,alias:0,endpoint:0,parent:0,prefix:0};
const pair=(truth,entry)=>{
  assert.equal(truth.input,entry.address);
  return {truth,results:entry.results};
};
const baseline=[],current=[];
rows.forEach((truth,i)=>{
  const a=pair(truth,before[i]),b=pair(truth,after[i]);
  baseline.push(a);current.push(b);
  const x=a.results[0],y=b.results[0];
  if(!x && y) changed.gained++;
  if(y?.method==="interpolation") changed.estimates++;
  if(score([b]).over1000.all>score([a]).over1000.all) changed.newFar++;
  if(x && !y) changed.lost++;
  if(x && y && x.evidence.address_detail_pid!==y.evidence.address_detail_pid) changed.changedFirst++;
  if(y?.evidence.alias) changed.alias++;
  if(y?.match_level==="range_endpoint") changed.endpoint++;
  if(y?.match_level==="parent_site") changed.parent++;
  if(after[i].unmatched_prefix) changed.prefix++;
  const diff=score([b]).within[100].all-score([a]).within[100].all;
  if(diff>0) changed.better100++;
  if(diff<0) changed.worse100++;
});
console.log(JSON.stringify({changed,before:score(baseline),after:score(current)}));
