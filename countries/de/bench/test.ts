import test from "node:test";
import assert from "node:assert/strict";
import { direct } from "./direct";
import { parse, norm, localityRule } from "../src/index";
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
      if (hit.codes.ags) {
        assert.equal(state, "MV");
        assert.match(hit.codes.ags, /^13\d{6}$/);
        assert.match(hit.codes.gmk, /^13\d{4}$/);
        assert.ok(hit.municipality && hit.cadastral_district);
        assert.match(hit.source.boundary_attribution, /GeoBasis-DE/);
      } else if (hit.cadastral_district) assert.equal(hit.municipality, null);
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
test("compact numbers need a road ending and an address boundary", () => {
  for (const [a, b] of [
    ["Musterstr.12 a, DE-01234 Beispiel", "Musterstraße 12a, 01234 Beispiel"],
    ["Am Beispielweg12, Beispiel", "Am Beispielweg 12, Beispiel"],
    ["Hauptstraße5-7 01234 Beispiel", "Hauptstraße 5-7, 01234 Beispiel"],
    ["Hauptweg3/5, Beispiel", "Hauptweg 3/5, Beispiel"],
  ])
    assert.deepEqual(parse(a), parse(b));
  assert.equal(parse("Q7, Mannheim")?.street, null);
  assert.equal(parse("B42, Beispiel")?.street, null);
  assert.equal(parse("Musterweg12 Beispiel")?.street, null);
  assert.equal(parse("Musterweg12345, Beispiel")?.street, null);
  assert.equal(parse("17. Juni 4, Beispiel")?.number, "4");
});
test("official marker spellings remain the primary key", () => {
  for (const marker of ["Nr. 5b", "Nr.5b", "Nr 5b", "Hausnummer 5b"]) {
    const q = parse("Musterstr. " + marker + ", Beispiel");
    assert.ok(q?.street?.endsWith("nr") || q?.street?.endsWith("hausnummer"));
    assert.equal(q?.markerStreet, "musterstrasse");
    assert.equal(q?.number, "5b");
  }
  assert.equal(parse("Musterweg 5b, Beispiel")?.markerStreet, undefined);
});
test("postal town alternatives are bounded", () => {
  assert.equal(localityRule("Beispiel", "Beispiel am Fluss"), "qualifier");
  assert.equal(localityRule("Beispiel", "Beispiel (Land)"), "qualifier");
  assert.equal(
    localityRule("Beispiel a.d. Au", "Beispiel an der Au"),
    "abbreviation",
  );
  assert.equal(localityRule("Beispiel OT Dorf", "Beispiel"), "district");
  assert.equal(localityRule("Beispiel-West", "Beispiel"), "district");
  for (const city of [
    "Beispielstat",
    "Beispielstaddt",
    "Beispielstact",
    "Beispielstatd",
  ])
    assert.equal(localityRule(city, "Beispielstadt"), "spelling");
  for (const city of [
    "Beispiel",
    "Beispiel Dorf",
    "Beispiel (Süd)",
    "Keispiel",
    "Beispielstadt",
  ])
    assert.equal(localityRule(city, "Beispiel"), undefined);
  assert.equal(localityRule("Muster am Rhein", "Muster am Main"), undefined);
  assert.equal(localityRule("Muste", "Muster"), undefined);
});
test("postal locality alternatives are opt-in and identify both sources", async () => {
  const { readFileSync } = await import("node:fs");
  const sample = JSON.parse(readFileSync(".cache/check.json", "utf8"))[0];
  const query = (place: string, zip: string, flag: boolean) =>
    get(
      "forward?include=codes&address=" +
        encodeURIComponent(
          sample.street + " " + sample.number + ", " + zip + " " + place,
        ) +
        (flag ? "&fallback=locality" : ""),
    );
  const original = await query("Berlin", sample.plz, false);
  assert.ok(original.results.length);
  assert.deepEqual(await query("Berlin", sample.plz, true), original);
  const place = "Berlin-Beispielviertel";
  assert.equal((await query(place, sample.plz, false)).results.length, 0);
  const h = (await query(place, sample.plz, true)).results[0];
  assert.equal(h.source_id, original.results[0].source_id);
  assert.equal(h.locality_variant, "district");
  assert.equal(h.district_verified, false);
  assert.equal(h.locality_matched, false);
  assert.equal(h.postal_evidence.source.dataset, "DE");
  assert.equal(h.source.dataset, "BE");
  for (const bad of ["", "20095", "99999"])
    assert.equal((await query(place, bad, true)).results.length, 0);
});
test("omitted repeated letters do not allow arbitrary short edits", () => {
  assert.equal(localityRule("Hanover", "Hannover"), "spelling");
  assert.equal(localityRule("Miterau", "Mitterau"), "spelling");
  assert.equal(localityRule("Mitterau", "Miterau"), undefined);
  assert.equal(localityRule("Miterau", "Mitarau"), undefined);
  assert.equal(localityRule("Miterau", "Misterau"), undefined);
  assert.equal(localityRule("Miterau", "Mitterrau"), undefined);
  assert.equal(localityRule("Rosen", "Rossen"), undefined);
  assert.equal(localityRule("Muster5", "Muster55"), undefined);
});

