import assert from "node:assert/strict";
import app from "../src/index";
import { bucket } from "./local";
import { parse } from "../src/search";
assert.equal(parse("12-123 Rue Exemple, Québec, QC G1A 0A2")?.number, "123");
assert.equal(parse("PO BOX 12, Example, ON")?.number, undefined);
const request = (path: string, init?: RequestInit) =>
  app.request("http://localhost/v1/" + path, init, { INDEX: bucket });
assert.equal((await request("forward")).status, 400);
assert.equal((await request("reverse?latitude=NaN&longitude=-90")).status, 400);
assert.equal(
  (await request("forward/batch", { method: "POST", body: '{"addresses":[]}' }))
    .status,
  400,
);
const address = "510 Main Street, Winnipeg, MB";
const r = await request(
  "forward?address=" + encodeURIComponent(address) + "&include=codes",
);
assert.equal(r.status, 200);
const { results } = await r.json();
console.log(results.length, results[0]?.coordinates_level);
assert.equal(results[0]?.codes.province, "MB");
const { latitude, longitude } = results[0];
const rev = await request(
  "reverse?latitude=" + latitude + "&longitude=" + longitude + "&province=MB",
);
assert.equal((await rev.json()).results[0].distance, 0);
const auto = await request("autocomplete?address=Mai,%20Winnipeg,%20MB");
assert.ok((await auto.json()).results.length);
const b = await request("forward/batch", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ addresses: [address, "PO BOX 1, Winnipeg, MB"] }),
});
const batch = (await b.json()).results;
assert.equal(batch[0].results.length, 1);
assert.equal(batch[1].results.length, 0);
import { ordinal } from "../src/search";
assert.equal(ordinal("11 st"), "11th st");
assert.equal(ordinal("23rd ave n"), "23 ave n");
assert.equal(ordinal("21th st"), undefined);
assert.ok(results[0].evidence.notices.length > 0);
