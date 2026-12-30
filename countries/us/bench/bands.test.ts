import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { roadBands } from "./bands.mjs";

test("road bands require explicit selection and a matching override", () => {
  const dir = mkdtempSync(join(tmpdir(), "bands-"));
  try {
    const env = { BAND_REGION: "WI", BAND_ROOT: dir, RURAL_REGION: "WI" };
    assert.equal(roadBands(dir, {}), undefined);
    assert.throws(() => roadBands(dir, env), /manifest/);
    mkdirSync(join(dir, "BWI/data"), { recursive: true });
    writeFileSync(join(dir, "BWI/data/manifest.json"), "{}");
    assert.deepEqual(roadBands(dir, env), { region: "BWI", base: dir });
    assert.deepEqual(roadBands(dir, { BAND_REGION: "WI" }), { region: "BWI", base: dir });
    assert.throws(() => roadBands(dir, { ...env, RURAL_REGION: "FL" }), /matching/);
    assert.throws(() => roadBands(dir, { ...env, BAND_ROOT: "" }), /matching/);
    assert.throws(() => roadBands(dir, { BAND_ROOT: dir }), /two-letter/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
