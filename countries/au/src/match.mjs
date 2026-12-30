import frontage from "./road-frontage.json" with {type:"json"};
import locality from "./road-locality.json" with {type:"json"};
import register from "./road-forms.json" with {type:"json"};
import names from "./types.json" with {type:"json"};
const types=new Map(Object.entries(names));

const roadTypes=new Set(Object.values(names));

// Only split a hyphen in the leading street name before a known type.
// Keep the number, unit and locality intact. Never repair spelling by distance.
function streetForms(key) {
  const [number, ...words]=key.split(" ");
  const forms=new Set();
  const i=["MT","ST","OLD"].includes(words[0]) ? 1 : 0;
  if (/^[A-Z]+-[A-Z]+$/.test(words[i]) && roadTypes.has(words[i+1]) && words[i+2]) {
    const split=words.slice();
    split[i]=split[i].replace("-"," ");
    forms.add(split.join(" "));
    if (words[0]==="MT") forms.add("MOUNT "+split.slice(1).join(" "));
  }
  if (words[0]==="OLD" && words[1]==="MT" && roadTypes.has(words[3]) && words[4])
    forms.add("OLD MOUNT "+words.slice(2).join(" "));
  if (words[1]==="PARK" && words[2]==="WAY" && words[3])
    forms.add(words[0]+" PARKWAY "+words.slice(3).join(" "));
  return [...forms].map(s=>number+" "+s);
}

