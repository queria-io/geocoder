import assert from "node:assert/strict";
import {unpack,keys,forward,reverse} from "../src/match.mjs";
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
const base={...row,parentDigest:"test",address:"10 EXAMPLE STREET TEST NT 0800"};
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

const parentRead=async keys=>{
  assert.ok(keys.every(k=>k.startsWith("P:")));
  return [];
};
const unitQuery="Unit 99 10 Example St Test NT 0800";
const parent=await forward(byKey,unitQuery,1,true,false,parentRead);
assert.equal(parent.unmatched_unit,"99");
assert.equal(parent.ambiguous,true);
assert.equal(parent.results[0].match_level,"parent_site");
assert.equal(parent.results[0].evidence.unit_verified,false);
assert.equal(parent.results[0].codes.postcode,"0800");
assert.equal(score([{truth,results:parent.results}]).numbered.all,0);
for(const q of [unitQuery.replace("Unit","SHOP"),
  unitQuery.replace("NT","NSW"),unitQuery.replace("0800","0900")])
  assert.equal((await forward(byKey,q,1,false,false,parentRead)).results.length,0);
for(const bad of [[base,base],[{...base,principal:false}],[{...base,type:"GG"}]])
  assert.equal((await forward(async()=>bad,unitQuery,1,false,false,parentRead)).results.length,0);
const civic=await forward(async()=>[{...base,parentDigest:undefined}],unitQuery,1,false,false,parentRead);
assert.equal(civic.results[0].match_level,"civic_site");
assert.equal(civic.results[0].evidence.parent_verified,false);
assert.equal(civic.results[0].evidence.unit_verified,false);
assert.equal(civic.results[0].evidence.parent_links_sha256,undefined);
assert.ok(civic.ambiguous && civic.unmatched_unit==="99");
assert.equal(score([{truth,results:civic.results}]).numbered.all,0);
assert.equal((await forward(byKey,unitQuery,1,false,true,parentRead)).results.length,0);
assert.equal((await forward(read,row.address,1,false,false,parentRead)).results[0].match_level,"unit");
const aliasUnit=async ks=>keys(row).some(k=>ks.includes(k))?[{...row,principal:false}]:parentRead(ks);
assert.equal((await forward(byKey,row.address,1,false,false,aliasUnit)).results[0].match_level,"unit");

for (const [word,full] of [["ST","SAINT"],["MT","MOUNT"]]) {
  const query="10 "+word+" Example St Test NT 0800";
  const long={...base,address:query.replace(word,full)};
  const lookup=async ks=>keys(long).some(k=>ks.includes(k))?[long]:[];
  const hit=(await forward(lookup,query)).results[0];
  assert.equal(hit.evidence.street_initial_expansion,full);
  for (const bad of [query.replace("0800",""),query.replace("NT","NSW"),
    query.replace("0800","0810"),query.replace("10 ","7/10 "),"10 Example ST Test NT 0800"])
    assert.equal((await forward(lookup,bad)).results.length,0);
  assert.equal((await forward(async()=>[long,long],query)).results.length,0);
  const literal={...base,address:query,id:"literal"};
  const first=await forward(async()=>[literal,long],query);
  assert.equal(first.results[0].evidence.address_detail_pid,"literal");
}

const encoded=["pid","NT","0800",-30,140,"PROPERTY CENTROID",base.address,null];
for (const flag of [undefined,false,1,"true",true]) {
  const data=JSON.stringify(flag===undefined ? encoded : [...encoded,flag]);
  assert.equal(unpack(data,"snapshot",false,"digest").parentDigest,flag===true ? "digest" : undefined);
  assert.equal(unpack(data,"snapshot",true,"digest").parentDigest,undefined);
}

// A street estimate needs two distinct, close, direct, bracketing sites.
const house=(n,metres,changes={})=>({...base,id:"p"+n,latitude:-30+metres/111195,
  address:n+" EXAMPLE STREET TEST NT 0800",...changes});
const sides=[house(8,-20),house(12,20)];
const estimate=(rows,q=input,suggest=false)=>forward(
  async ks=>rows.filter(r=>keys(r).some(k=>ks.includes(k))),q,1,true,suggest,async()=>[]);
