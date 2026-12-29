import {
  apiApp,
  rows,
  reject,
  type ApiBindings,
} from "../../../worker/src/api/app";
import { rejectUnknown } from "../../../worker/src/api/parameters";
import { mapLimit } from "../../../worker/src/limit";
import { reverse, suggest, forward, reader, type Bucket } from "./match";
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
  const p = c.req.query(),
    { limit, codes } = options(p);
  const q = validate(p.address);
  return c.json(
    await forward(
      reader(c.env.INDEX),
      q,
      codes,
      limit,
      reader(c.env.INDEX, "aux/"),
      reader(c.env.INDEX, "places/"),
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
  const read = reader(c.env.INDEX),
    directory = reader(c.env.INDEX, "aux/"),
    places = reader(c.env.INDEX, "places/");
  return c.json({
    results: await mapLimit(addresses, 4, (q) =>
      forward(read, q, codes, limit, directory, places),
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
    await reverse(
      reader(c.env.INDEX, "aux/"),
      reader(c.env.INDEX),
      lat,
      lon,
      codes,
      limit,
    ),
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
  const q = validate(p.address);
  return c.json(await suggest(reader(c.env.INDEX, "aux/"), q, codes, limit));
});
export default app;
