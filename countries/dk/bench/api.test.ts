import test from "node:test";
import assert from "node:assert/strict";
import app, { parse } from "../src/index";
test("house letter, last postal group, unit notation", () => {
  for (const s of [
    "Prøvevej 12 A, 1. tv, 1234 Testby",
    "Proevevej12A DK-1234 Testby",
    "Prøvevej 12A, 2. 5678, 1234 Testby",
    "Prøvevej 12A st. th, 1234 Testby",
  ]) {
    const q = parse(s);
    assert.equal(q?.zip, "1234");
    assert.equal(q?.keys[0], "h/proevevej/12a");
  }
});
test("invalid requests fail before storage", async () => {
  const env = {
    INDEX: {
      async get() {
        throw Error("Unexpected read");
      },
    },
  };
  for (const url of [
    "forward?limit=6",
    "forward?address=x&extra=x",
    "reverse?latitude=-1&longitude=9",
    "autocomplete?address=z",
    "forward/batch",
  ]) {
    const res = await app.request("/v1/" + url, {}, env);
    assert.equal(res.status, 400);
  }
  const res = await app.request(
    "/v1/forward/batch",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ addresses: Array(26).fill("Test") }),
    },
    env,
  );
  assert.equal(res.status, 400);
});
