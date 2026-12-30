import test from "node:test";
import assert from "node:assert/strict";
import { direct } from "./direct";
import { parse, norm } from "../src/index";
const get = async (path: string) => {
  const res = await direct("http://local/v1/" + path, {});
  assert.equal(res.status, 200);
  return res.json();
};
test("spelling and house suffix", () => {
  assert.equal(norm("Ä Ö Ü ß"), "aeoeuess");
  assert.deepEqual(
    parse("○○str. 12 a, 01234 ○○stadt, Whg. 3"),
    parse("○○straße 12a, 01234 ○○stadt"),
  );
  assert.equal(parse("Postfach 123, 01234 ○○stadt"), null);
});
test("postal ambiguity and codes", async () => {
  const city = await get("forward?address=Berlin&limit=3");
  assert.ok(city.ambiguous);
  assert.equal(city.results.length, 3);
  assert.ok(!city.results[0].codes);
  const zip = await get("forward?address=10115%20Berlin&include=codes");
  assert.equal(zip.results[0].codes.postal_code, "10115");
  assert.equal(zip.results[0].coordinates_level, "postal_locality");
  assert.equal(
    (await get("forward?address=10115%20Hamburg")).results.length,
    0,
  );
});
test("batch order and validation", async () => {
  for (const addresses of [
    ["Berlin", "Postfach"],
    [],
    Array(26).fill("Berlin"),
  ]) {
    const res = await direct("http://local/v1/forward/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ addresses }),
    });
    if (addresses.length !== 2) {
      assert.equal(res.status, 400);
      continue;
    }
    const { results } = await res.json();
    assert.equal(results.length, 2);
    assert.equal(results[1].results.length, 0);
  }
});
test("nearest and prefix", async () => {
  const nearby = await get("reverse?latitude=52.52&longitude=13.4");
  assert.ok(nearby.results.length);
  const names = await get("autocomplete?input=berli&limit=5");
  assert.ok(names.results.length);
  assert.ok(
    names.results.every((r: any) =>
      r.matched_address.toLowerCase().includes("berli"),
    ),
  );
  assert.equal(
    (await direct("http://local/v1/reverse?latitude=92&longitude=0", {}))
      .status,
    400,
  );
});
test("strict precision and rejection of unknown parameters", async () => {
  const missing = "○○straße 23, 10115 Berlin";
  const endpoint = "forward?address=" + encodeURIComponent(missing);
  assert.equal((await get(endpoint)).results.length, 0);
  assert.equal(
    (await get(endpoint + "&fallback=area")).results[0].match_level,
    "postal_locality",
  );
  assert.equal(
    (await direct("http://local/v1/forward?address=Berlin&extra=1", {})).status,
    400,
  );
});
test("cross-state postal conflicts cannot return a number", async () => {
  const zip = "10115";
  const sample = JSON.parse(
    (await import("node:fs")).readFileSync(".cache/dev.json", "utf8"),
  )[0];
  const line =
    sample.street +
    " " +
    sample.number +
    ", " +
    zip +
    " " +
    sample.municipality;
  const q = "forward?address=" + encodeURIComponent(line);
  assert.equal((await get(q)).results.length, 0);
  const area = await get(q + "&fallback=area");
  assert.equal(area.results[0]?.match_level, "postal_code");
  assert.equal(area.locality_matched, false);
});
test("administrative designations in locality input", () => {
  const city = (place: string) => parse("Musterweg 1, 12345 " + place)?.city;
  assert.equal(city("Beispielort, Stadt"), city("Beispielort"));
  assert.equal(city("Beispielort, Landeshauptstadt"), city("Beispielort"));
  assert.notEqual(city("Beispielort (Nord)"), city("Beispielort"));
});
test("regional levels and source notices", async () => {
  const { readFileSync } = await import("node:fs");
  for (const [state, level] of Object.entries({
    NW: "building",
    NI: "building",
    HE: "building",
    RP: "building",
    MV: "address_point",
    HH: "address_point",
    TH: "building",
    BY: "address_point",
    SN: "building",
  })) {
    const records = JSON.parse(
      readFileSync(".cache/" + state + "-control.json", "utf8"),
    );
    let found = false;
    for (const r of records.slice(0, 10)) {
      const line = [r.street, r.number + ",", r.plz, r.municipality]
        .filter(Boolean)
        .join(" ");
      const result = await get(
        "forward?address=" +
          encodeURIComponent(line) +
          "&include=codes&limit=5",
      );
      const hit = result.results.find(
        (x: any) => x.source_id === state + ":" + r.oid,
      );
      if (!hit) continue;
      assert.equal(hit.coordinates_level, level);
      assert.equal(hit.codes.state, state);
      assert.match(hit.source.attribution, /https:\/\//);
      if (hit.cadastral_district) assert.equal(hit.municipality, null);
      found = true;
      break;
    }
    assert.ok(found, state);
  }
});
test("number-first address needs an explicit street boundary", () => {
  for (const place of ["Beispiel", "01234 Beispiel"]) {
    assert.deepEqual(
      parse("12b Musterweg, " + place),
      parse("Musterweg 12b, " + place),
    );
  }
  assert.equal(parse("12 Musterweg Beispiel")?.street, null);
  assert.equal(parse("17. Juni 4, Beispiel")?.number, "4");
  assert.equal(parse("01234 Beispiel, Deutschland")?.zip, "01234");
  assert.equal(parse("12 Straßen 4, Beispiel")?.number, "4");
});
test("Hamburg estimates require an explicit request and remain street-level", async () => {
  const { readFileSync } = await import("node:fs");
  const dev = JSON.parse(readFileSync(".cache/front-dev.json", "utf8"));
  const found = new Set<string>();
  for (const r of dev) {
    const path = (zip = "", suffix = "") =>
      "forward?address=" +
      encodeURIComponent(
        r.street + " " + r.number + suffix + ", " + zip + "Hamburg",
      );
    const hit = (await get(path() + "&fallback=street")).results[0];
    if (!hit?.estimated) continue;
    assert.equal(hit.match_level, "street");
    assert.ok(hit.support_ids.length >= 1);
    assert.ok(hit.support_ids.every((id: string) => id.startsWith("HH:")));
    assert.equal((await get(path())).results.length, 0);
    assert.equal(
      (await get(path("10115 ") + "&fallback=street")).results.length,
      0,
    );
    assert.equal(
      (await get(path("", "z") + "&fallback=street")).results.length,
      0,
    );
    found.add(hit.coordinates_level);
    if (found.size === 2) break;
  }
  assert.deepEqual(found, new Set(["interpolated", "address_cluster"]));
});