const approx=await estimate(sides);
assert.equal(approx.ambiguous,true);
const position=approx.results[0];
assert.equal(position.match_level,"street_estimate");
assert.equal(position.method,"interpolation");
assert.equal(position.coordinates_level,"interpolated");
assert.equal(position.evidence.number_verified,false);
assert.equal(position.evidence.address_detail_pid,undefined);
assert.deepEqual(position.evidence.anchor_pids,["p8","p12"]);
assert.equal(position.codes.state,"NT");
assert.ok(Math.abs(position.latitude+30)<1e-8);
const panel=score([{truth,results:[position]}]);
assert.equal(panel.interpolation.all,1);
assert.equal(panel.numbered.all,0);
const unknown=await estimate(sides,unitQuery);
assert.equal(unknown.unmatched_unit,"99");
assert.equal(unknown.results[0].evidence.unit_verified,false);
for(const rows of [
  [sides[0]],[sides[0],house(12,60)],
  [...sides,sides[0]],[sides[0],house(12,20,{type:"GG"})],
  [sides[0],house(12,20,{region:"WA"})],[sides[0],house(12,20,{postcode:"0900"})],
  [sides[0],house(12,20,{principal:false})],[sides[0],house(12,20,{id:"p8"})]
]) assert.equal((await estimate(rows)).results.length,0);
for(const q of [input.replace("NT",""),"Shop 8 "+input,
  input.replace("10","10A"),input.replace("10","10-20"),"Example Hall "+input])
  assert.equal((await estimate(sides,q)).results.length,0);
assert.equal((await estimate(sides,input,true)).results.length,0);
assert.equal((await estimate([...sides,base])).results[0].match_level,"number");
assert.equal((await estimate([...sides,base],unitQuery)).results[0].match_level,"parent_site");
assert.equal((await estimate([...sides,{...base,parentDigest:null}],unitQuery)).results[0].match_level,"civic_site");
const parity=await estimate([...sides,house(9,12),house(11,25)]);
assert.deepEqual(parity.results[0].evidence.anchor_numbers,[8,12]);
const wide=await estimate([house(6,-21),house(14,21)]);
assert.deepEqual(wide.results[0].evidence.anchor_numbers,[6,14]);
assert.equal((await estimate([house(5,-20),house(15,20)])).results.length,0);
const asymmetric=await estimate([house(9,-10),house(13,30)]);
assert.ok(Math.abs(asymmetric.results[0].latitude+30)<1e-8);
assert.equal((await estimate([house(9,-10),house(13,30,{address:"13 OTHER STREET TEST NT 0800"})])).results.length,0);
assert.equal((await estimate([house(9,-10),house(13,30,{type:"LOC"})])).results.length,0);

const recorded=house("10-12",2);
const partial=await estimate([recorded],unitQuery);
assert.equal(partial.results[0].match_level,"range_site");
assert.equal(partial.results[0].evidence.number_verified,false);
assert.equal(partial.results[0].evidence.unit_verified,false);
assert.ok(partial.ambiguous && partial.unmatched_unit==="99");
assert.equal((await estimate([house("8-10",1)])).results[0].match_level,"range_site");
assert.equal((await estimate([...sides,recorded])).results[0].match_level,"street_estimate");
for (const invalid of [[house("9-11",0)],[house("10-14",0)],[recorded,house("8-10",0)],
  [{...recorded,principal:false}],[{...recorded,postcode:"0900"}],[{...recorded,type:"GG"}]])
  assert.equal((await estimate(invalid)).results.length,0);
for (const q of [input.replace("0800",""),"Shop 8 "+input,"Example Hall "+input])
  assert.equal((await estimate([recorded],q)).results.length,0);
assert.equal((await estimate([recorded],input,true)).results.length,0);

