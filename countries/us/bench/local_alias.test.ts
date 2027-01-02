import assert from "node:assert/strict";
import { test } from "node:test";
import { forward, type Read } from "../src/forward";

// Synthetic directional variant at San Francisco City Hall.
const lookup = async (address: string, requiresLocality?: boolean) => {
  const read: Read = async (region, keys) => {
    const key = "P:1 DR CARLTON B GOODLETT PL";
    if (region !== "CA" || !keys.includes(key)) return [];
    return [{ region, key, id: "site", kind: "address", house: "1",
      street: "Dr Carlton B Goodlett Pl N", requiresLocality,
      city: "SAN FRANCISCO", zip: "94102", lat: 37.779, lng: -122.419 }];
  };
  return (await forward(read, "1 Dr Carlton B Goodlett Pl, " + address, true, 1)).results.length;
};

test("short keys need a matching city or ZIP while canonical keys remain usable", async () => {
  assert.equal(await lookup("CA", true), 0);
  assert.equal(await lookup("CA"), 1);
  assert.equal(await lookup("San Francisco, CA", true), 1);
  assert.equal(await lookup("CA 94102", true), 1);
  assert.equal(await lookup("Napa, CA 94559", true), 0);
});
