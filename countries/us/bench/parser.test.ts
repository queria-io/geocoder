import { test } from "node:test";
import assert from "node:assert/strict";
import { parse, street, routeNames } from "../src/parse";
test("Preserve number forms", () => {
  for (const house of ["12-34", "12 1/2", "W123N456", "W 123", "12A"])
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
test("Unqualified routes and county roads", () => {
  assert.deepEqual(routeNames("HWY 1"), ["SR 1", "US 1"]);
  assert.deepEqual(routeNames("CO RD 4"), ["CR 4"]);
  assert.deepEqual(routeNames("US 1"), []);
});
test("A suffix can itself be a state name", () => {
  assert.equal(parse("Charleston, West Virginia").st, "WV");
  assert.equal(parse("Charleston, West Virginia").city, "CHARLESTON");
});
test("Do not read an ordinal cross street as a building", () => {
  assert.equal(parse("5th Avenue & 42nd Street, New York, NY").house, "");
});

import { forward, interpolate, type Row } from "../src/forward";
test("Interpolate a descending range by distance", () => {
  const r = {
    a: 10,
    b: 2,
    line: [
      [0, 0],
      [1, 0],
      [4, 0],
    ],
  } as Row;
  assert.deepEqual(interpolate(r, 6), { lat: 0, lng: 2 });
});
test("A known road without a supporting range is a street match", async () => {
  const road = "NEW JERSEY AVE SE";
  const read = async (region: string, keys: string[]) =>
    region === "DC" && keys.includes("R:" + road)
      ? [
          {
            region,
            key: "R:" + road,
            kind: "range",
            id: "example",
            a: 1000,
            b: 1100,
            parity: "E",
            zip: "20590",
            street: road,
            line: [
              [-77.0033, 38.8759],
              [-77.0033, 38.876],
            ],
          },
        ]
      : [];
  const answer = await forward(read, "1200 New Jersey Avenue SE, Washington, DC 20590", true, 1);
  assert.equal(answer.results[0].match_level, "street");
  assert.equal(answer.results[0].coordinates_level, "street");
  assert.equal(answer.results[0].evidence.source, "ADDRFEAT");
  assert.ok(!answer.results[0].matched_address.includes("1200"));
});
test("Postal delivery lines never supply a house number", () => {
  for (const input of ["APO AE", "FPO AP", "PO BOX", "RURAL ROUTE", "RR 2", "HC 1"]) {
    assert.equal(parse(input).house, "");
    assert.ok(parse(input).postal);
  }
});
test("Keep a numbered route distinct from a letter-prefixed house", () => {
  assert.equal(parse("Highway 1").house, "");
  assert.equal(parse("US 1 North").house, "");
});
test("County route variants retain the route number", () => {
  assert.ok(routeNames(street("County Road 4")).includes("CO RD 4"));
});
test("Preserve alphabetic county road designations, including direction letters", () => {
  assert.deepEqual(routeNames(street("County Road W")), ["CO RD W"]);
  assert.deepEqual(routeNames(street("Co Rd AB")), ["CR AB"]);
  assert.deepEqual(routeNames(street("County Road A West")), []);
  assert.deepEqual(routeNames(street("State Route A")), []);
});
