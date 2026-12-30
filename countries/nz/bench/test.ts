import { test } from "node:test";
import assert from "node:assert/strict";
import { forward, reverse, type Site, type Read } from "../src/match";
const site: Site = [
  1,
  "2/8A",
  "Mōkau Example Road East",
  "Example",
  "Testville",
  "Example District",
  -40,
  175,
];
const read: Read = async (keys) => (keys.includes("n2/8a:moka") ? [site] : []);
test("unit syntax, accents, direction and postcode", async () => {
  const [r] = await forward(read, "Flat 2, 8A Mokau Example Rd East, Testville 0001 NZ", 1, true);
  assert.equal(r.codes?.address_id, 1);
  assert.deepEqual(await forward(read, "2/8A Mokau Example Rd West, Testville", 1, false), []);
  assert.deepEqual(await forward(read, "PO Box 8 Testville", 1, false), []);
  assert.deepEqual(await forward(read, "2/8A Mokau Example Rd East, Elsewhere", 1, false), []);
});
test("numbered autocomplete preserves competing sites", async () => {
  const r = await forward(
    async () => [site, [2, ...site.slice(1)] as Site],
    "2/8A Mokau Ex",
    1,
    false,
    true,
  );
  assert.equal(r.length, 1);
  assert.ok(r[0].ambiguous);
});
test("interpolation requires a unique local bracket and reports both IDs", async () => {
  const a: Site = [2, "6", ...site.slice(2)] as Site;
  const b: Site = [3, "10", ...site.slice(2)] as Site;
  const run = () =>
    forward(
      async (k) => (k.length === 2 ? [a, b] : []),
      "8 Mokau Example Road East Testville",
      1,
      false,
    );
  assert.equal((await run())[0].coordinates_level, "interpolated");
  b[6] += 1;
  assert.deepEqual(await run(), []);
});
test("nearby range and invalid batch inputs", async () => {
  assert.equal((await reverse(async () => [site], -40, 175, 1, false))[0].distance, 0);
  assert.deepEqual(await reverse(async () => [site], -41, 175, 1, false), []);
  const { default: app } = await import("../.cache/worker.mjs");
  for (const path of [
    "forward?address=a&limit=0",
    "forward?unknown=y",
    "reverse?latitude=91&longitude=0",
    "forward/batch?" + Array(26).fill("address=a").join("&"),
  ]) {
    const r = await app.fetch(new Request("https://local/v1/" + path), {});
    assert.equal(r.status, 400);
  }
});
test("spaced unit separators and letter suffixes require register evidence", async () => {
  const [r] = await forward(read, "2 - 8 A Mokau Example Road East Testville", 1, false);
  assert.equal(r.source_id, 1);
  assert.deepEqual(await forward(read, "2-8A Mokau Example Road East Testville", 1, false), []);
});
test("range fallback needs both local endpoints and must not claim a point", async () => {
  const a: Site = [2, "6", ...site.slice(2)] as Site;
  const b: Site = [3, "10", ...site.slice(2)] as Site;
  const lookup: Read = async (keys) =>
    keys.includes("n6:moka") && keys.includes("n10:moka") ? [a, b] : [];
  const run = (n: string) =>
    forward(lookup, n + " Mokau Example Road East Testville", 1, true);
  const [r] = await run("6 - 10");
  assert.equal(r.coordinates_level, "interpolated");
  assert.equal(r.match_level, "street");
  assert.equal(r.number_variant, "range_midpoint");
  assert.equal(r.source_id, undefined);
  assert.deepEqual(await run("10-6"), []);
  assert.deepEqual(await forward(lookup, "6-10 Mokau Example Road East", 1, false), []);
  b[3] = "Different";
  assert.deepEqual(await run("6-10"), []);
});
test("parent fallback needs a spaced dash and explicit place evidence", async () => {
  const parent: Site = [4, "10", ...site.slice(2)] as Site;
  const lookup: Read = async (keys) => (keys.includes("n10:moka") ? [parent] : []);
  const run = (n: string, place = " Testville") =>
    forward(lookup, n + " Mokau Example Road East" + place, 1, true);
  const [r] = await run("1 - 10");
  assert.equal(r.source_id, 4);
  assert.equal(r.number_variant, "parent_number");
  assert.equal(r.ambiguous, true);
  assert.deepEqual(await run("1-10"), []);
  assert.deepEqual(await run("1 - 10", ""), []);
  assert.deepEqual(await run("10 - 12"), []);
});
test("rating road annotations need unique place-qualified evidence", async () => {
  for (const annotation of ["(PVT)", "(SH 2)", "(SH2) (Start-End)"]) {
    const text = "2/8A Mokau Example Road East " + annotation;
    const [hit] = await forward(read, text + ", Testville", 1, false);
    assert.equal(hit.road_variant, "annotation");
    assert.equal(hit.source_id, 1);
    assert.deepEqual(await forward(read, text, 1, false), []);
    assert.deepEqual(await forward(read, text + ", Elsewhere", 1, false), []);
    assert.deepEqual(await forward(async () => [site, site], text + ", Testville", 1, false), []);
  }
  assert.deepEqual(await forward(read, "2/8A Mokau Example Road East (West), Testville", 1, false), []);
});
test("state highway shorthand selects a route before the SDB lookup", async () => {
  const highway: Site = [10, "8", "State Highway 2A", "Example", "Testville", "Example District", -40, 175];
  const lookup: Read = async (keys) => keys.includes("n8:stat") ? [highway] : [];
  for (const alias of ["SH2A", "SH 2A", "S.H. 2A"]) {
    const [r] = await forward(lookup, "8 " + alias + ", Testville", 1, true);
    assert.equal(r.source_id, 10);
    assert.equal(r.road_variant, "state_highway");
  }
  assert.equal((await forward(lookup, "8 SH2A, Test", 1, false, true))[0].source_id, 10);
  for (const unrelated of ["SH2", "SH12A", "Shore Road", "SH 2A West"])
    assert.deepEqual(await forward(lookup, "8 " + unrelated + ", Testville", 1, false), []);
});
test("town and district evidence outrank a repeated district label", async () => {
  const a: Site = [1, "8", "Example Road", "West", "Testville", "Sample District", -40, 175];
  const b: Site = [2, "8", "Example Road", "East", "Sample", "Sample District", -40, 175];
  const lookup: Read = async () => [a];
  const repeated = "8 Example Road, Sample, Sample District";
  assert.equal((await forward(lookup, repeated, 1, false))[0].area_variant, "repeated_district");
  assert.equal((await forward(async () => [a, b], repeated, 1, false))[0].source_id, 2);
  assert.equal((await forward(lookup, "8 Example Road, Testville, Sample District", 1, false))[0].source_id, 1);
  assert.deepEqual(await forward(lookup, "8 Example Road, Sample", 1, false), []);
  assert.deepEqual(await forward(lookup, "8 Example Road, Sample, Other District", 1, false), []);
});
test("district evidence alone cannot justify interpolation", async () => {
  const lower: Site = [1, "6", "Example Road", null, null, "Sample District", -40, 175];
  const upper: Site = [2, "10", "Example Road", null, null, "Sample District", -40, 175.0001];
  const lookup: Read = async (keys) => keys.includes("n8:exam") ? [] : [lower, upper];
  assert.deepEqual(await forward(lookup, "8 Example Road, Sample, Sample District", 1, false), []);
  const [hit] = await forward(lookup, "8 Example Road, Sample District", 1, false);
  assert.equal(hit.coordinates_level, "interpolated");
});
test("a unique road body needs explicit authority and one numbered point", async () => {
  const hint: Site = [90, "road", "Bay Road", null, null, "Example District", 0, 0];
  const point: Site = [9, "7", "Bay Road", "West", null, "Example District", -40, 175];
  const lookup: Read = async (keys) => {
    if (keys.includes("tRbay:exampledistrict")) return [hint];
    return keys.includes("n7:bayr") ? [point] : [];
  };
  const q = "7 Bay, Example District";
  const [r] = await forward(lookup, q, 1, false);
  assert.equal(r.road_variant, "road_name_body");
  assert.equal(r.road_id, 90);
  assert.equal(r.source_id, 9);
  for (const text of ["7 Bay", "7 Bay, Other District", "7 Bay West, Example District"])
    assert.deepEqual(await forward(lookup, text, 1, false), []);
  const duplicate: Read = async (keys) => keys.includes("n7:bayr") ? [point, point] : lookup(keys);
  assert.deepEqual(await forward(duplicate, q, 1, false), []);
  assert.deepEqual(await forward(lookup, q, 1, false, true), []);
});
test("additional names require the registered locality and authority", async () => {
  const hint: Site = [92, "locality", "", "West", null, "Example District", 0, 0];
  const point: Site = [12, "7", "Bay Road", "West", null, "Example District", -40, 175];
  const lookup: Read = async (keys) => {
    if (keys.includes("tLoldwest:exampledistrict:west")) return [hint];
    return keys.includes("n7:bayr") ? [point] : [];
  };
  const text = "7 Bay Road, Old West, Example District";
  const [r] = await forward(lookup, text, 1, false);
  assert.equal(r.locality_id, 92);
  assert.equal(r.area_variant, "additional_name");
  assert.deepEqual(await forward(lookup, "7 Bay Road, Old West", 1, false), []);
  assert.equal((await forward(lookup, "7 Bay Road, West, Example District", 1, false))[0].area_variant, undefined);
  point[3] = "East";
  assert.deepEqual(await forward(lookup, text, 1, false), []);
});
test("competing official road types are resolved only by a unique point", async () => {
  const hints: Site[] = ["Road", "Street"].map((t, i) =>
    [30 + i, "road", "Example " + t, null, null, "Test District", 0, 0]);
  const points: Site[] = hints.map((h, i) =>
    [10 + i, "7", h[2], "North", null, "Test District", -40, 175]);
  const lookup: Read = async (keys) => {
    if (keys.includes("tRexample:testdistrict")) return hints;
    return keys.includes("n7:exam") ? points : [];
  };
  const text = "7 Example, Test District";
  assert.deepEqual(await forward(lookup, text, 1, false), []);
  points.shift();
  const [r] = await forward(lookup, text, 1, false);
  assert.equal(r.road_id, 31);
  assert.equal(r.source_id, 11);
});
test("a supplied locality resolves identical names on different road IDs", async () => {
  const points: Site[] = ["North", "South"].map((name, i) =>
    [10 + i, "7", "Example Road", name, "Testville", "Test District", -40, 175]);
  const hints: Site[] = points.map((p, i) =>
    [30 + i, "road", p[2], p[3], null, p[5], 0, 0]);
  const lookup: Read = async (keys) => {
    if (keys.includes("tRexample:testdistrict")) return hints;
    return keys.includes("n7:exam") ? points : [];
  };
  const [r] = await forward(lookup, "7 Example, South, Test District", 1, false);
  assert.equal(r.road_id, 31);
  assert.equal(r.source_id, 11);
  for (const body of ["Example", "Example, East", "Example, Testville"])
    assert.deepEqual(await forward(lookup, "7 " + body + ", Test District", 1, false), []);
  assert.deepEqual(await forward(lookup, "7 Example, South, Other District", 1, false), []);
});
test("locality evidence leads a town tie without suppressing alternatives", async () => {
  const a: Site = [1, "9", "Example Road", "West", "Harbour", "Test District", -40, 175];
  const b: Site = [2, "9", "Example Road", "Harbour", "East", "Test District", -41, 174];
  const lookup: Read = async () => [a, b];
  const hits = await forward(lookup, "9 Example Road, Harbour, Test District", 2, false);
  assert.deepEqual(hits.map((r) => r.source_id), [2, 1]);
  assert.ok(hits.every((r) => r.ambiguous));
  const plain = await forward(lookup, "9 Example Road, Test District", 2, false);
  assert.deepEqual(plain.map((r) => r.source_id), [1, 2]);
});
test("town before locality requires every field on one registered site", async () => {
  const query = "2/8A Mokau Example Rd East Testville, Example, Example District";
  const [hit] = await forward(read, query, 5, false);
  assert.equal(hit.area_variant, "town_before_locality");
  assert.equal(hit.source_id, 1);
  for (const token of ["Testville", "Example,", "Example District", "East"]) {
    assert.deepEqual(await forward(read, query.replace(token, "Other"), 5, false), []);
  }
  const ties = await forward(async () => [site, [2, ...site.slice(1)] as Site], query, 5, false);
  assert.equal(ties.length, 2);
  assert.ok(ties.every((h) => h.ambiguous));
});
test("shared additional names need one matching site and an unambiguous locality ID", async () => {
  const input = "7 Example Road, Harbour, Example District";
  const east: Site = [1, "7", "Example Road", "East", null, "Example District", -40, 175];
  const west: Site = [2, "7", "Example Road", "West", null, "Example District", -41, 175];
  const hint: Site = [7, "locality", "", "East", null, "Example District", 0, 0];
  const hints = [hint];
  const lookup: Read = async (keys) => {
    if (keys.includes("n7:exam")) return [east, west];
    if (keys[0].startsWith("n")) return [];
    assert.ok(keys.includes("tLharbour:exampledistrict:east"));
    assert.ok(keys.includes("tLharbour:exampledistrict:west"));
    return hints;
  };
  assert.equal((await forward(lookup, input, 1, false))[0].source_id, 1);
  hints.push([8, "locality", "", "West", null, "Example District", 0, 0]);
  assert.deepEqual(await forward(lookup, input, 1, false), []);
  hints[1][3] = "East";
  assert.deepEqual(await forward(lookup, input, 1, false), []);
});
