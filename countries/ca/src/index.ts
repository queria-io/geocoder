import {
  apiApp,
  reject,
  rows,
  type ApiBindings,
} from "../../../worker/src/api/app";
import { rejectUnknown } from "../../../worker/src/api/parameters";
import { mapLimit } from "../../../worker/src/limit";
import {
  store,
  forward,
  reverse,
  autocomplete,
  regions,
  type Bucket,
} from "./search";
type Env = ApiBindings & { INDEX: Bucket };
const batch = "/v1/forward/batch";
const app = apiApp<{ Bindings: Env }>("geocoder", undefined, {
  units: {
    [batch]: (body, q) => rows(body.addresses ?? q.getAll("address"), 25),
  },
});
const source = {
  dataset: "Statistics Canada ODA, NAR and NRN, GeoYukon, OpenMB",
  version:
    "ODA v1, NAR 202612, NRN regional editions (2026-12 snapshot), OpenMB 2026-12 snapshot",
  attribution:
    "Contains information licensed under the Open Government Licence – Canada. Contains information licensed under the Open Government Licence – Yukon. See ODA Data_Sources.csv for provider statements. Adapted from Statistics Canada, National Address Register, December 2026. This does not constitute an endorsement by Statistics Canada of this product. Contains information from the Government of Manitoba, licensed under the OpenMB Information and Data Use License (Manitoba.ca/OpenMB).",
};
function text(value: unknown) {
  if (typeof value !== "string" || !value.trim() || value.length > 250)
    return reject("invalid_request", "Pass an address of 1 to 250 characters");
  return value;
}
function opts(data: Record<string, unknown>) {
  const limit = Number(data.limit ?? 1);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 20 ||
    (data.include !== undefined && data.include !== "codes")
  )
    return reject("invalid_request", "Use limit 1 to 20 and include=codes");
  return { limit, codes: data.include === "codes" };
}
app.get("/v1/forward", async (c) => {
  const q = new URL(c.req.url).searchParams;
  rejectUnknown(q, ["address", "limit", "include"]);
  const { limit, codes } = opts(c.req.query());
  return c.json({
    ...(await forward(
      store(c.env.INDEX),
      text(q.get("address")),
      limit,
      codes,
    )),
    source,
  });
});
app.on(["GET", "POST"], batch, async (c) => {
  const q = new URL(c.req.url).searchParams,
    post = c.req.method === "POST";
  rejectUnknown(q, post ? [] : ["address", "limit", "include"]);
  const body = post ? await c.req.json().catch(() => null) : c.req.query();
  if (!body || typeof body !== "object" || Array.isArray(body))
    return reject("invalid_request", "Expected a JSON object");
  if (post) rejectUnknown(body, ["addresses", "limit", "include"]);
  const list: unknown = post ? body.addresses : q.getAll("address");
  if (!Array.isArray(list) || !rows(list, 25))
    return reject("invalid_request", "Pass 1 to 25 addresses");
  const { limit, codes } = opts(body),
    read = store(c.env.INDEX);
  return c.json({
    results: await mapLimit(list.map(text), 4, (a) =>
      forward(read, a, limit, codes),
    ),
    source,
  });
});
app.get("/v1/reverse", async (c) => {
  const q = new URL(c.req.url).searchParams;
  rejectUnknown(q, ["latitude", "longitude", "include", "province"]);
  const lat = Number(q.get("latitude")),
    lng = Number(q.get("longitude")),
    province = q.get("province")?.toUpperCase();
  if (
    !(lat >= 40 && lat <= 85 && lng >= -142 && lng <= -50) ||
    (province !== undefined && !regions.includes(province))
  )
    return reject(
      "invalid_request",
      "Expected Canadian coordinates and an optional province code",
    );
  const { codes } = opts(c.req.query());
  return c.json({
    results: await reverse(
      store(c.env.INDEX),
      lat,
      lng,
      province ? [province] : regions,
      codes,
    ),
    source,
  });
});
app.get("/v1/autocomplete", async (c) => {
  const q = new URL(c.req.url).searchParams;
  rejectUnknown(q, ["address", "limit"]);
  const { limit } = opts(c.req.query());
  return c.json({
    results: await autocomplete(
      store(c.env.INDEX),
      text(q.get("address")),
      limit,
    ),
    source,
  });
});
export default app;