// A compact cluster on one side is a vicinity, never a civic or unit hit.
const cluster=[house(8,-20),house(9,-10)];
const vicinity=await estimate(cluster,unitQuery);
const centre=vicinity.results[0];
assert.ok(vicinity.ambiguous && vicinity.unmatched_unit==="99");
assert.equal(centre.match_level,"street_vicinity");
assert.equal(centre.method,"centroid");
assert.equal(centre.evidence.number_verified,false);
assert.equal(centre.evidence.unit_verified,false);
assert.equal(centre.evidence.address_detail_pid,undefined);
assert.deepEqual(centre.evidence.anchor_numbers,[9,8]);
assert.ok(Math.abs(centre.latitude-(-30-15/111195))<1e-8);
assert.equal(score([{truth,results:[centre]}]).numbered.all,0);
assert.deepEqual(await estimate(cluster.toReversed(),unitQuery),vicinity);
assert.equal((await estimate([...cluster,recorded])).results[0].match_level,"range_site");
assert.equal((await estimate([house(12,15),house(14,29)])).results[0].match_level,"street_vicinity");
for(const invalid of [[house(6,10),house(7,20)], [...cluster,house(7,65)],
  [...cluster,house(12,100)], [...cluster,house(7,0,{type:"GG"})], [...cluster,cluster[0]],
  [house(8,1),house(9,1)], [house(8,1),house(9,2,{id:"p8"})],
  [house(8,1),house(9,2,{principal:false})]])
  assert.equal((await estimate(invalid)).results.length,0);

// No supplied postcode. Require a unique primary site with recorded links
// or consistent surrounding postcodes and an actual bracket.
const omit=q=>q.replace(/ 0800$/,"");
const inferred=await estimate(sides,omit(input));
assert.equal(inferred.results[0].evidence.postcode_inferred,true);
assert.equal(inferred.results[0].codes.postcode,"0800");
assert.equal((await estimate([...sides,house(13,24,{postcode:"0900"})],omit(input))).results.length,0);
assert.equal((await estimate(cluster,omit(input))).results.length,0);
const noCodeParent=await estimate([base],omit(unitQuery));
assert.equal(noCodeParent.results[0].evidence.postcode_inferred,true);
assert.equal(noCodeParent.results[0].evidence.unit_verified,false);
for (const invalid of [[base,{...base,postcode:"0999"}],[{...base,parentDigest:null}],
    [{...base,postcode:""}],[{...base,type:"STL"}]])
  assert.equal((await estimate(invalid,omit(unitQuery))).results.length,0);
const mount={...base,address:input.replace("EXAMPLE","MOUNT EXAMPLE")};
const mt=omit(mount.address).replace("MOUNT","MT");
assert.equal((await estimate([mount],mt)).results[0].evidence.postcode_inferred,true);
assert.equal((await estimate([mount,mount],mt)).results.length,0);

const letter=input.replace("10 ","10A ");
const partialBase=await estimate([base],"5/"+letter);
assert.equal(partialBase.results[0].match_level,"base_site");
assert.ok(partialBase.ambiguous && partialBase.unmatched_unit==="5");
assert.equal(partialBase.results[0].evidence.unmatched_suffix,"A");
assert.equal(partialBase.results[0].evidence.number_verified,false);
assert.equal(partialBase.results[0].evidence.unit_verified,false);
assert.equal((await estimate([base,house("10A",3)],letter)).results[0].match_level,"number");
for (const invalid of [[base,base],[{...base,type:"GG"}],[{...base,principal:false}],
    [{...base,postcode:"0999"}],[{...base,region:"SA"}]])
  assert.equal((await estimate(invalid,letter)).results.length,0);
for(const bad of [omit(letter),"Shop 3 "+letter,"Example Hall "+letter])
  assert.equal((await estimate([base],bad)).results.length,0);

// One-sided pairs retain their original span limit.
const wider=[house(8,-33),house(9,-30),house(12,40)];
const corroborated=await estimate(wider);
assert.equal(corroborated.results[0].match_level,"street_vicinity");
assert.deepEqual(corroborated.results[0].evidence.anchor_numbers,[9,8,12]);
assert.equal(corroborated.results[0].evidence.span_m,73);
assert.equal((await estimate(wider,omit(input))).results.length,0);
assert.equal((await estimate([house(8,-55),house(9,0)])).results[0].match_level,"street_vicinity");
for (const invalid of [[house(8,-61),house(9,0)],
  [...wider,house(13,95)],[...wider,house(14,42,{type:"GG"})],
  [house(7,-33),house(8,-30),house(9,40,{id:"p8"})]])
  assert.equal((await estimate(invalid)).results.length,0);