test("street spelling uses one explicit expansion at a boundary", async () => {
  const { streetAlternative } = await import("../src/index");
  assert.equal(streetAlternative("Musterpl."), "musterplatz");
  assert.equal(streetAlternative("Dr.-Muster-Str."), "doktormusterstrasse");
  assert.equal(streetAlternative("Professor Beispielweg"), "profbeispielweg");
  assert.equal(streetAlternative("St. Beispiel"), "sanktbeispiel");
  for (const input of [
    "Stallweg",
    "St Beispiel",
    "Musterpl",
    "Dr. Musterpl.",
    "Pl.",
    "Professorenweg",
  ])
    assert.equal(streetAlternative(input), undefined);
});

test("state constrains single and batch postal results before limits", async () => {
  const line = "forward?address=Neuendorf&limit=1&include=codes";
  for (const state of ["MV", "RP"]) {
    const r = await get(line + "&state=" + state);
    assert.equal(r.results[0].codes.state, state);
  }
  assert.equal(
    (await get("forward?state=MV&fallback=area&address=10115%20Berlin")).results
      .length,
    0,
  );
  const res = await direct("http://local/v1/forward/batch", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      state: "BE",
      include: "codes",
      addresses: ["10115 Berlin", "20095 Hamburg"],
    }),
  });
  assert.equal(res.status, 200);
  const { results } = await res.json();
  assert.equal(results[0].results[0].codes.state, "BE");
  assert.equal(results[1].results.length, 0);
});

test("invalid state inputs fail closed", async () => {
  for (const state of ["", "DE", "mv", "XX", "DE-MV"]) {
    assert.equal(
      (
        await direct(
          "http://local/v1/forward?address=Berlin&state=" + state,
          {},
        )
      ).status,
      400,
    );
  }
  for (const state of [null, ["BE"], 42]) {
    const res = await direct("http://local/v1/forward/batch", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ state, addresses: ["Berlin"] }),
    });
    assert.equal(res.status, 400);
  }
});

test("MV district constraints are conjunctive on the enriched index", async (t) => {
  const { readFileSync } = await import("node:fs");
  const records = JSON.parse(readFileSync(".cache/MV-control.json", "utf8"));
  for (const r of records) {
    const line = r.street + " " + r.number + ", ";
    const req = (town: string, opts = "") =>
      get(
        "forward?include=codes&limit=20&address=" +
          encodeURIComponent(line + town) +
          opts,
      );
    const original = await req(r.municipality);
    const h = original.results.find((x: any) => x.source_id === "MV:" + r.oid);
    if (!h?.codes.gmk || h.cadastral_district === h.municipality) continue;
    for (const marker of [" OT ", " Ortsteil ", " Gemarkung "]) {
      const town = h.municipality + marker + h.cadastral_district;
      const result = await req(town);
      assert.ok(result.results.some((x: any) => x.source_id === h.source_id));
      for (const x of result.results) {
        assert.equal(x.codes.ags, h.codes.ags);
        assert.equal(x.codes.gmk, h.codes.gmk);
      }
      assert.equal(
        (await req(town + "xyz", "&fallback=locality")).results.length,
        0,
      );
      assert.equal((await req(town, "&state=RP")).results.length, 0);
      assert.equal(
        (await req("10115 " + town, "&fallback=area")).results.length,
        0,
      );
    }
    return;
  }
  if (process.env.PANEL === "admin") assert.fail("No joined district control");
  t.skip("Earlier snapshot lacks administrative codes");
});
test("MV surname expansion requires postal and administrative evidence", async () => {
  const query = (s: string, option = "&fallback=spelling") =>
    get("forward?include=codes&address=" + encodeURIComponent(s) + option);
  for (const address of [
    "Ernst-Thälmann-Straße 22, 19306 Neustadt-Glewe",
    "Rudolf-Breitscheid-Str. 32, 19258 Boizenburg/Elbe",
  ]) {
    const hit = (await query(address)).results[0];
    assert.equal(hit.street_variant, "surname");
    assert.equal(hit.codes.state, "MV");
    assert.ok(hit.postal_evidence.source_id);
    assert.equal((await query(address, "")).results.length, 0);
    assert.equal(
      (await query(address.replace(/\d{5} /, ""))).results.length,
      0,
    );
    assert.equal(
      (await query(address.replace(/\d{5}/, "10115"))).results.length,
      0,
    );
    assert.equal(
      (await query(address, "&fallback=spelling&state=BB")).results.length,
      0,
    );
    assert.equal(
      (await query(address.replace(/^[^-]+-/, "Example-"))).results.length,
      0,
    );
  }
});
