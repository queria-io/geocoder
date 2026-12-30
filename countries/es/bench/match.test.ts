import test from "node:test";
import assert from "node:assert/strict";
import { forward, norm, parse, type Read } from "../src/match";
test("Spanish orthography", () => {
  assert.notEqual(norm("ñ"), norm("n"));
  assert.equal(norm("RÚA"), norm("rua"));
  assert.equal(parse("Apartado de Correos 0, 00000 Ejemplo"), undefined);
  assert.equal(parse("C/ Ejemplo 4, 2º B, 00000 Ejemplo")?.kind, "calle");
  assert.equal(
    parse("Aldea, Alameda Ejemplo 7accA, 00000 Ejemplo")?.num,
    "7ACCA",
  );
  assert.equal(parse("A-000 km 8, Ejemplo")?.pk, true);
  assert.equal(parse("Calle Ejemplo 4, Ejemplo, Norte")?.city, "ejemplo norte");
});
const read: Read = async (keys) =>
  keys.includes("s:ejemplo:prueba")
    ? [
        {
          k: "s:ejemplo:prueba",
          value: [
            "Ejemplo",
            "00000",
            "CALLE",
            "Prueba",
            "Portal",
            [
              ["3A", "00000", 40000000, -3000000, "1"],
              ["3A", "00000", 40000001, -3000000, "2"],
            ],
          ],
        },
      ]
    : [];
test("points, ties, postal conflicts and fallback", async () => {
  const r = await forward(read, "C/ Prueba 3A, 00000 Ejemplo", true, 2);
  assert.equal(r.results.length, 2);
  assert.equal(r.ambiguous, true);
  assert.equal(r.results[0].match_level, "number");
  assert.equal(
    (await forward(read, "C/ Prueba 3, Ejemplo", false, 1)).results[0]
      .coordinates_level,
    "street_sample",
  );
  assert.equal(
    (await forward(read, "C/ Prueba 3A, 00001 Ejemplo", true, 1)).results
      .length,
    0,
  );
});
test("building details are separate from a number and locality", () => {
  assert.equal(
    parse("Calle Prueba 4, Edificio Ejemplo, 00000 Ejemplo")?.num,
    "4",
  );
  assert.equal(parse("Calle Prueba 4 Ejemplo")?.city, "ejemplo");
  assert.equal(parse("Avenida 12 de Octubre 3 Ejemplo")?.num, "3");
});
test("a near municipality needs a matching postcode and number", async () => {
  const withZip: Read = async (keys) =>
    keys.includes("z:00000")
      ? [{ k: "z:00000", value: ["ejemplo"] }]
      : read(keys);
  const repaired = await forward(
    withZip,
    "Calle Prueba 3A, 00000 Ejemplx",
    false,
    1,
  );
  assert.equal(repaired.results[0].municipality_corrected, true);
  assert.equal(
    (await forward(withZip, "Calle Prueba 4, 00000 Ejemplx", false, 1)).results
      .length,
    0,
  );
  assert.equal(
    (await forward(withZip, "Calle Prueba 3A, 00000 Otro", false, 1)).results
      .length,
    0,
  );
});
