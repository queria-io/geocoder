import { apiApp, reject, rows, type ApiBindings } from "../../../worker/src/api/app";
import { rejectUnknown } from "../../../worker/src/api/parameters";
import { mapLimit } from "../../../worker/src/limit";
import { store, type Bucket } from "./store";
import { forward } from "./forward";
import { suggestions } from "./suggest";
import { openAreas, locate } from "./geography";
type Env = ApiBindings & { INDEX: Bucket; REGIONS?: string; DEFER_ROAD_JSON?: string };
function requestForward(env: Env, codes: boolean, limit: number, coarse: boolean) {
  const read = store(env.INDEX, env.REGIONS);
  let areas: ReturnType<typeof openAreas> | undefined;
  return async (address: string) => {
    const item = await forward(
      read,
      address,
      codes,
      limit,
      async (lat, lng) => {
        areas ??= openAreas(env.INDEX);
        return locate(await areas, lat, lng);
      },
      coarse,
      env.DEFER_ROAD_JSON === "1",
    );
    if (codes && item.results.length) {
      areas ??= openAreas(env.INDEX);
      const db = await areas;
      await mapLimit(item.results, 4, async (r) => {
        const location = await locate(db, r.latitude, r.longitude);
        if (r.codes)
          Object.assign(r.codes, location.codes, { state: location.state ?? r.codes.state });
      });
    }
    return item;
  };
}
const batch = "/v1/forward/batch";
const app = apiApp<{ Bindings: Env }>("geocoder", undefined, {
  units: { [batch]: (body, query) => rows(body.addresses ?? query.getAll("address"), 25) },
});
const source = {
  dataset: "US",
  version: "NAD r24, TIGER/Line 2026, Gazetteer 2025",
  attribution: "U.S. Department of Transportation, U.S. Census Bureau, County of Los Angeles eGIS",
};
const validate = (x: unknown): string => {
  if (typeof x !== "string" || !x.trim() || x.length > 250)
    return reject("invalid_request", "Pass an address of 1 to 250 characters");
  return x;
};
function options(params: Record<string, unknown>) {
  const limit = Number(params.limit ?? 1);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 20 ||
    (params.include !== undefined && params.include !== "codes")
  )
    reject("invalid_request", "Use limit 1 to 20 and include=codes");
  return { limit, codes: params.include === "codes" };
}
function coarse(params: Record<string, unknown>) {
  if (params.fallback !== undefined && params.fallback !== "area")
    return reject("invalid_request", "Use fallback=area to allow coarse matches");
  return params.fallback === "area";
}
app.get("/v1/forward", async (c) => {
  const params = c.req.query();
  rejectUnknown(new URL(c.req.url).searchParams, ["address", "include", "limit", "fallback"]);
  const { limit, codes } = options(params);
  return c.json({
    ...(await requestForward(c.env, codes, limit, coarse(params))(validate(params.address))),
    source,
  });
});
app.on(["POST", "GET"], batch, async (c) => {
  const post = c.req.method === "POST",
    query = new URL(c.req.url).searchParams;
  rejectUnknown(query, post ? [] : ["address", "include", "limit", "fallback"]);
  const data = post ? await c.req.json().catch(() => null) : c.req.query();
  if (!data || typeof data !== "object" || Array.isArray(data))
    return reject("invalid_request", "Expected a JSON object");
  if (post) rejectUnknown(data, ["addresses", "limit", "include", "fallback"]);
  const list = post ? data.addresses : query.getAll("address");
  if (!Array.isArray(list) || !rows(list, 25))
    return reject("invalid_request", "Pass 1 to 25 addresses");
  const { limit, codes } = options(data),
    lookup = requestForward(c.env, codes, limit, coarse(data));
  const results = await mapLimit(list.map(validate), 4, lookup);
  return c.json({ results, source });
});
app.get("/v1/reverse", async (c) => {
  const query = new URL(c.req.url).searchParams;
  rejectUnknown(query, ["latitude", "longitude", "include"]);
  const latitude = Number(query.get("latitude")),
    longitude = Number(query.get("longitude"));
  if (
    !query.get("latitude")?.trim() ||
    !query.get("longitude")?.trim() ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  )
    return reject("invalid_request", "Expected valid latitude and longitude");
  const { codes } = options(c.req.query());
  const area = await locate(await openAreas(c.env.INDEX), latitude, longitude);
  const level = area.place ? "place" : area.county ? "county" : null;
  return c.json({
    latitude,
    longitude,
    state: area.state,
    county: area.county,
    place: area.place,
    match_level: level,
    coordinates_level: "input",
    ...(codes ? { codes: area.codes } : {}),
    source,
  });
});
app.get("/v1/autocomplete", async (c) => {
  const query = new URL(c.req.url).searchParams;
  rejectUnknown(query, ["address", "include", "limit"]);
  const address = validate(query.get("address"));
  const { limit, codes } = options({ limit: 10, ...c.req.query() });
  const results = await suggestions(c.env.INDEX, address, limit, codes);
  return c.json({ address, results, source });
});
export default app;
