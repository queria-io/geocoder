import { test } from "node:test";
import assert from "node:assert/strict";
import { forward, type Read } from "../src/forward";

// Synthetic street sides for the Mauthe Lake Recreation Area entrance.
const lookup = async (point: boolean, a: number, id: string) => {
  const read: Read = async (region, keys) => {
    const prefix = region === "GX" ? "G:WI:N:" : "P:N1765 ";
    const key = keys.find(k => k.startsWith(prefix));
    if (!key) return [];
    const street = "County Road G";
    if (region === "GX") return [{
      region, key, id, kind: "range", street, zip: "53010", prefix: "N",
      a, b: 1775, parity: "O", line: [[-88.2,43.6],[-88.201,43.6]],
    }];
    if (region === "WI" && point) return [{
      region, key, id: "site", kind: "address", street, house: "N1765",
      city: "CAMPBELLSPORT", zip: "53011", lat: 43.6, lng: -88.2,
    }];
    return [];
  };
  return (await forward(read,"N1765 County Road G, Campbellsport, WI 53010",true,1)).results;
};
test("supplemental grid ranges fill only uncovered numbers", async () => {
  for (const id of ["TIGER2026:route:1L", "TIGER2023,2024:range:1L"]) {
    assert.equal((await lookup(true,1755,id))[0].evidence.id,"site");
    assert.equal((await lookup(false,1755,id))[0].evidence.id,id);
    assert.deepEqual(await lookup(false,1767,id),[]);
  }
  assert.equal((await lookup(false,1767,"1L"))[0].coordinates_level,"street");
});
