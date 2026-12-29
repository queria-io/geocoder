import {createInterface} from "node:readline";
import {once} from "node:events";
import {keys} from "../src/match.mjs";
import {spawn} from "node:child_process";

const writer = spawn("python", ["scripts/pack.py"], {stdio:["pipe","inherit","inherit"]});
const done = once(writer, "exit");
for await (const line of createInterface({input:process.stdin})) {
  for (const k of keys(JSON.parse(line))) {
    if (!writer.stdin.write(JSON.stringify({k,v:line})+"\n")) await once(writer.stdin,"drain");
  }
}
writer.stdin.end();
const [status] = await done;
if (status !== 0) throw Error("Parquet writer failed");
