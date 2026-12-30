import { createClient } from "static-db-builder/client";
import { apiApp, reject, rows, type ApiBindings } from "../../../worker/src/api/app";
import { rejectUnknown } from "../../../worker/src/api/parameters";
import { mapLimit } from "../../../worker/src/limit";
import { search } from "./sdb.generated";
import { forward, reverse, type Read } from "./match";
import { search as places } from "./places.generated";
import revision from "./revision.json";
type Bucket = {
  get(
    key: string,
    options?: { range: { offset: number; length: number } },
  ): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
};
// SDB evicts other revisions from each map. Keep independent trees warm.
const pointMemory = new Map<string, unknown>();
const placeMemory = new Map<string, unknown>();
function reader(bucket: Bucket): Read {
  const open = (config: typeof search | typeof places) =>
    createClient(config, {
      memory: config === search ? pointMemory : placeMemory,
      files: async (key) => (await bucket.get(key))?.arrayBuffer() ?? null,
      range: async (key, offset, length) => {
        const value = await bucket.get(key, { range: { offset, length } });
        if (!value) throw Error("Missing index range");
        return value.arrayBuffer();
      },
    });
  let points: ReturnType<typeof open> | undefined, towns: ReturnType<typeof open> | undefined;
  return async (keys) => {
    const db = keys[0]?.startsWith("t") ? (towns ??= open(places)) : (points ??= open(search));
    return (await (await db).entries.lookup.many(keys)).map((x) => JSON.parse(x.v));
  };
}
const source = {
  dataset: "LINZ NZ Addresses",
  context_sources: {
    road_id: "https://www.arcgis.com/home/item.html?id=09ff3b0ab03f498f96170a8ee7d3ab5f",
    locality_id: "https://www.arcgis.com/home/item.html?id=cfe52bdf2a76491d86c4f433957f2460",
  },
  ...revision,
  url: "https://www.arcgis.com/home/item.html?id=3632c8130f034ff8bbfb122a50533550",
  attribution:
    "Crown copyright (c) - Land Information New Zealand. Selected, transformed and normalized. https://creativecommons.org/licenses/by/4.0/",
};
const batch = "/v1/forward/batch";
const app = apiApp<{ Bindings: ApiBindings & { INDEX: Bucket } }>("geocoder", undefined, {
  units: { [batch]: (body, q) => rows(body.addresses ?? q.getAll("address"), 25) },
});
function options(q: Record<string, unknown>) {
  const limit = Number(q.limit ?? 1);
  if (
    (q.limit !== undefined && !["number", "string"].includes(typeof q.limit)) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 10 ||
    (q.include !== undefined && q.include !== "codes")
  )
    return reject("invalid_request", "Use a limit of 1 to 10 and include=codes");
  return { limit, codes: q.include === "codes" };
}
function address(v: unknown) {
  if (typeof v !== "string" || !v.trim() || v.length > 250)
    return reject("invalid_request", "Expected an address of 1 to 250 characters");
  return v;
}
for (const route of ["/v1/forward", "/v1/autocomplete"]) {
  app.get(route, async (c) => {
    rejectUnknown(new URL(c.req.url).searchParams, ["address", "limit", "include"]);
    const { limit, codes } = options(c.req.query());
    const input = address(c.req.query("address"));
    return c.json({
      results: await forward(
        reader(c.env.INDEX),
        input,
        limit,
        codes,
        route.endsWith("autocomplete"),
      ),
      source,
    });
  });
}
app.on(["GET", "POST"], batch, async (c) => {
  const post = c.req.method === "POST",
    query = new URL(c.req.url).searchParams;
  rejectUnknown(query, post ? [] : ["address", "limit", "include"]);
  const q = post ? await c.req.json().catch(() => null) : c.req.query();
  if (!q || typeof q !== "object" || Array.isArray(q))
    return reject("invalid_request", "Expected an object");
  if (post) rejectUnknown(q, ["addresses", "limit", "include"]);
  const inputs = post ? q.addresses : query.getAll("address");
  if (!Array.isArray(inputs) || !rows(inputs, 25))
    return reject("invalid_request", "Expected 1 to 25 addresses");
  const { limit, codes } = options(q),
    list: string[] = inputs.map(address),
    read = reader(c.env.INDEX);
  return c.json({
    results: await mapLimit(list, 4, async (text) => ({
      results: await forward(read, text, limit, codes),
    })),
    source,
  });
});
app.get("/v1/reverse", async (c) => {
  rejectUnknown(new URL(c.req.url).searchParams, ["latitude", "longitude", "include", "limit"]);
  const q = c.req.query(),
    { limit, codes } = options(q);
  const lat = Number(q.latitude),
    lon = Number(q.longitude);
  if (!q.latitude?.trim() || !q.longitude?.trim() || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180))
    return reject("invalid_request", "Invalid coordinates");
  return c.json({ results: await reverse(reader(c.env.INDEX), lat, lon, limit, codes), source });
});
export default app;