// The extra radius applies only with lower and upper direct sites.
const bracketed=[house(9,-45),house(12,45)];
const centred=await estimate(bracketed);
assert.equal(centred.results[0].match_level,"street_vicinity");
assert.ok(centred.ambiguous && !centred.results[0].evidence.number_verified);
assert.equal((await estimate(bracketed,omit(input))).results.length,0);
assert.equal((await estimate([house(8,-54),house(7,-45),house(12,39)])).results[0].match_level,"street_vicinity");
for (const invalid of [[house(8,-45),house(12,45)], [house(9,-51),house(12,51)],
  [house(8,-55),house(9,-54),house(12,55)], [house(8,-55),house(9,-34),house(12,70)]])
  assert.equal((await estimate(invalid)).results.length,0);

const sequence=[house(14,15),house(16,30),house(18,45)];
for(const group of [sequence,[house(7,-15),house(5,-30),house(3,-45)]]) {
  const r=await estimate(group);
  assert.ok(r.ambiguous && r.results[0].evidence.extended_group);
  assert.equal(r.results[0].evidence.number_verified,false);
}
for(const group of [sequence.slice(0,2),[...sequence,house(17,23)],
  [...sequence,house(18,46)], [...sequence.slice(0,2),house(18,85)]])
  assert.equal((await estimate(group)).results.length,0);
assert.equal((await estimate(sequence,omit(input))).results.length,0);

import {residentialPoint} from "../src/residence.mjs";
const labelTAS="10 EXAMPLE STREET TEST TAS 7000";
const property={address:labelTAS,latitude:-42,longitude:147,method:"point",
  coordinates_level:"property",match_level:"number",evidence:{alias:false,
  geocode_type_code:"PC",address_detail_pid:"p",manifest_sha256:"m"}};
const homeQuery={address:labelTAS,results:[property]};
const homeData={manifest:"m",receipt:"r",records:{p:{label:labelTAS,
  original:[-42,147],point:[-42.001,147],area_m2:12000,shift_m:111,building:1,parcel:2}}};
const adjusted=residentialPoint(homeQuery,homeData).results[0];
assert.equal(adjusted.coordinates_level,"building");
assert.equal(adjusted.latitude,-42.001);
assert.equal(adjusted.evidence.residential_centroid.original_latitude,-42);
for(const patch of [{ambiguous:true},{address:labelTAS.slice(0,-5)},{address:"1/"+labelTAS},
  {address:labelTAS.replace("7000","7001")},{results:[{...property,latitude:-42.01}]},
  {results:[{...property,evidence:{...property.evidence,alias:true}}]}]){
  const query={...homeQuery,...patch};
  assert.equal(residentialPoint(query,homeData),query);
}
for(const data of [null,{...homeData,manifest:"other"},{...homeData,records:{}}])
  assert.equal(residentialPoint(homeQuery,data),homeQuery);

for (const [from,to] of [["NORTH-EAST ROAD","NORTH EAST ROAD"],
    ["MT NORTH-EAST ROAD","MOUNT NORTH EAST ROAD"],
    ["OLD MT SAMPLE ROAD","OLD MOUNT SAMPLE ROAD"],["TEST PARK WAY","TEST PARKWAY"]]) {
  const q="10 "+from+" TEST NT 0800";
  const row=house(10,1,{address:"10 "+to+" TEST NT 0800"});
  const normalized=await estimate([row],q);
  assert.equal(normalized.results[0].evidence.street_form_normalized,true);
  assert.equal(normalized.results[0].address,row.address);
  const literal=await estimate([row,house(10,0,{address:q,id:"literal"})],q);
  assert.equal(literal.results[0].evidence.address_detail_pid,"literal");
  for (const invalid of [omit(q),q.replace("0800","0801"),q.replace("NT","WA")])
    assert.equal((await estimate([row],invalid)).results.length,0);
  assert.equal((await estimate([row],q,true)).results.length,0);
  for (const group of [[row,{...row,id:"second"}],[{...row,type:"LOC"}]])
    assert.equal((await estimate(group,q)).results.length,0);
}
for (const [q,label] of [["10-12 EAST ROAD TEST","10 12 EAST ROAD TEST"],
    ["10 EAST ROAD TWO-TOWNS","10 EAST ROAD TWO TOWNS"],
    ["10 NORTH-EAST ROAD TEST","10 NORTH EAST STREET TEST"]])
  assert.equal((await estimate([house(10,1,{address:label+" NT 0800"})],q+" NT 0800")).results.length,0);