function clean(value) {
  return value.normalize("NFC").toUpperCase().replace(/[.,]/g, " ")
    .replace(/[’']/g, "").replace(/\s*([/-])\s*/g, "$1")
    .trim().replace(/\s+/g, " ").replace(/ AUSTRALIA$/, "");
}

export function parse(value) {
  const text = clean(value);
  const typed = /^(UNIT|FLAT|APT|APARTMENT|SHOP|SUITE|OFFICE|FACTORY|ROOM|VILLA|TOWNHOUSE|SITE|CARSPACE|GARAGE|SHED|KIOSK) ([A-Z0-9]+) (?=[A-Z]?\d)/;
  const kind = text.match(typed)?.[1];
  const input = text.replace(typed, "$2/");
  const m = input.match(/^(?:([A-Z0-9]+)\/)?([A-Z]?\d+[A-Z]?(?:-[A-Z]?\d+[A-Z]?)?) (.+)$/u);
  if (!m) return null;
  const words = m[3].split(" ");
  const postcode = /^\d{4}$/.test(words.at(-1)) ? words.pop() : null;
  const state = /^(ACT|NSW|NT|QLD|SA|TAS|VIC|WA|OT)$/.test(words.at(-1)) ? words.pop() : null;
  if (!words.length) return null;
  const key = (m[1] ? m[1]+"/" : "") + m[2] + " " +
    words.map((word,i) => i ? types.get(word) ?? word : word).join(" ");
  return {key, postcode, state, unit: m[1], kind: kind==="APT" ? "APARTMENT" : kind};
}

export function keys(row) {
  const p = parse(row.address);
  if (!p) return [];
  return ["F:"+p.key, "P:"+p.key.slice(0,12),
    "G:"+Math.floor(row.latitude*1000)+":"+Math.floor(row.longitude*1000)];
}

function safeLabel(label) {
  // Numeric tower identifiers and trading names may precede the civic number.
  // Keep delivery and occupancy markers out of this fallback.
  const words = label.split(" ");
  if (/\b(?:P ?O|BOX|BAG|LOT|LEVEL|FLOOR|UNIT|APT|FLAT|SUITE|SHOP|ROOM|VILLA|CARSPACE|GARAGE|KIOSK|SHED|FACTORY|TOWNHOUSE|LOCKED|GPO|PRIVATE|RMB|RSD|RR|CNR|CORNER|REAR)\b/.test(label)) return false;
  if (/\bAPARTMENT(?:$| [A-Z]*\d)/.test(label)) return false;
  if (words.includes("SITE") || words.includes("OFFICE")) return false;
  if (/\b(?:DUPLEX|HOUSE|COTTAGE|BERTH|WAREHOUSE|CARPARK|TOWER|BLOCK|BLDG) [A-Z]*\d/.test(label)) return false;
  if (/\b(?:U|L|F|G|APT|PO|BOX|LOT|LEVEL|FLAT|UNIT|SHOP|SUITE)\d/.test(label)) return false;
  if (/\d/.test(label) && !/\b(?:BUILDING|TOWER|APARTMENTS)\b/.test(label)) return false;
  return true;
}

function directSite(row) {
  return ["property","property_access","building","building_access"].includes(levels.get(row.type));
}

// Check the order of property centroids separately for each numbering parity.
// Straight runs are a local geometry check, not proof of road connectivity.
function alignedRuns(steps,points) {
  const directions=[];
  for (const parity of [0,1]) {
    const run=steps.filter(i=>Math.abs(i%2)===parity).sort((a,b)=>a-b);
    if (!run.length) continue;
    if (run.length<3 || !run.some((i,j)=>j && i-run[j-1]===2) ||
        run.some((i,j)=>j && i-run[j-1]>8)) return false;
    const a=points.get(run[0]),b=points.get(run.at(-1));
    const scale=111195*Math.cos(a.latitude*Math.PI/180);
    const x=(b.longitude-a.longitude)*scale,y=(b.latitude-a.latitude)*111195;
    const length=Math.hypot(x,y);
    if (!(length>0)) return false;
    for (const [u,v] of directions) if (x*u+y*v<=0) return false;
    directions.push([x,y]);
    let previous=0;
    for (const i of run.slice(1,-1)) {
      const r=points.get(i);
      const u=(r.longitude-a.longitude)*scale,v=(r.latitude-a.latitude)*111195;
      const along=(u*x+v*y)/length;
      if (!(along>previous && along<length && Math.abs(u*y-v*x)<=15*length)) return false;
      previous=along;
    }
  }
  return true;
}

// Prefer interpolation between nearby unique primary points.
// This is a street position, never evidence that a premise or unit exists.
async function streetPosition(read,p,codes) {
  const site=p.unit ? p.key.slice(p.unit.length+1) : p.key;
  const number=site.match(/^([1-9]\d{0,5}) (.+)$/);
  if (!number) return;
  const n=Number(number[1]);
  const offsets=[-4,-3,-2,-1,1,2,3,4].filter(i=>n+i>0);
  const points=new Map();
  let postcode=p.postcode,indirect;
  async function collect(offsets) {
    const terms=new Map(offsets.map(i=>[(n+i)+" "+number[2],i]));
    const keys=[...new Set([...terms.keys()].map(t=>"P:"+t.slice(0,12)))];
    for (const row of await read(keys)) {
      if (!row.principal || row.region!==p.state || (p.postcode && row.postcode!==p.postcode)) continue;
      const offset=terms.get(parse(row.address)?.key);
      if (offset===undefined) continue;
      if (!p.postcode) {
        if (!/^\d{4}$/.test(row.postcode) || (postcode && postcode!==row.postcode)) return false;
        postcode=row.postcode;
      }
      const direct=directSite(row);
      if (!direct || points.has(offset)) {
        indirect=indirect===undefined && !points.has(offset) && ["GG","STL"].includes(row.type)
          ? row : false;
      }
      points.set(offset,!points.has(offset) && direct ? row : null);
    }
    return true;
  }
  if (!await collect(offsets)) return;
  // Prefer the same side of the road when numbering follows odd/even parity.
  // Exhaust nearby pairs before widening. Rank by parity, then number gap.
  const lower=[-2,-1,-4,-3],upper=[2,1,4,3];
  const pairs=lower.flatMap(lo=>upper.map(hi=>[lo,hi]));
  const rank=([lo,hi])=>Number(lo< -2 || hi>2)*100+
    (Math.abs(lo%2)+hi%2)*10+hi-lo;
  pairs.sort((a,b)=>rank(a)-rank(b));
  for (const [lo,hi] of pairs) {
    const a=points.get(lo),b=points.get(hi);
    if (!a || !b || a.id===b.id) continue;
    const span=distance(a.latitude,a.longitude,b);
    if (!(span>0 && span<=60)) continue;
    const fraction=-lo/(hi-lo);
    return {
      address:site+" "+p.state+" "+postcode,
      latitude:a.latitude+(b.latitude-a.latitude)*fraction,
      longitude:a.longitude+(b.longitude-a.longitude)*fraction,
      match_level:"street_estimate",coordinates_level:"interpolated",method:"interpolation",
      evidence:{anchor_pids:[a.id,b.id],anchor_numbers:[n+lo,n+hi],
        ...(p.postcode ? {} : {postcode_inferred:true}),
        manifest_sha256:a.sha,span_m:Math.round(span*10)/10,number_verified:false,
        ...(p.unit ? {unit_verified:false} : {})},
      ...(codes ? {codes:{state:p.state,postcode}} : {})
    };
  }
  if (!p.postcode) return;
  // Keep the complete group, including any conflicting observations.
  // Never extend the road past the observed points or select a neighbour's PID.
  const ordered=()=>[...points.keys()].sort((a,b)=>Math.abs(a)-Math.abs(b) || a-b);
  let steps=ordered();
  if (!steps.length) return;
  // One indirect observation may veto an otherwise ordered group. It never
  // contributes a coordinate to the estimate. Duplicates remain disqualifying.
  const orderedSupport=!p.unit && steps.length>=3 &&
    steps.some(i=>i<0) && steps.some(i=>i>0) && steps.filter(i=>!points.get(i)).length===1 && indirect;
  if (orderedSupport) {
    if (!await collect([-6,-5,5,6].filter(i=>n+i>0)) || indirect!==orderedSupport) return;
    steps=ordered().filter(i=>points.get(i));
    if (!steps.some(i=>i<0) || !steps.some(i=>i>0) ||
        steps.some(i=>points.get(i).type!=="PC" || points.get(i).id===indirect.id) ||
        !alignedRuns(steps,points)) return;
  }
  // For an isolated bracket without an immediate neighbour, require a
  // third nearby property and retain every observation in the wider window.
  const bracket=steps.length===2 && steps[0]*steps[1]<0 && Math.abs(steps[0])>1;
  if (bracket) {
    if (steps.some(i=>!points.get(i))) return;
    const [a,b]=steps.map(i=>points.get(i));
    if (distance(a.latitude,a.longitude,b)>100) return;
    if (!await collect([-6,-5,5,6].filter(i=>n+i>0))) return;
    steps=ordered();
    if (steps.length<3) return;
  }
  const extended=!orderedSupport && !bracket && (steps.length===1 || Math.abs(steps[0])>2);
  let pairedRuns=false,oppositeSupport=false;
  if (extended) {
    if (steps.some(i=>!points.get(i) || i*steps[0]<0)) return;
    const direction=Math.sign(steps[0]);
    const more=[5,6,7,8].map(i=>direction*i).filter(i=>n+i>0);
    if (!more.length || !await collect(more)) return;
    steps=ordered();
    if (steps.length<3) {
      // A sparse run can still bracket the number with evidence across the gap.
      if (steps.some(i=>!points.get(i))) return;
      const opposite=[5,6].map(i=>-direction*i).filter(i=>n+i>0);
      if (!opposite.length || !await collect(opposite)) return;
      // Match the symmetric six-number window used by the bracket rule.
      steps=ordered().filter(i=>Math.abs(i)<=6);
      if (steps.length<3) return;
      const a=points.get(steps[0]), b=points.get(steps.find(i=>i*direction<0));
      if (!b || distance(a.latitude,a.longitude,b)>100) return;
      oppositeSupport=true;
    } else if (steps.some((v,i)=>i && Math.abs(v-steps[i-1])!==2)) {
      // A mixed sequence needs independent support on both numbering parities.
      for (const parity of [0,1]) {
        const run=steps.filter(i=>Math.abs(i%2)===parity);
        if (run.length<2 || run.some((v,i)=>i && Math.abs(v-run[i-1])>4)) return;
      }
      pairedRuns=true;
    }
  }
  const mixed=steps.some(i=>i*steps[0]<0);
  // For a group outside the compact limits require both directions and
  // constrain every site relative to the returned centre.
  const pair=steps.length===2;
  const maxSpan=mixed ? (pair ? 100 : 120) : (pair || (extended && !pairedRuns) ? 60 : 80);
  const rows=steps.map(i=>points.get(i));
  if (rows.some(r=>!r) || new Set(rows.map(r=>r.id)).size!==rows.length) return;
  let span=0;
  for (const a of rows) for (const b of rows) {
    if (a===b) continue;
    const d=distance(a.latitude,a.longitude,b);
    if (!(d>0 && d<=maxSpan)) return;
    span=Math.max(span,d);
  }
  const latitude=rows.reduce((s,r)=>s+r.latitude,0)/rows.length;
  const longitude=rows.reduce((s,r)=>s+r.longitude,0)/rows.length;
  if (orderedSupport && !(distance(latitude,longitude,indirect)<=50)) return;
  if ((span>80 || orderedSupport) && rows.some(r=>distance(latitude,longitude,r)>65)) return;
  return {
    address:site+" "+p.state+" "+p.postcode,latitude,longitude,
    match_level:"street_vicinity",coordinates_level:"vicinity",method:"centroid",
    evidence:{anchor_pids:rows.map(r=>r.id),anchor_numbers:steps.map(i=>n+i),
      ...(orderedSupport ? {ordered_runs:true,excluded_geocode_type:indirect.type} : {}),
      ...(extended ? {extended_group:true} : {}),
      ...(oppositeSupport ? {opposite_support:true} : {}),
      ...(pairedRuns ? {paired_runs:true} : {}),
      ...(bracket ? {outer_bracket:true} : {}),
      manifest_sha256:rows[0].sha,span_m:Math.round(span*10)/10,number_verified:false,
      ...(p.unit ? {unit_verified:false} : {})},
    ...(codes ? {codes:{state:p.state,postcode:p.postcode}} : {})
  };
}

/** @param {null | ((keys:string[])=>Promise<any[]>)} [aliases] */
export async function forward(read, address, limit=5, codes=false, suggest=false, aliases=null) {
  let p = parse(address);
  let skipped;
  if (!p && !suggest) {
    // A named building before a complete street address can be left unverified.
    // Never discard an explicit delivery, unit, lot or floor identifier.
    const match = clean(address).match(/^([A-Z][A-Z0-9 &'’-]*) (\d.* [A-Z]{2,3} \d{4})$/);
    if (match && safeLabel(match[1])) {
      const rest = parse(match[2]);
      if (rest?.state && rest.postcode && !rest.unit) {
        p = rest;
        skipped = match[1];
      }
    }
  }
  const empty = {address,results:[],ambiguous:false};
  if (!p || (suggest && p.key.length < 12)) return empty;
  const rows = await read(["P:"+p.key.slice(0,12)]);
  const matches = (row, key) => (!p.state || p.state === row.region) &&
    (!p.kind || !row.unitType || row.unitType===p.kind) &&
    (!p.postcode || p.postcode === row.postcode) &&
    (suggest ? parse(row.address)?.key.startsWith(key) : parse(row.address)?.key === key);
  const hits = rows.filter(row=>matches(row,p.key));
  if (!hits.length && !suggest && aliases && p.state) {
    const alternate = await aliases(["P:"+p.key.slice(0,12)]);
    hits.push(...alternate.filter(row=>matches(row,p.key)));
  }
  // Expand only the first word of a street after a literal miss. A trailing
  // ST is a street type. Never rewrite locality words or relax the unit.
  if (!hits.length && !suggest && p.state && (p.postcode || aliases)) {
    const initial=p.key.match(/^(\S+) (ST|MT) (.+)$/);
    if (initial) {
      const expanded=initial[2]==="ST" ? "SAINT" : "MOUNT";
      const key=initial[1]+" "+expanded+" "+initial[3];
      const candidates=(await read(["P:"+key.slice(0,12)])).filter(row=>
        row.principal && matches(row,key));
      if (candidates.length===1 && (p.postcode || /^\d{4}$/.test(candidates[0].postcode))) {
        const hit=result(candidates[0],codes,p.unit ? "unit" : "number");
        return {address,ambiguous:false,...(skipped ? {unmatched_prefix:skipped} : {}),
          results:[{...hit,evidence:{...hit.evidence,street_initial_expansion:expanded,
            ...(p.postcode ? {} : {postcode_inferred:true})}}]};
      }
    }
  }
  // An unmatched residential unit may identify a site, never a confirmed unit.
  // Only a recorded relationship justifies parent_site.
  let existingSite=false;
  if (!hits.length && !suggest && aliases && p.state && p.unit &&
      (!p.kind || ["UNIT","FLAT","APARTMENT"].includes(p.kind))) {
    const site=p.key.slice(p.unit.length+1);
    const candidates=(await read(["P:"+site.slice(0,12)])).filter(row=>
      row.principal && row.region===p.state && (!p.postcode || row.postcode===p.postcode) &&
      parse(row.address)?.key===site);
    existingSite=candidates.length>0;
    if (candidates.length===1) {
      const row=candidates[0];
      const parent=result(row,codes,"parent_site");
      if (parent.method==="point" && row.parentDigest &&
          (p.postcode || (directSite(row) && /^\d{4}$/.test(row.postcode)))) {
        return {address,ambiguous:true,unmatched_unit:p.unit,results:[{
          ...parent,evidence:{...parent.evidence,unit_verified:false,
            ...(p.postcode ? {} : {postcode_inferred:true}),parent_links_sha256:row.parentDigest}
        }]};
      }
      if (p.postcode && !row.parentDigest && row.type==="GG" && !skipped) {
        const nearby=await streetPosition(read,p,codes);
        if (nearby && distance(nearby.latitude,nearby.longitude,row)<=50) {
          return {address,ambiguous:true,unmatched_unit:p.unit,results:[{...nearby,
            evidence:{...nearby.evidence,gap_corroborated:true}}]};
        }
      }
      if (p.postcode && !row.parentDigest && directSite(row)) {
        const siteHit=result(row,codes,"civic_site");
        return {address,ambiguous:true,unmatched_unit:p.unit,results:[{
          ...siteHit,evidence:{...siteHit.evidence,unit_verified:false,parent_verified:false}
        }]};
      }
    }
  }
  // A range can be recorded as separate civic numbers. Keep endpoint
  // evidence distinct from a literal range match.
  if (!hits.length && !suggest && !p.unit && p.state) {
    const bounds = p.key.match(/^(\d+)-(\d+) (.+)$/);
    if (bounds && Number(bounds[1]) < Number(bounds[2])) {
      const terms = bounds.slice(1,3).map(n=>n+" "+bounds[3]);
      const endpoints = await read([...new Set(terms.map(t=>"P:"+t.slice(0,12)))]);
      const found = endpoints.filter(row=>row.region===p.state &&
        (!p.postcode || row.postcode===p.postcode) &&
        terms.includes(parse(row.address)?.key) && result(row,false,"").method==="point");
      if (found.length) {
        const first = found[0];
        const short = Number(bounds[2])-Number(bounds[1])<=2;
        const both = new Set(found.map(row=>parse(row.address).key)).size===2;
        // Require a local cluster within the reverse search radius. A single
        // anchor is only useful for adjacent numbers or a one-step parity gap.
        const nearby = found.every(row=>distance(first.latitude,first.longitude,row)<=50);
        if (nearby && (short || both)) {
          return {address, ambiguous:true, ...(skipped ? {unmatched_prefix:skipped} : {}),
            results:found.sort((a,b)=>a.id.localeCompare(b.id)).slice(0,limit)
              .map(row=>result(row,codes,"range_endpoint"))};
        }
      }
    }
  }
  if (!hits.length && !suggest && aliases && !skipped && !existingSite && p.state &&
      (!p.kind || ["UNIT","FLAT","APARTMENT"].includes(p.kind))) {
    const estimate=await streetPosition(read,p,codes);
    if (estimate?.method==="interpolation") return {address,ambiguous:true,...(p.unit ? {unmatched_unit:p.unit} : {}),
      results:[estimate]};
    const site=p.unit ? p.key.slice(p.unit.length+1) : p.key;
    const literal=site.match(/^([1-9]\d{0,5}) (.+)$/);
    // A missing lettered subdivision may share a base number. Keep the
    // unverified suffix explicit and never report the base as a unit hit.
    const suffix=p.postcode && site.match(/^([1-9]\d{0,5})([A-Z]) (.+)$/);
    if (suffix) {
      const key=suffix[1]+" "+suffix[3];
      const bases=(await read(["P:"+key.slice(0,12)])).filter(r=>r.principal &&
        r.region===p.state && r.postcode===p.postcode && parse(r.address)?.key===key);
      if (bases.length===1 && directSite(bases[0])) {
        const hit=result(bases[0],codes,"base_site");
        return {address,ambiguous:true,...(p.unit ? {unmatched_unit:p.unit} : {}),results:[{
          ...hit,evidence:{...hit.evidence,number_verified:false,unmatched_suffix:suffix[2],
            ...(p.unit ? {unit_verified:false} : {})}
        }]};
      }
    }
    if (literal && p.postcode) {
      const n=Number(literal[1]);
      // Probe only short recorded ranges sharing the literal endpoint.
      const terms=[[n-2,n],[n-1,n],[n,n+1],[n,n+2]]
        .filter(([lo])=>lo>0).map(([lo,hi])=>lo+"-"+hi+" "+literal[2]);
      const ranges=await read([...new Set(terms.map(t=>"P:"+t.slice(0,12)))]);
      const candidates=ranges.filter(row=>row.principal && row.region===p.state &&
        row.postcode===p.postcode && terms.includes(parse(row.address)?.key));
      if (candidates.length===1 && directSite(candidates[0])) {
        const hit=result(candidates[0],codes,"range_site");
        return {address,ambiguous:true,...(p.unit ? {unmatched_unit:p.unit} : {}),results:[{
          ...hit,evidence:{...hit.evidence,number_verified:false,...(p.unit ? {unit_verified:false} : {})}
        }]};
      }
      if (!candidates.length && estimate) return {address,ambiguous:true,
        ...(p.unit ? {unmatched_unit:p.unit} : {}),results:[estimate]};
    }
  }
  if (!hits.length && !suggest && aliases && !skipped && p.state && p.postcode) {
    const forms=streetForms(p.key);
    if (forms.length) {
      const keys=[...new Set(forms.map(k=>"P:"+k.slice(0,12)))];
      const candidates=(await read(keys)).filter(r=>r.principal && forms.some(k=>matches(r,k)));
      if (candidates.length===1 && directSite(candidates[0])) {
        const hit=result(candidates[0],codes,p.unit ? "unit" : "number");
        return {address,ambiguous:false,results:[{...hit,
          evidence:{...hit.evidence,street_form_normalized:true}}]};
      }
    }
  }
  // Street-level correspondence only. Preserve every supplied identifier
  // and never use a translated label for estimates or additional fallbacks.
  if (!hits.length && !suggest && aliases && !skipped && p.state==="QLD" && p.postcode) {
    const firstSpace=p.key.indexOf(" ");
    const street=p.key.slice(firstSpace+1)+" QLD "+p.postcode;
    const original=register.forms[street];
    const local=locality.forms[street];
    const parcel=frontage[street];
    const mapped=original ?? local ?? parcel?.target;
    if (mapped) {
      const key=p.key.slice(0,firstSpace+1)+mapped;
      const candidates=(await read(["P:"+key.slice(0,12)])).filter(r=>r.principal && matches(r,key));
      if (candidates.length===1 && candidates[0].sha===register.manifest && directSite(candidates[0])) {
        const hit=result(candidates[0],codes,p.unit ? "unit" : "number");
        const sources={city_sha256:register.city_sha256,roads_sha256:register.roads_sha256};
        const bounded={...sources,boundary_sha256:locality.boundary_sha256};
        // Parcel evidence supports the street correspondence only.
        let evidence;
        if (original) evidence={road_type_crosswalk:sources};
        else if (local) evidence={road_locality_crosswalk:{...bounded,spelling_sha256:locality.spelling_sha256}};
        else evidence={road_frontage_crosswalk:{...bounded,parcels_sha256:parcel.parcels_sha256}};
        return {address,ambiguous:false,results:[{...hit,evidence:{...hit.evidence,...evidence}}]};
      }
    }
  }
  // Only after all existing matches fail, try a unique synonym of a parent.
  // Keep the alias point and its PID together. The requested unit is unknown.
  if (!hits.length && !suggest && aliases && !existingSite && p.unit && p.state && p.postcode &&
      (!p.kind || ["UNIT","FLAT","APARTMENT"].includes(p.kind))) {
    const site=p.key.slice(p.unit.length+1);
    const sites=(await aliases(["P:"+site.slice(0,12)])).filter(r=>
      !r.principal && r.region===p.state && r.postcode===p.postcode && parse(r.address)?.key===site);
    const row=sites[0];
    if (sites.length===1 && row.synonymParent && ["PC","PCM","BC","BCM"].includes(row.type)) {
      const parent=result(row,codes,"parent_site");
      return {address,ambiguous:true,unmatched_unit:p.unit,results:[{...parent,
        evidence:{...parent.evidence,unit_verified:false,...row.synonymParent}}]};
    }
  }
  hits.sort((a,b) => Number(b.principal)-Number(a.principal) || a.id.localeCompare(b.id));
  return {address, ...(skipped && hits.length ? {unmatched_prefix:skipped} : {}), ambiguous:hits.length>1, results:hits.slice(0,limit).map(row =>
    result(row,codes,suggest ? "prefix" : p.unit ? "unit" : "number"))};
}

const descriptions = new Map(Object.entries({
  "PROPERTY CENTROID":"PC", "PROPERTY CENTROID MANUAL":"PCM",
  "PROPERTY ACCESS POINT":"PAP", "PROPERTY ACCESS POINT SETBACK":"PAPS",
  "BUILDING CENTROID":"BC", "BUILDING CENTROID MANUAL":"BCM",
  "FRONTAGE CENTRE SETBACK":"FCS", "STREET LOCALITY":"STL",
  "EMERGENCY ACCESS SECONDARY":"EAS", "LOCALITY":"LOC", "GAP GEOCODE":"GG"
}));

export function unpack(value,sha,alias=false,links="",synonyms="") {
  const data = JSON.parse(value);
  if (!Array.isArray(data)) return data;
  const [id,region,postcode,latitude,longitude,description,address,unitType,isParent,parent] = data;
  return {id,region,postcode,latitude,longitude,address,sha,description,unitType,
    synonymParent:alias && links && synonyms && typeof parent==="string" && parent && parent!==id ?
      {principal_parent_pid:parent,parent_links_sha256:links,alias_links_sha256:synonyms} : undefined,
    parentDigest:!alias && isParent===true ? links : undefined,
    type:descriptions.get(description),principal:!alias};
}

const levels = new Map([
  ["unit", "UC UCM"], ["building", "BC BCM"], ["building_access", "FDA BAP"],
  ["property", "PC PCM"], ["property_access", "PAP PAPS DF"],
  ["frontage", "FC FCS"], ["road", "CDF"], ["interpolated", "GG"],
  ["street_locality", "STL"], ["locality", "LOC"], ["letterbox", "LB"],
  ["emergency_access", "EA EAS"]
].flatMap(([level,codes])=>codes.split(" ").map(code=>[code,level])));

function result(row,codes,level) {
  const levelOfPoint = levels.get(row.type) ?? "unknown";
  const method = row.type==="GG" ? "source_interpolation" :
    ["unknown","street_locality","locality"].includes(levelOfPoint) ? "other" : "point";
  return {address:row.address, latitude:row.latitude, longitude:row.longitude,
    match_level:level, coordinates_level:levelOfPoint, method,
    evidence:{alias:row.principal===false,unit_type:row.unitType,address_detail_pid:row.id, address_default_geocode_pid:row.geocode,
      geocode_type_code:row.type, ...(row.description ? {geocode_type:row.description,manifest_sha256:row.sha} : {source_sha256:row.sha})},
    ...(codes ? {codes:{state:row.region,postcode:row.postcode}} : {})};
}

function distance(latitude,longitude,row) {
  return Math.hypot(latitude-row.latitude,
    (longitude-row.longitude)*Math.cos(latitude*Math.PI/180))*111195;
}

export async function reverse(read, latitude, longitude, codes=false) {
  const cells = [];
  for (const i of [-1,0,1]) for (const j of [-1,0,1])
    cells.push("G:"+(Math.floor(latitude*1000)+i)+":"+(Math.floor(longitude*1000)+j));
  const rows = await read(cells);
  const d = row => distance(latitude,longitude,row);
  const close = rows.filter(row => result(row,false,"nearest").method==="point" && d(row)<=50).sort((a,b)=>d(a)-d(b)||a.id.localeCompare(b.id));
  return {latitude,longitude,ambiguous:close.length>1,
    results:close.slice(0,1).map(row=>({...result(row,codes,"nearest"),distance_m:d(row)}))};
}
