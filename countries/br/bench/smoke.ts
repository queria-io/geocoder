import assert from "node:assert/strict";
import app from "../src/index";
import { bucket } from "./local";
const call = (path: string, options?: RequestInit) =>
  app.request("http://localhost/v1/" + path, options, { INDEX: bucket });
const res = await call("forward?address=Sao%20Paulo%2FSP&include=codes");
const data = (await res.json()) as any;
assert.equal(data.results[0].codes.municipality_code, "3550308");
assert.equal((await call("forward?address=01000-000")).status, 200);
assert.equal((await call("forward?address=abc&limit=0")).status, 400);
assert.equal(((await (await call("forward?address=01000-123")).json()) as any).results.length, 0);
import { along, interpolate } from "../src/road";
assert.equal(
  along(
    [
      [0, 0],
      [1, 0],
      [3, 0],
    ],
    0.5,
  )?.longitude,
  1.5,
);
const fixture = JSON.stringify([
  1,
  "FIXTURE",
  9,
  1,
  2,
  4,
  [
    [0, 0],
    [1, 0],
  ],
]);
assert.equal(interpolate(fixture, 5, false)[0].longitude, 0.5);
assert.equal(interpolate(fixture, 6, false).length, 0);
const post = (addresses: string[]) =>
  call("forward/batch", { method: "POST", body: JSON.stringify({ addresses }) });
assert.equal((await post(Array(26).fill("01000000"))).status, 400);
assert.equal(
  ((await (await post(["01000000", "invalid"])).json()) as any).results[1].results.length,
  0,
);
assert.equal(
  ((await (await call("reverse?latitude=-23.627&longitude=-46.635")).json()) as any).results[0]
    .distance,
  0,
);
assert.equal(
  ((await (await call("autocomplete?address=Sao%20Pau")).json()) as any).results.length > 0,
  true,
);
assert.equal((await call("reverse?latitude=91&longitude=0")).status, 400);
