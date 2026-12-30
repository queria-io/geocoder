import { test } from "node:test";
import assert from "node:assert/strict";
import { singleHouseName, namedContext, estateKey, house, designation, compound, twoPlaces, streetInput, unitVariant, homeLabels } from "../src/house.mjs";
import { parseUnit } from "../src/postal.mjs";

test("preserve number suffix, saint and directions", () => {
  const s = "12A St Example Rd, North Example, XX1 1AA, UK";
  assert.equal(house(s, parseUnit(s)).k, "12A ST EXAMPLE ROAD");
  assert.deepEqual(designation("12A, St Example Road", "England", ""), {
    k: "12A ST EXAMPLE ROAD",
    locality: "",
  });
  assert.deepEqual(house("12A North Example Rd, Example", null), {
    k: "12A NORTH EXAMPLE ROAD",
    place: "EXAMPLE",
  });
});
test("do not infer a number from a flat, a range or a group designation", () => {
  for (const s of [
    "Flat 4, 12 Example Street, XX1 1AA",
    "12-14 Example Street, XX1 1AA",
    "12 Example Street",
    "12 Example Road, BT1 1AA",
    "PO Box 12, XX1 1AA",
  ])
    assert.equal(house(s, parseUnit(s)), null);
  for (const s of [
    "12 AND 14, EXAMPLE STREET",
    "12-14 EXAMPLE STREET",
    "12 EXAMPLE STREET AND RAILINGS",
  ])
    assert.equal(designation(s, "England", ""), null);
});

test("require the full register label and town for named premises and units", () => {
  const text = "Flat 2, Orchard House, Example Road, Sampleton";
  const expected = { k: "Q:FLAT 2, ORCHARD HOUSE, EXAMPLE ROAD", place: "SAMPLETON" };
  assert.deepEqual(compound(text.toLowerCase(), null), expected);
  const postal = text + ", XX1 1AA";
  assert.deepEqual(compound(postal, parseUnit(postal)), expected);
  assert.notEqual(compound(text.replace("2", "3"), null).k, expected.k);
  assert.equal(compound("Orchard House, Sampleton", null).k, "N:ORCHARD HOUSE|SAMPLETON");
  assert.equal(compound("Orchard, Sampleton", null), null);
  assert.equal(compound(text + ", BT1 1AA", null), null);
  assert.equal(compound("Flat 2,, Example Road, Sampleton", null), null);
});

test("range labels do not expand to single numbers", () => {
  const label = "12-14 Sample Street, Sampleton";
  assert.equal(house(label, null), null);
  assert.equal(compound(label, null).k, "Q:12-14 SAMPLE STREET");
  assert.equal(compound("12-14 Sample Street", null), null);
  assert.equal(compound("12 Sample Street, Sampleton", null), null);
});

test("accept two locality components only for a single numbered street", () => {
  assert.deepEqual(twoPlaces("12b Sample St, East End, Sampleton"), {
    k: "12B SAMPLE STREET",
    places: ["EAST END", "SAMPLETON"],
  });
  for (const input of [
    "Flat 2, 12 Sample St, Sampleton",
    "12 Sample St, Unit A, Town",
    "12 Sample St, Town, Town",
    "12 Sample St, Town, XX1 1AA",
    "12 Sample St, Town, West, District",
    "12-14 Sample St, District, Town",
  ])
    assert.equal(twoPlaces(input), null);
});

test("accept the listing authority's comma after a number, preserving suffix and town", () => {
  assert.deepEqual(house("12B, Sample Rd, Sampleton", null), {
    k: "12B SAMPLE ROAD",
    place: "SAMPLETON",
  });
  assert.equal(house("12B, Sample Rd", null), null);
  assert.equal(house("12B, 14 Sample Rd, Sampleton", null), null);
  assert.equal(house("12B, Flat 2, Sample Rd, Sampleton", null), null);
});

