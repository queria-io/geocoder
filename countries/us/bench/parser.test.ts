import { test } from "node:test";
import assert from "node:assert/strict";
import { parse, street } from "../src/parse";
test("Preserve number forms", () => {
  for (const house of ["12-34", "12 1/2", "W123N456", "12A"])
    assert.equal(parse(house + " …").house, house);
});
test("Directions, routes, ordinals and Spanish", () => {
  assert.equal(street("Fifth Avenue"), street("5th Ave"));
  assert.equal(street("US-1"), street("US Highway 1"));
  assert.equal(street("South"), "SOUTH");
  assert.equal(street("Calle José"), "CALLE JOSE");
  assert.equal(street("County Road 4"), street("CR-4"));
});
test("A public office with a delivery suffix", () => {
  const r = parse("1200 New Jersey Avenue SE, Washington, DC 20590-0001");
  assert.deepEqual(
    [r.house, r.ways[0].road, r.city, r.st, r.zip],
    ["1200", "NEW JERSEY AVE SE", "WASHINGTON", "DC", "20590"],
  );
});
test("Recognize compact ZIP+4 and full state names", () => {
  const parsed = parse("1200 New Jersey Avenue SE, Washington, District of Columbia 205900001");
  assert.equal(parsed.st, "DC");
  assert.equal(parsed.zip, "20590");
  assert.equal(parsed.city, "WASHINGTON");
});
test("Retain the directional suffix of an unqualified street", () => {
  assert.equal(parse("New York Avenue NE").line, "NEW YORK AVENUE NE");
});
