// Compare extraction of the complete number token, including any unit.
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import {parse} from "../src/match.mjs";
const addressit=createRequire(import.meta.url)("addressit");
const counts={};
for(const row of JSON.parse(readFileSync(".cache/practical.json","utf8"))){
  const panel=counts[row.kind]??={n:0,addressit:0,au:0};
  panel.n++;
  const expected=row.input.split(" ")[0].toUpperCase();
  const other=addressit(row.input);
  const number=other.unit ? other.unit+"/"+other.number : String(other.number);
  if(number===expected) panel.addressit++;
  if(parse(row.input)?.key.split(" ")[0]===expected) panel.au++;
}
console.log(JSON.stringify(counts));
