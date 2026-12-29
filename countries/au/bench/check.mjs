import assert from "node:assert/strict";
import {keys,forward,reverse} from "../src/match.mjs";
import {score} from "./score.mjs";

const row = {address:"7/10 EXAMPLE STREET TEST NT 0800",region:"NT",postcode:"0800",
  latitude:-30,longitude:140,id:"a",principal:true,type:"PC"};
const read = async ks => [row].filter(r=>keys(r).some(k=>ks.includes(k)));
for (const [s,want] of [
  ["UNIT 7 10 EXAMPLE ST TEST NT 0800",1],["7/10 EXAMPLE STREET TEST",1],
  ["7/10 EXAMPLE ST TEST NSW",0],["7/10 EXAMPLE ST TEST NT 0900",0],
  ["PO BOX 7 TEST",0],["8/10 EXAMPLE ST TEST",0]
]) assert.equal((await forward(read,s)).results.length,want);
assert.equal((await reverse(read,-30,140)).results.length,1);
assert.equal((await reverse(read,-31,140)).results.length,0);
assert.equal((await forward(read,"7/10 EXAMPLE ST TE",5,false,true)).results.length,1);
const truth = {...row,lga:"x"};
const far = {...truth,latitude:-31,lga:"y"};
const report = score([{truth,results:[]},{truth,results:[far,truth]},{truth,results:[truth]}]);
assert.equal(report.response,2/3);
assert.equal(report.within[100].answered,0.5);
assert.equal(report.topWithin100[3].all,2/3);
assert.equal(score([{truth,results:[]}]).metres[0],null);

const gap = async () => [{...row,type:"GG"}];
const hit = (await forward(gap,row.address)).results[0];
assert.equal(hit.coordinates_level,"interpolated");
assert.equal(hit.method,"source_interpolation");
assert.equal((await reverse(gap,-30,140)).results.length,0);
assert.equal((await forward(read,row.address)).results[0].coordinates_level,"property");

const shop = async () => [{...row, unitType:"SHOP"}];
assert.equal((await forward(shop,"Shop 7, 10 Example St Test NT")).results.length,1);
assert.equal((await forward(shop,"Suite 7, 10 Example St Test NT")).results.length,0);
assert.equal((await forward(shop,"7/10 Example St Test NT")).results.length,1);
const base={...row,address:"10 EXAMPLE STREET TEST NT 0800"};
const byKey=async ks=>keys(base).some(k=>ks.includes(k))?[base]:[];
const named=await forward(byKey,"Example Hall 10 Example St Test NT 0800");
assert.equal(named.unmatched_prefix,"EXAMPLE HALL");
assert.equal(named.results[0].match_level,"number");
for(const prefix of ["Unit","PO Box","Level","Lot","Shop","Private Bag","Rear"])
  assert.deepEqual((await forward(byKey,prefix+" 10 Example St Test NT 0800")).results,[]);
assert.deepEqual((await forward(byKey,"Example Hall 10 Example St Test NT")).results,[]);

const labelled=await forward(byKey,"Example Tower No. 2 10 Example St Test NT 0800");
assert.equal(labelled.unmatched_prefix,"EXAMPLE TOWER NO 2");
for (const prefix of ["UNIT 9", "LEVEL 7", "PO BOX 5", "House 7", "Apartment 2", "Shop 5"]) {
  assert.equal((await forward(byKey,prefix+" 10 Example St Test NT 0800")).results.length,0);
}
let aliasReads=0;
const alias=async keys=>{aliasReads++;return (await byKey(keys)).map(x=>({...x,principal:false}))};
const input=base.address;
await forward(byKey,input,1,false,false,alias);
assert.equal(aliasReads,0);
assert.equal((await forward(async()=>[],input,1,false,false,alias)).results[0].evidence.alias,true);
const range="10-12 Example St Test NT 0800";
const endpoint=await forward(byKey,range);
assert.equal(endpoint.ambiguous,true);
assert.equal(endpoint.results[0].match_level,"range_endpoint");
assert.equal((await forward(byKey,range.replace("12","32"))).results.length,0);
assert.equal((await forward(byKey,"7/"+range)).results.length,0);
const distant=async keys=>keys.length===2?[base,{...base,address:input.replace("10","12"),latitude:-31}]:[];
assert.equal((await forward(distant,range)).results.length,0);