// Exercise the crosswalk with a synthetic street, independent of the live table.
import register from "../src/road-forms.json" with {type:"json"};
const testStreet="EXAMPLE CL TEST QLD 4000";
assert.ok(!Object.hasOwn(register.forms,testStreet));
register.forms[testStreet]="EXAMPLE CT TEST";
try {
  const q="10 "+testStreet;
  const r={...base,region:"QLD",postcode:"4000",sha:register.manifest,
    address:"10 EXAMPLE COURT TEST QLD 4000"};
  const hit=(await estimate([r],q)).results[0];
  assert.equal(hit.address,r.address);
  assert.equal(hit.evidence.road_type_crosswalk.roads_sha256,register.roads_sha256);
  assert.equal((await estimate([r,{...r,address:q,id:"literal"}],q)).results[0].evidence.address_detail_pid,"literal");
  for(const input of [q.slice(0,-5),q.replace("4000","4001"),"2/"+q,
    q.replace("QLD","NSW"),q.replace("CL","ST"),q.replace("10","11")])
    assert.equal((await estimate([r],input)).results.length,0);
  for(const group of [[r,{...r,id:"other"}],[{...r,sha:"stale"}],[{...r,type:"LOC"}]])
    assert.equal((await estimate(group,q)).results.length,0);
  assert.equal((await estimate([r],q,true)).results.length,0);
} finally {
  delete register.forms[testStreet];
}

// An isolated bracket beyond the interpolation cap needs separate support.
const outerSites=[house(7,-40),house(12,38),house(15,50)];
const supported=(await estimate(outerSites)).results[0];
assert.equal(supported.match_level,"street_vicinity");
assert.equal(supported.evidence.outer_bracket,true);
assert.equal(supported.evidence.number_verified,false);
assert.deepEqual(supported.evidence.anchor_numbers,[12,7,15]);
for(const bad of [outerSites.slice(0,2),[...outerSites,house(16,125)],
  [...outerSites,house(16,48,{type:"GG"})],[...outerSites,outerSites[2]],
  [house(6,-45),house(14,45)]])
  assert.equal((await estimate(bad)).results.length,0);
assert.equal((await estimate(outerSites,omit(input))).results.length,0);

// A gap geocode can corroborate an estimate but cannot be an anchor.
const gapSite=house(10,10,{type:"GG",parentDigest:undefined});
const nearGap=await estimate([...sides,gapSite],unitQuery);
assert.ok(nearGap.ambiguous && nearGap.unmatched_unit==="99");
assert.equal(nearGap.results[0].match_level,"street_estimate");
assert.ok(nearGap.results[0].evidence.gap_corroborated);
assert.equal(nearGap.results[0].evidence.unit_verified,false);
assert.deepEqual(nearGap.results[0].evidence.anchor_pids,["p8","p12"]);
for(const bad of [[gapSite],[...sides,house(10,90,{type:"GG"})],
    [...sides,{...gapSite,parentDigest:"links"}],[...sides,gapSite,gapSite]])
  assert.equal((await estimate(bad,unitQuery)).results.length,0);
assert.equal((await estimate([...sides,gapSite],omit(unitQuery))).results.length,0);

// Separate odd and even runs must support the same compact vicinity.
const pairedSites=[house(13,12),house(14,20),house(17,60),house(18,83)];
for (const sign of [1,-1]) {
  const sites=[3,4,7,8].map((offset,i)=>house(10+sign*offset,sign*[12,20,60,83][i]));
  const r=await estimate(sites,unitQuery);
  assert.ok(r.ambiguous && r.unmatched_unit==="99");
  assert.equal(r.results[0].match_level,"street_vicinity");
  assert.equal(r.results[0].evidence.paired_runs,true);
  assert.equal(r.results[0].evidence.number_verified,false);
  assert.equal(r.results[0].evidence.unit_verified,false);
  assert.deepEqual(await estimate(sites.toReversed(),unitQuery),r);
}
for (const invalid of [pairedSites.slice(0,3),[...pairedSites,house(16,48,{type:"GG"})],
  [...pairedSites,pairedSites[2]],[...pairedSites.slice(0,3),house(18,95)],
  [house(11,1),house(15,15),house(16,25),house(18,40),house(17,65,{id:"p11"})],
  [house(13,1),house(14,1),house(17,18),house(18,31)]])
  assert.equal((await estimate(invalid)).results.length,0);
