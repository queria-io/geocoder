import {createClient} from "static-db-builder/client";
import {search} from "./sdb.generated";

export type Bucket={get(key:string,options?:{range:{offset:number,length:number}}):Promise<{arrayBuffer():Promise<ArrayBuffer>}|null>};
const memories=new WeakMap<Bucket,Map<string,unknown>>();
async function open(bucket:Bucket){
 const memory=memories.get(bucket)??new Map();
 memories.set(bucket,memory);
 const read=async(path:string,range?:{offset:number,length:number})=>{
  const file=await bucket.get(path,range?{range}:undefined);
  if(!file)throw Error("Missing index data");
  return file.arrayBuffer();
 };
 return createClient(search,{memory,files:path=>read(path),range:(p,offset,length)=>read(p,{offset,length})});
}

const literal=(s:string)=>s.normalize("NFC").toLowerCase().replace(/[^\p{L}\d]/gu,"");
const fold=(s:string)=>literal(s).replaceAll("æ","ae").replaceAll("ø","oe").replaceAll("å","aa").normalize("NFD").replace(/[^a-z0-9]/g,"");
export function parse(address:string){
 const s=address.trim().replace(/[,\s]+(?:danmark|denmark)$/i,"");
 const zip=/(?:^|[\s,])(?:dk[- ]?)?(\d{4})(?=\s|,|$)/i.exec(s);
 const head=s.slice(0,zip?.index).split(/[,\n]/)[0].trim();
 const m=/^(.+?)\s+(\d{1,3})\s*([a-zæøå]?)$/i.exec(head);
 if(!m)return null;
 return {key:"h/"+fold(m[1])+"/"+(m[2]+m[3]).toLowerCase(),street:m[1],zip:zip?.[1],context:fold(s.slice(head.length))};
}
type Site=[string,string,string,string,string|null,string|null,number,number,number];
function decode(v:string):Site{return JSON.parse(v)}
function result([street,house_number,postal_code,town,district,code,latitude,longitude,source_row]:Site,codes:boolean){
 return {street,house_number,formatted_address:[street+" "+house_number,district,postal_code+" "+town].filter(Boolean).join(", "),
 latitude,longitude,match_level:"house_number",coordinates_level:"address_point",
 source:{dataset:"Klimadatastyrelsen DAR",version:"2026-03-27",source_row,license:"CC BY 4.0",url:"https://datafordeler.dk/dataoversigt/danmarks-adresseregister-dar/dar-graphql/"},
 ...(codes?{codes:{postal_code,local_government_code:code}}:{})};
}
export async function forward(bucket:Bucket,addresses:string[],codes:boolean,limit=5){
 const queries=addresses.map(parse);
 const keys=[...new Set(queries.flatMap(q=>q?[q.key]:[]))];
 const rows=keys.length?await (await open(bucket)).entries.lookup.many(keys):[];
 return queries.map(q=>{
  const hits=q?rows.filter(r=>r.k===q.key).map(r=>decode(r.v)).filter(x=>!q.zip||x[2]===q.zip)
   .map(x=>({x,score:Number(literal(x[0])===literal(q.street))*4+Number(q.context.includes(fold(x[3])))*2+Number(!!x[4]&&q.context.includes(fold(x[4])))}))
   .sort((a,b)=>b.score-a.score||a.x[8]-b.x[8]):[];
  return {candidate_count:hits.length,ambiguous:hits.length>1&&hits[0].score===hits[1].score,results:hits.slice(0,limit).map(h=>result(h.x,codes))};
 });
}
const bad=()=>Response.json({error:{code:"invalid_request",message:"Invalid request"}},{status:400});
export default {async fetch(request:Request,env:{INDEX:Bucket}){
 const {pathname,searchParams:p}=new URL(request.url);
 const address=p.get("address")?.trim();
 const codes=p.get("include")==="codes";
 const limit=Number(p.get("limit")??5);
 if(!Number.isInteger(limit)||limit<1||limit>5)return bad();
 try{
 if(pathname==="/v1/forward"&&request.method==="GET"){
 if(!address||address.length>256)return bad();
 return Response.json((await forward(env.INDEX,[address],codes,limit))[0]);
 }
 return Response.json({error:{code:"not_found",message:"Not found"}},{status:404});
 }catch{return Response.json({error:{code:"index_error",message:"Index unavailable"}},{status:503})}
}};
