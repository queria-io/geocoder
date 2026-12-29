import assert from "node:assert/strict";
const base = "http://127.0.0.1:" + (process.env.PORT ?? 8799) + "/v1/";
async function request(path, params, body, status = 200) {
  const response = await fetch(
    base + path + "?" + new URLSearchParams(params),
    body
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  assert.equal(response.status, status, path);
  return response.json();
}
const address = "1200 New Jersey Avenue SE, Washington, DC 20590";
const {
  results: [point],
} = await request("forward", { address, include: "codes" });
assert.equal(point.match_level, "house_number");
assert.equal(point.coordinates_level, "address");
assert.equal(point.codes.state_geoid, "11");
assert.equal(point.codes.county_geoid, "11001");
assert.equal(point.codes.place_geoid, "1150000");
assert.ok(!("codes" in (await request("forward", { address })).results[0]));
const rev = await request("reverse", {
  latitude: point.latitude,
  longitude: point.longitude,
  include: "codes",
});
assert.equal(rev.codes.place_geoid, point.codes.place_geoid);
const batch = await request("forward/batch", {}, { addresses: Array(25).fill(address) });
assert.equal(batch.results.length, 25);
assert.ok(batch.results.every((x) => x.results[0]?.evidence.id === point.evidence.id));
assert.ok((await request("autocomplete", { address: "Washin", limit: 4 })).results.length);
assert.ok((await request("forward", { address: "Springfield", limit: 4 })).ambiguous);
for (const [path, params, body] of [
  ["forward", {}],
  ["forward", { address, unexpected: "x" }],
  ["reverse", { latitude: "91", longitude: "1" }],
  ["forward/batch", {}, { addresses: Array(26).fill(address) }],
  ["autocomplete", { address: "", limit: 25 }],
])
  await request(path, params, body, 400);
console.log("Endpoint smoke tests passed");
const cross = await request("forward", {
  address: "New Jersey Avenue SE & M Street SE, Washington, DC 20003",
});
assert.equal(cross.results[0].match_level, "intersection");
const suggestions = await request("autocomplete", { address: "1200 New Jersey, DC" });
assert.ok(suggestions.results.some((x) => x.address.includes("NEW JERSEY AVE SE")));
const delivery = await request("forward", { address: "PO Box, Washington, DC 20590" });
assert.ok(delivery.results.every((x) => x.match_level !== "house_number"));