assert.equal((await estimate(pairedSites,omit(input))).results.length,0);
assert.equal((await estimate(pairedSites,input,true)).results.length,0);

// A sparse one-sided sequence can become a compact bracket within six.
for (const sign of [-1,1]) {
  const support=[house(10+3*sign,40),house(10-5*sign,-38),house(10-6*sign,-46)];
  const r=await estimate(support,unitQuery);
  assert.ok(r.ambiguous && r.unmatched_unit==="99");
  const hit=r.results[0];
  assert.equal(hit.match_level,"street_vicinity");
  assert.ok(hit.evidence.opposite_support);
  assert.equal(hit.evidence.number_verified,false);
  assert.equal(hit.evidence.unit_verified,false);
  assert.deepEqual(hit.evidence.anchor_numbers,[3,-5,-6].map(i=>10+sign*i));
  assert.deepEqual(await estimate(support.toReversed(),unitQuery),r);
  for(const bad of [support.slice(0,2),[...support,support[1]],
      [...support.slice(0,2),house(10-6*sign,-99)],
      [...support.slice(0,2),house(10-7*sign,-45)],
      [...support.slice(0,2),{...support[2],type:"GG"}]])
    assert.equal((await estimate(bad)).results.length,0);
  assert.equal((await estimate(support,omit(unitQuery))).results.length,0);
  assert.equal((await estimate(support,input,true)).results.length,0);
}

const synonymRow=(pid="parent",type="PROPERTY CENTROID")=>unpack(JSON.stringify([
  "syn","NT","0800",-30,140,type,base.address,null,false,pid
]),"aliases",true,"children","synonyms");
const viaSynonym=(rows,q=unitQuery,primary=parentRead)=>
  forward(primary,q,1,true,false,async()=>rows);
const syn=synonymRow();
const viaParent=await viaSynonym([syn]);
assert.ok(viaParent.ambiguous && viaParent.unmatched_unit==="99");
const linkedHit=viaParent.results[0];
assert.equal(linkedHit.match_level,"parent_site");
assert.equal(linkedHit.evidence.principal_parent_pid,"parent");
assert.equal(linkedHit.evidence.address_detail_pid,"syn");
assert.equal(linkedHit.evidence.alias_links_sha256,"synonyms");
assert.equal(linkedHit.evidence.parent_links_sha256,"children");
assert.equal(linkedHit.evidence.unit_verified,false);
assert.equal(linkedHit.evidence.alias,true);
assert.equal(score([{truth,results:viaParent.results}]).numbered.all,0);
for (const group of [[syn,synonymRow(null)],[synonymRow(null)],[synonymRow("syn")],
  [synonymRow("parent","GAP GEOCODE")],[{...syn,region:"VIC"}],[{...syn,postcode:"0900"}]])
  assert.deepEqual((await viaSynonym(group)).results,[]);
for (const q of [unitQuery.replace(" 0800",""),unitQuery.replace("Unit","Shop"),unitQuery.replace(" NT","")])
  assert.deepEqual((await viaSynonym([syn],q)).results,[]);
assert.deepEqual(await viaSynonym([syn],unitQuery,byKey),parent);
assert.deepEqual((await viaSynonym([syn],unitQuery,async()=>[base,base])).results,[]);

// A registered spelling can change the road label, never the locality or unit.
import locality from "../src/road-locality.json" with {type:"json"};
const cityStreet="SAMPLEWOOD CT TEST QLD 4000";
assert.ok(!Object.hasOwn(locality.forms,cityStreet));
locality.forms[cityStreet]="SAMPLE WOOD CT TEST";
try {
  const q="7/10 "+cityStreet;
  const r={...row,region:"QLD",postcode:"4000",sha:register.manifest,
    address:"7/10 SAMPLE WOOD COURT TEST QLD 4000"};
  const hit=(await estimate([r],q)).results[0];
  assert.equal(hit.match_level,"unit");
  assert.equal(hit.evidence.road_locality_crosswalk.boundary_sha256,locality.boundary_sha256);
  assert.equal(hit.evidence.road_type_crosswalk,undefined);
  assert.equal((await estimate([r,{...r,address:q,id:"unchanged"}],q)).results[0].evidence.address_detail_pid,"unchanged");
  for (const input of [q.slice(0,-5),q.replace("TEST","EAST TEST"),q.replace("7/","8/"),
    q.replace("QLD","NSW"),q.replace("4000","4001"),q.replace("WOOD","WOD")])
    assert.deepEqual((await estimate([r],input)).results,[]);
  for (const group of [[r,r],[{...r,sha:"old"}],[{...r,type:"STL"}],[{...r,principal:false}]])
    assert.deepEqual((await estimate(group,q)).results,[]);
  assert.deepEqual((await estimate([r],q,true)).results,[]);
} finally {
  delete locality.forms[cityStreet];
}

