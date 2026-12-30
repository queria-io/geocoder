import { createClient } from "static-db-builder/client";
import { apiApp, reject, rows, type ApiBindings } from "../../../worker/src/api/app";
import { rejectUnknown } from "../../../worker/src/api/parameters";
import { mapLimit } from "../../../worker/src/limit";
import { search } from "./sdb.generated";
import {search as aliasSearch} from "./aliases.generated";
import release from "../models/release.json";
import { forward, reverse, unpack } from "./match.mjs";

import { residentialPoint } from "./residence.mjs";

declare const AU_RESIDENCES: unknown;
const residences = typeof AU_RESIDENCES==="undefined" ? null : AU_RESIDENCES;

interface Bucket {
  get(path:string, options?:{range:{offset:number,length:number}}):
    Promise<{arrayBuffer():Promise<ArrayBuffer>} | null>;
}
// SDB keys decoded metadata by revision and evicts older revisions.
const memory = new Map<string,unknown>();
const aliasMemory = new Map<string,unknown>();
function reader(bucket: Bucket, alias=false) {
  const open = () => createClient(alias ? aliasSearch : search, {
    files: async (path:string) => (await bucket.get(path))?.arrayBuffer() ?? null,
    range: async (path:string, offset:number, length:number) => {
      const block = await bucket.get(path,{range:{offset,length}});
      if (!block) throw Error("Missing address index block");
      return block.arrayBuffer();
    },
    memory:alias ? aliasMemory : memory,
  });
  let client: ReturnType<typeof open> | undefined;
  return async (keys:string[]) => {
    const db = await (client ??= open());
    return (await db.entries.lookup.many(keys)).map(row => {
      if (national !== row.v.startsWith("[")) throw Error("Index distribution mismatch");
      return unpack(row.v,alias ? release.aliases : release.sha256,alias,release.parents,release.synonyms);
    });
  };
}

const batch = "/v1/forward/batch";
const app = apiApp<{Bindings: ApiBindings & {INDEX:Bucket}}>("geocoder",undefined,{
  units:{[batch]:(body,query)=>rows(body.addresses ?? query.getAll("address"),25)}
});
declare const MINUS34: boolean;
const national = typeof MINUS34 !== "undefined" && MINUS34;
const source = {
  dataset:"Open G-NAF", version:national ? "2026-11 Minus34 GeoParquet WGS84" : "2026-11 GDA2020",
  attribution:"Incorporates or developed using G-NAF © Geoscape Australia licensed by the Commonwealth of Australia under the Open Geo-coded National Address File (G-NAF) End User Licence Agreement. Independently verify delivery before preparing mailing lists.",
  ...(national ? {boundaries:"Administrative Boundaries © Geoscape Australia licensed by the Commonwealth of Australia under CC BY 4.0 https://creativecommons.org/licenses/by/4.0/",processing:"Minus34 gnaf-loader, selected principal and alias addresses and normalized keys",url:"https://github.com/minus34/gnaf-loader/tree/8eb20d8"} : {}),
  licence:"https://data.gov.au/data/dataset/19432f89-dc3a-4ef3-b943-5326ef1dbecc/resource/09f74802-08b1-4214-a6ea-3591b2753d30/download/20160226-eula-open-g-naf.pdf"
};
function address(value:unknown) {
  if (typeof value !== "string" || !value.trim() || value.length>250)
    return reject("invalid_request","Expected an address of 1 to 250 characters");
  return value;
}
function options(q: Record<string,unknown>) {
  const limit = q.limit === undefined ? 1 : Number(q.limit);
  if ((q.include !== undefined && q.include !== "codes") ||
      (q.limit !== undefined && !["number","string"].includes(typeof q.limit)) ||
      !Number.isInteger(limit) || limit<1 || limit>20)
    return reject("invalid_request","Use include=codes and a limit from 1 to 20");
  return {limit,codes:q.include==="codes"};
}
for (const route of ["/v1/forward","/v1/autocomplete"]) {
  app.get(route,async c=>{
    rejectUnknown(new URL(c.req.url).searchParams,["address","include","limit"]);
    const q = c.req.query(), input = address(q.address);
    const {limit,codes} = options(q);
    const item = await forward(reader(c.env.INDEX),input,limit,codes,route.endsWith("autocomplete"),national ? reader(c.env.INDEX,true) : undefined);
    const output=route==="/v1/forward" ? residentialPoint(item,residences) : item;
    return c.json({...output,source});
  });
}
app.on(["GET","POST"],batch,async c=>{
  const query = new URL(c.req.url).searchParams, post = c.req.method==="POST";
  rejectUnknown(query,post ? [] : ["address","limit","include"]);
  const body = post ? await c.req.json().catch(()=>null) : c.req.query();
  if (!body || typeof body!=="object" || Array.isArray(body))
    return reject("invalid_request","Expected an object");
  if (post) rejectUnknown(body,["addresses","limit","include"]);
  const list = post ? body.addresses : query.getAll("address");
  if (!Array.isArray(list) || !rows(list,25))
    return reject("invalid_request","Expected 1 to 25 addresses");
  const {limit,codes} = options(body);
  const inputs = list.map(address);
  const read = reader(c.env.INDEX);
  const aliases = national ? reader(c.env.INDEX,true) : undefined;
  const results = await mapLimit(inputs,4,item=>forward(read,item,limit,codes,false,aliases));
  return c.json({results:residences ? results.map(r=>residentialPoint(r,residences)) : results,source});
});
app.get("/v1/reverse",async c=>{
  rejectUnknown(new URL(c.req.url).searchParams,["latitude","longitude","include"]);
  const q = c.req.query(), lat = Number(q.latitude), lng = Number(q.longitude);
  if (!q.latitude?.trim() || !q.longitude?.trim() || !Number.isFinite(lat) ||
      !Number.isFinite(lng) || Math.abs(lat)>90 || Math.abs(lng)>180)
    return reject("invalid_request","Invalid coordinates");
  const {codes} = options(q);
  return c.json({...await reverse(reader(c.env.INDEX),lat,lng,codes),source});
});
export default app;
