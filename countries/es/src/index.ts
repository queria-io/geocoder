import {
  apiApp,
  rows,
  reject,
  type ApiBindings,
} from "../../../worker/src/api/app";
import { rejectUnknown } from "../../../worker/src/api/parameters";
import { mapLimit } from "../../../worker/src/limit";
import { reverse, forward, reader, type Bucket } from "./match";
type Env = ApiBindings & { INDEX: Bucket };
const batch = "/v1/forward/batch";
const app = apiApp<{ Bindings: Env }>("geocoder", undefined, {
  units: {
    [batch]: (body, query) =>
      rows(body.addresses ?? query.getAll("address"), 25),
  },
});
function validate(x: unknown) {
  if (typeof x !== "string" || !x.trim() || x.length > 250)
    return reject("invalid_request", "Pass an address of 1 to 250 characters");
  return x;
}
function options(p: Record<string, unknown>) {
  const limit = Number(p.limit ?? 1);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 20 ||
    (p.include !== undefined && p.include !== "codes")
  )
    reject("invalid_request", "Use limit 1 to 20 and include=codes");
  return { limit, codes: p.include === "codes" };
}
app.get("/v1/forward", async (c) => {
  rejectUnknown(new URL(c.req.url).searchParams, [
    "address",
    "limit",
    "include",
  ]);
  const { limit, codes } = options(c.req.query());
  return c.json(
    await forward(
      reader(c.env.INDEX),
      validate(c.req.query("address")),
      codes,
      limit,
    ),
  );
});
app.on(["GET", "POST"], batch, async (c) => {
  const query = new URL(c.req.url).searchParams;
  const post = c.req.method === "POST";
  rejectUnknown(query, post ? [] : ["address", "limit", "include"]);
  const data = post ? await c.req.json().catch(() => null) : c.req.query();
  if (!data || typeof data !== "object" || Array.isArray(data))
    return reject("invalid_request", "Expected a JSON object");
  if (post) rejectUnknown(data, ["addresses", "limit", "include"]);
  const list = post ? data.addresses : query.getAll("address");
  if (!Array.isArray(list) || !rows(list, 25))
    return reject("invalid_request", "Pass 1 to 25 addresses");
  const { codes, limit } = options(data);
  const addresses: string[] = list.map(validate);
  const read = reader(c.env.INDEX);
  return c.json({
    results: await mapLimit(addresses, 4, (address) =>
      forward(read, address, codes, limit),
    ),
  });
});
app.get("/v1/reverse", async (c) => {
  rejectUnknown(new URL(c.req.url).searchParams, [
    "latitude",
    "longitude",
    "include",
    "limit",
  ]);
  const p = c.req.query(),
    { codes, limit } = options(p);
  const lat = Number(p.latitude),
    lon = Number(p.longitude);
  if (
    !p.latitude?.trim() ||
    !p.longitude?.trim() ||
    !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)
  )
    return reject("invalid_request", "Invalid coordinates");
  return c.json(
    await reverse(reader(c.env.INDEX, true), lat, lon, codes, limit),
  );
});
app.get("/v1/autocomplete", async (c) => {
  rejectUnknown(new URL(c.req.url).searchParams, [
    "address",
    "include",
    "limit",
  ]);
  const p = c.req.query(),
    { codes, limit } = options(p);
  return c.json(
    await forward(reader(c.env.INDEX), validate(p.address), codes, limit, true),
  );
});
import { spec } from "./docs";
app.get("/openapi.json", (c) => c.json(spec));
app.get("/docs", (c) =>
  c.text(
    "Spain address search. See /openapi.json for parameters and response fields. Use GET /v1/forward?address= with a postcode or comma-separated municipality. POST /v1/forward/batch accepts up to 25 addresses to bound memory. Reverse searches within 150 metres. Show source.attribution with published results. Obra derivada de CartoCiudad 2026 CC-BY 4.0 scne.es. Section, boundary and street axis locations are estimates. Fuente: CDAU (Entidades Locales-Junta de Andalucía- IGN). Elaboración propia con datos extraídos del sitio web del INE: www.ine.es (2026-01-01). https://creativecommons.org/licenses/by/4.0/",
  ),
);
for (const path of ["/v1/forward", batch, "/v1/autocomplete", "/v1/reverse"])
  app.all(path, () => reject("method_not_allowed", "Unsupported method"));
export default app;
