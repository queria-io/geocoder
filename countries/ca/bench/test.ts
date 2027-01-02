import assert from "node:assert/strict";
import { row, score } from "./score";
const t = {
  lat: 50,
  lng: -100,
  address: "",
  city: "Example",
  region: "MB",
  kind: "fixture",
  source: "synthetic",
};
const ok = {
  latitude: 50,
  longitude: -100,
  city: t.city,
  region: t.region,
  match_level: "address",
  coordinates_level: "address",
};
const s = score([
  row(t, []),
  row(t, [ok]),
  row(t, [{ ...ok, latitude: 51, region: "SK" }, ok]),
]);
assert.equal(s.answered, 2);
assert.equal(s.within100.answered, 0.5);
assert.equal(s.within100.all, 1 / 3);
assert.equal(s.top3.n, 2);
assert.equal(s.over1000.n, 1);
assert.equal(score([row(t, [])]).p50, null);