test("scope a road to a place, retain house suffix and reject unit and range reductions", () => {
  assert.deepEqual(streetInput("12A, Sample Rd, North End, Teston").keys, [
    "D:SAMPLE RD|NORTH END|TESTON",
    "D:SAMPLE ROAD|NORTH END|TESTON",
    "H:12A SAMPLE RD|NORTH END",
    "S:SAMPLE RD|NORTH END",
    "H:12A SAMPLE ROAD|NORTH END",
    "S:SAMPLE ROAD|NORTH END",
    "H:12A SAMPLE RD|TESTON",
    "S:SAMPLE RD|TESTON",
    "H:12A SAMPLE ROAD|TESTON",
    "S:SAMPLE ROAD|TESTON",
  ]);
  assert.deepEqual(streetInput("Sample Street, Teston").keys, ["S:SAMPLE STREET|TESTON"]);
  for (const s of [
    "Flat 4, 12 Sample Road, Teston",
    "Unit A, Sample Street, Teston",
    "12-14 Sample Road, Teston",
    "12 Sample Road",
    "12 Sample Road, BT1 1AA",
    "PO Box 5, Teston",
    "7 Sample Road, Room A, Teston",
  ])
    assert.equal(streetInput(s), null);
});

test("unit spelling never swaps primary and secondary numbers", () => {
  assert.equal(unitVariant("Flat One, 42A Example Rd, Sampleton"), "FLAT 1, 42A EXAMPLE ROAD, SAMPLETON");
  assert.equal(unitVariant("Apt2B 35 Example St, Sampleton"), "APARTMENT 2B, 35 EXAMPLE STREET, SAMPLETON");
  for (const s of ["Flat One, Hall, Sampleton", "Unit 1, Example Rd", "1/2 Example Rd", "Flat 1, 32-42 Example Road, Sampleton"])
    assert.equal(unitVariant(s), null);
});
test("keep full housing label through punctuation and abbreviation cleanup", () => {
  assert.deepEqual(homeLabels("12A Example Rd, Sampleton"), ["12A EXAMPLE RD SAMPLETON", "12A EXAMPLE ROAD SAMPLETON"]);
  assert.deepEqual(homeLabels("7/3 St Example, Sampleton"), ["7/3 ST EXAMPLE SAMPLETON"]);
});

test("council labels preserve district, unit and postal context", () => {
  assert.equal(estateKey("12a Test Lane, Sample Park, Bristol"), "12A TEST LANE, SAMPLE PARK, BRISTOL");
  assert.equal(estateKey("Flat 4, Test House, Bristol"), "FLAT 4, TEST HOUSE, BRISTOL");
  assert.equal(estateKey("7 Fiction Road", "BS11AA"), "7 FICTION ROAD, BRISTOL");
  assert.equal(estateKey("7 Fiction Road, Bristol", "NG11AA"), null);
  assert.equal(estateKey("7 Fiction Road"), null);
  assert.equal(estateKey("7-9 Fiction Road, Bristol"), null);
});

test("keep both places in order for named council properties", () => {
  const towns = new Set(["SAMPLETON", "NORTH EXAMPLE"]);
  assert.equal(namedContext("Sample House, Sampleton, North Example", towns),
    "T:SAMPLE HOUSE|SAMPLETON|NORTH EXAMPLE");
  for (const s of ["Flat One", "Example Unit", "PO Box", "1 High Street", "Unknown, House"])
    assert.equal(namedContext(s + ", Sampleton, North Example", towns), undefined);
  assert.equal(namedContext("Sample House, Sampleton, Sampleton", towns), undefined);
  assert.equal(namedContext("Sample House, Elsewhere, Sampleton", towns), undefined);
});

test("one-word house names need an exact town and preserve any second place", () => {
  const towns = new Set(["SAMPLETON", "OTHER TOWN"]);
  assert.equal(singleHouseName("Examplecroft, Sampleton", towns), "W:EXAMPLECROFT|SAMPLETON");
  assert.equal(singleHouseName("Examplecroft, Sampleton, Other Town", towns), "Y:EXAMPLECROFT|SAMPLETON|OTHER TOWN");
  for (const s of ["Flat 1, Examplecroft, Sampleton", "Examplecroft, Sampleton,",
    "Examplecroft, Sampleton, Sampleton", "Examplecroft", "Examplecroft, Elsewhere",
    "1234, Sampleton", "Examplecroft, Sampleton, XX1 1AA", "Example House, Sampleton"])
    assert.equal(singleHouseName(s, towns), undefined);
});
