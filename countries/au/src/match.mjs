import names from "./types.json" with {type:"json"};
const types=new Map(Object.entries(names));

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

export async function forward(read, address, limit=5, codes=false, suggest=false) {
  let p = parse(address);
  let skipped;
  if (!p && !suggest) {
    // A named building before a complete street address can be left unverified.
    // Never discard an explicit delivery, unit, lot or floor identifier.
    const match = clean(address).match(/^([A-Z][A-Z &'’-]*?) (\d.* [A-Z]{2,3} \d{4})$/);
    if (match && !/\b(?:P ?O|BOX|BAG|LOT|LEVEL|FLOOR|UNIT|APT|APARTMENT|FLAT|SUITE|SHOP|ROOM|OFFICE|SITE|VILLA|CARSPACE|GARAGE|KIOSK|SHED|FACTORY|TOWNHOUSE|LOCKED|GPO|PRIVATE|RMB|RSD|RR|CNR|CORNER|REAR)\b/.test(match[1])) {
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
  const hits = rows.filter(row => (!p.state || p.state === row.region) &&
    (!p.kind || !row.unitType || row.unitType===p.kind) &&
    (!p.postcode || p.postcode === row.postcode) &&
    (suggest ? parse(row.address)?.key.startsWith(p.key) : parse(row.address)?.key === p.key));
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

export function unpack(value,sha) {
  const data = JSON.parse(value);
  if (!Array.isArray(data)) return data;
  const [id,region,postcode,latitude,longitude,description,address,unitType] = data;
  return {id,region,postcode,latitude,longitude,address,sha,description,unitType,
    type:descriptions.get(description),principal:true};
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
    evidence:{unit_type:row.unitType,address_detail_pid:row.id, address_default_geocode_pid:row.geocode,
      geocode_type_code:row.type, ...(row.description ? {geocode_type:row.description,manifest_sha256:row.sha} : {source_sha256:row.sha})},
    ...(codes ? {codes:{state:row.region,postcode:row.postcode}} : {})};
}

export async function reverse(read, latitude, longitude, codes=false) {
  const cells = [];
  for (const i of [-1,0,1]) for (const j of [-1,0,1])
    cells.push("G:"+(Math.floor(latitude*1000)+i)+":"+(Math.floor(longitude*1000)+j));
  const rows = await read(cells);
  const d = row => Math.hypot(latitude-row.latitude,
    (longitude-row.longitude)*Math.cos(latitude*Math.PI/180))*111195;
  const close = rows.filter(row => result(row,false,"nearest").method==="point" && d(row)<=50).sort((a,b)=>d(a)-d(b)||a.id.localeCompare(b.id));
  return {latitude,longitude,ambiguous:close.length>1,
    results:close.slice(0,1).map(row=>({...result(row,codes,"nearest"),distance_m:d(row)}))};
}
