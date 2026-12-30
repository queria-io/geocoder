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
