import { test } from "node:test";
import assert from "node:assert/strict";
import { forward, type Read } from "../src/forward";

type Box = [number, number, number, number];
async function check(boxes?: Box[], name = "Washington") {
  let calls = 0;
  const read: Read = async (region, keys) => {
    if (region === "US") return boxes ? [{
      kind: "place_bounds", key: "C:WASHINGTON", boxes,
    }] : [];
    const key = "R:PENNSYLVANIA AVE NW";
    return region === "DC" && keys.includes(key) ? [{
      key, id: "side", kind: "range", a: 1500, b: 1700, line: [[-78, 39], [-76, 39]],
    }] : [];
  };
  const answer = await forward(read, "1600 Pennsylvania Ave NW, Washington, DC", false, 1,
    async () => { calls++; return { place: name }; });
  return [calls, answer.results.length];
}

test("skip polygon verification only outside every same-name envelope", async () => {
  const outside: Box = [0, 0, 1, 1];
  const edge: Box = [-77, 39, -76, 40];
  assert.deepEqual(await check([outside]), [0, 0]);
  assert.deepEqual(await check([outside, edge]), [1, 1]);
  assert.deepEqual(await check([edge], "Other"), [1, 0]);
  assert.deepEqual(await check(), [1, 1]);
  assert.deepEqual(await check([]), [1, 1]);
});