import frontage from "../src/road-frontage.json" with {type:"json"};
const alternateStreet="EXAMPLE ST TEST QLD 4000";
assert.ok(!Object.hasOwn(frontage,alternateStreet));
frontage[alternateStreet]={target:"EXAMPLE RD TEST",parcels_sha256:"test-snapshot"};
try {
  const q="10 "+alternateStreet;
  const r={...base,region:"QLD",postcode:"4000",sha:register.manifest,
    address:"10 EXAMPLE ROAD TEST QLD 4000"};
  const hit=(await estimate([r],q)).results[0];
  assert.equal(hit.address,r.address);
  assert.equal(hit.match_level,"number");
  assert.equal(hit.evidence.road_frontage_crosswalk.parcels_sha256,"test-snapshot");
  assert.equal(hit.evidence.road_frontage_crosswalk.boundary_sha256,locality.boundary_sha256);
  assert.equal(hit.evidence.road_type_crosswalk,undefined);
  assert.equal((await estimate([r,{...r,address:q,id:"exact"}],q)).results[0].evidence.address_detail_pid,"exact");
  for (const input of [q.slice(0,-5),q.replace("4000","4001"),q.replace("TEST","WEST TEST"),
    "7/"+q,q.replace("QLD","NSW"),q.replace("10","11")])
    assert.deepEqual((await estimate([r],input)).results,[]);
  for (const group of [[r,r],[{...r,type:"GG"}],[{...r,sha:"stale"}],[{...r,principal:false}]])
    assert.deepEqual((await estimate(group,q)).results,[]);
  assert.deepEqual((await estimate([r],q,true)).results,[]);
} finally {
  delete frontage[alternateStreet];
}

// A single indirect observation can veto a bracket but cannot supply an anchor.
const runSites=[house(4,-60),house(6,-40,{type:"GG"}),house(12,20),house(14,40)];
const orderedHit=await estimate(runSites);
assert.ok(orderedHit.ambiguous);
const orderedResult=orderedHit.results[0];
assert.equal(orderedResult.match_level,"street_vicinity");
assert.equal(orderedResult.evidence.number_verified,false);
assert.equal(orderedResult.evidence.ordered_runs,true);
assert.equal(orderedResult.evidence.excluded_geocode_type,"GG");
assert.deepEqual(orderedResult.evidence.anchor_numbers,[12,14,4]);
assert.equal(orderedResult.latitude,-30);
assert.deepEqual(await estimate([...runSites].reverse()),orderedHit);
const bothRuns=[house(4,-45),house(6,-35),house(8,-25),house(12,0,{type:"STL"}),
  house(5,-40),house(13,38),house(15,45)];
assert.equal((await estimate(bothRuns)).results[0].evidence.excluded_geocode_type,"STL");
for (const group of [runSites.slice(1),[...runSites,house(15,30)],
  [...runSites,house(16,35,{type:"GG"})],[...runSites,runSites[1]],
  [...runSites,runSites[0]],[...runSites,house(16,15)],
  [...runSites.slice(1),house(4,-60,{id:"p12"})],
  [...runSites.slice(1),house(4,-60,{type:"BC"})],
  [runSites[0],house(6,-90,{type:"GG"}),...runSites.slice(2)],
  [runSites[0],runSites[1],house(12,20,{longitude:140.001}),runSites[3]]])
  assert.deepEqual((await estimate(group)).results,[]);
for (const q of [unitQuery,omit(input)]) assert.deepEqual((await estimate(runSites,q)).results,[]);
assert.equal((await estimate([...runSites,recorded])).results[0].match_level,"range_site");
